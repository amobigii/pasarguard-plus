from fastapi import status

from tests.api import client
from tests.api.helpers import (
    auth_headers,
    create_group,
    create_hosts_for_inbounds,
    create_user,
    delete_core,
    delete_group,
    delete_user,
    unique_name,
)


def test_vpn_files_and_zip_download(access_token):
    tag = unique_name("ssh")
    payload = {
        "name": unique_name("ssh_files"),
        "type": "ssh",
        "config": {"tag": tag, "ports": [2222]},
        "exclude_inbound_tags": [],
        "fallbacks_inbound_tags": [],
    }
    created = client.post("/api/core", headers=auth_headers(access_token), json=payload)
    assert created.status_code == status.HTTP_201_CREATED, created.text
    core = created.json()
    try:
        group = create_group(access_token, inbound_tags=[tag])
        create_hosts_for_inbounds(access_token, address=["203.0.113.5"])
        user = create_user(access_token, group_ids=[group["id"]])
        url = user["subscription_url"]
        listing = client.get(f"{url}/files")
        assert listing.status_code == status.HTTP_200_OK
        accounts = [i for i in listing.json() if i["protocol"] == "ssh"]
        assert accounts and accounts[0]["username"] == str(user["id"]) and accounts[0]["password"]
        assert client.get(f"{url}/files/999").status_code == status.HTTP_404_NOT_FOUND
        for kind in ("openvpn", "ipsec"):
            assert client.get(f"{url}/{kind}").status_code == status.HTTP_200_OK
        delete_user(access_token, user["username"])
        delete_group(access_token, group["id"])
    finally:
        delete_core(access_token, core["id"])
