from app.subscription.vpn_profiles import VPNAccounts
from tests.test_ssh_core import _inbound


def test_accounts_use_user_id_as_login():
    accounts = VPNAccounts()
    accounts.add("my ssh", "203.0.113.5", _inbound(), {"password": "pw123456", "_user_id": 7})
    accounts.add("no id", "203.0.113.5", _inbound(), {"password": "pw123456"})
    assert [(i["username"], i["password"], "content" in i) for i in accounts.render()] == [("7", "pw123456", False)]
