"""Paired expo trials use the production flight scripts and verified checkpoint."""
from pathlib import Path

import pytest

from neurofly.city import ASSETS, build_arena
from scripts.validate_delivery import NODE, run_node


def test_portable_expo_page():
    page = build_arena("", portable=True)
    assert "<body data-expo-entry>" in page
    assert 'id="xpViews"' in page and "function createExpoExperiment" in page
    assert 'href="#city"' in page and 'href="#rescue"' in page
    assert "127.0.0.1" not in page and "research.html" not in page
    assert 'class="px4Link"' not in page and "<script src=" not in page
    assert page.count("</body>") == 1
    assert "/*EXPO" not in page


@pytest.mark.skipif(NODE is None, reason="Offline expo tests require Node.js")
@pytest.mark.parametrize("case", ["motor", "neural", "manual", "replay"])
def test_paired_experiment(case):
    engine = (ASSETS / "expo_engine.js").read_text(encoding="utf8")
    report = (ASSETS / "expo_report.js").read_text(encoding="utf8")
    cases = Path(__file__).with_name("expo_cases.js").read_text(encoding="utf8")
    run_node(f"{engine}\n{report}\n{cases}\n{case}();")
