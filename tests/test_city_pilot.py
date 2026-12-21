"""Exercise map selection and movement against the exported city and its real traffic."""
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from neurofly.city import ASSETS, build_arena


@pytest.mark.skipif(not shutil.which("node"), reason="Offline waypoint checks require Node.js")
def test_waypoint_pilot_in_rendered_city_layout():
    page = build_arena("research.html")
    # Load the bundled Three library with require(), then run the same scripts
    # in the same order as the page. No separate copy of the collision map.
    _, *app = re.findall(r"<script>(.*?)</script>", page, flags=re.DOTALL)
    harness = Path(__file__).with_name("city_pilot_cases.js").read_text(encoding="utf8")
    source = harness.replace("/*ARENA_APPLICATION*/", "\n".join(app))
    result = subprocess.run(
        [shutil.which("node"), "-"], cwd=ASSETS, input=source, capture_output=True,
        encoding="utf8", timeout=60,
    )
    assert result.returncode == 0, result.stderr[-4000:]
    assert "Waypoint checks complete" in result.stdout
