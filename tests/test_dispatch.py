"""Exercise dispatch in the exported city with the production controller and traffic."""
from pathlib import Path
import re
import shutil
import subprocess

import pytest

from neurofly.city import ASSETS, build_arena


@pytest.mark.skipif(not shutil.which("node"), reason="Dispatch tests require Node.js")
def test_moving_vehicle_dispatch():
    page = build_arena("research.html")
    # The existing city harness stubs the browser surface and loads bundled Three.
    harness = Path(__file__).with_name("city_pilot_cases.js").read_text(encoding="utf8")
    prefix, separator, _ = harness.partition("/*ARENA_APPLICATION*/")
    assert separator
    _, *scripts = re.findall(r"<script>(.*?)</script>", page, flags=re.DOTALL)
    cases = Path(__file__).with_name("dispatch_cases.js").read_text(encoding="utf8")
    result = subprocess.run(
        [shutil.which("node"), "-"], cwd=ASSETS, input="\n".join([prefix, *scripts, cases]),
        capture_output=True, encoding="utf8", timeout=45,
    )
    assert result.returncode == 0, result.stderr[-3000:]
    assert "Dispatch checks complete" in result.stdout
