import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).parent.parent / "scripts" / "pasarguard.sh"


@pytest.mark.parametrize("extra", ["cli", "aaa", "zzz"])
def test_fetch_source_picks_the_root_with_dockerfile(tmp_path, extra):
    source = tmp_path / "source"
    (source / extra).mkdir(parents=True)
    (source / extra / "main.py").touch()
    (source / "main.py").touch()
    (source / "Dockerfile").touch()
    text = SCRIPT.read_text()
    function = text[text.index("fetch_source() {") :]
    function = function[: function.index("\n}\n") + 3]
    # find lists the nested main.py first, the order that used to fail
    code = f"""err() {{ echo "$*" >&2; }}
find() {{ printf '%s\\n' "$1/repo/{extra}" "$1/repo"; }}
APP_DIR={tmp_path}/app SRC_DIR={tmp_path}/app/src
{function}
fetch_source {source}
"""
    subprocess.run(["bash", "-c", code], check=True)
    assert (tmp_path / "app" / "src.new" / "Dockerfile").is_file()
