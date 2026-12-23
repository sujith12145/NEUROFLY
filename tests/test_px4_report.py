"""Offline report rendering with small, artificial unit-test fixtures."""
import json
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree as ET

import pytest

from scripts.px4 import report


def write_trial(path, **fields):
    path.mkdir()
    file = path / "report.json"
    data = {"model": "quad", "loss": .25, "passed": False, "events": [], "trace": []}
    file.write_text(json.dumps({**data, **fields}), encoding="utf8")
    return file


def test_scaled_plan_position_samples_and_response(tmp_path):
    events = [
        {"event": "scan", "t": 0, "plan": [{"x": 0, "y": 0}, {"x": 8, "y": -3},
                                            {"x": 16, "y": 0}], "detection": {"range": 6}},
        {"event": "uploaded", "t": 1, "items": [[22, 0, 0, 10], [16, 24, -9, 10],
                                                  [189, 0, 0, 0], [21, 48, 0, 0]]},
        {"event": "injected", "t": 2, "loss": .25},
        {"event": "touchdown", "t": 3, "inbound": False, "distance_m": .4, "altitude": -.01},
        {"event": "virtual_unload", "t": 3.5},
    ]
    trace = [{"t": i+1, "n": n, "e": e, "h": h, "fix": fix}
             for i, (n, e, h, fix) in enumerate([(0, 0, 0, 3), (24, -8, 10, 2),
                                                 (48, 0, 0, 3), (21, -8, 10, 3), (0, 0, 0, 3)])]
    file = write_trial(tmp_path / "run", trace=trace, events=events, scale=3,
                       zone={"x": 8, "y": 0, "r": 2}, passed=True, delivered=True, returned=True,
                       gps_fixes=7, landed_missions=2, tolerance_m=3, warnings=["WARN <A>"],
                       fault_verified=True, minimum_gap_m=2, plant=[["quad", ".25", ".8", ".6001"]])
    output = tmp_path / "out" / "index.html"
    assert report.generate([file], output) == 1
    html = output.read_text(encoding="utf8")
    assert "18.0 m to obstacle" in html and "0.400 m horizontal error" in html
    assert "+0.1999" in html and "+0.00010" in html and "2.00 m" in html
    assert "GPS fixes ≥ 3<b>7</b>" in html and "Position samples<b>5</b>" in html
    assert "WARN &lt;A&gt;" in html and "Landing radius<b>3 m</b>" in html
    ground, profile = [ET.fromstring(svg) for svg in re.findall("<svg.*?</svg>", html, re.S)]
    assert ground.find('circle[@class="zone"]').attrib["r"] == "79.00"
    lines = {p.attrib["class"]: p.attrib["points"] for p in ground.findall("polyline")}
    assert lines["plan"] == lines["uploaded"] != lines["outbound"]
    assert len(lines["inbound"].split()) == 2
    assert len(ground.findall('circle[@class="gps"]')) == 4
    assert len(ground.findall('circle[@class="weak"]')) == 1
    assert len(profile.findall('path[@class="event"]')) == 2
    assert 'href="#quad-0.25"' in html and 'id="quad-0.25"' in html


def test_cli_preserves_failed_retries_and_escapes_text(tmp_path):
    inputs = tmp_path / "trials"
    inputs.mkdir()
    failed = write_trial(inputs / "a", error="Rejected <script>alert(1)</script>",
                         events=[{"event": "px4", "t": 1, "message": "no fix & no data"}])
    write_trial(inputs / "b", passed=True)
    output = tmp_path / "index.html"
    subprocess.run([sys.executable, str(Path(report.__file__)), str(inputs), str(failed),
                    "-o", str(output)], check=True)
    html = output.read_text(encoding="utf8")
    assert "2 attempts · 1 passed · 1 failed" in html
    assert 'id="quad-0.25-2"' in html and "Insufficient samples" in html
    assert "Rejected &lt;script&gt;" in html and "no fix &amp; no data" in html
    assert "<script" not in html and "http://" not in html and "https://" not in html
    assert 'class="outbound"' not in html.split('<div class="legend">', 1)[0]


@pytest.mark.parametrize("model", ["plane", "hex", "flapping"])
def test_legacy_reports_preserve_verdict(tmp_path, model):
    file = write_trial(tmp_path / model, model=model, loss=0, passed=False,
                       delivered=True, returned=True, fault_verified=False)
    output = tmp_path / "index.html"
    report.generate([file.parent], output)
    html = output.read_text(encoding="utf8")
    assert "0 passed · 1 failed" in html
    assert ("Keep-out radius 180 m" if model == "plane" else "Keep-out radius 8 m") in html
    assert "Plant verified<b>No</b>" in html


def test_missing_fix_visible_even_with_in_range_touchdown(tmp_path):
    trial = write_trial(tmp_path / "quad", error="Outside destination tolerance",
                        events=[dict(event="touchdown", t=12, inbound=True,
                                     fix=0, distance_m=.34, altitude=.66)],
                        trace=[dict(t=12, fix=0, n=.28, e=.20, h=.66)])
    output = tmp_path / "index.html"
    report.generate([trial], output)
    html = output.read_text(encoding="utf8")
    assert "Last recorded GPS fix type 0" in html
    assert "Base touchdown" in html and "GPS fix 0" in html
    assert "0 passed · 1 failed" in html


def test_invalid_input_never_replaces_report(tmp_path):
    with pytest.raises(ValueError, match="no report.json"):
        report.generate([tmp_path], tmp_path / "index.html")
    file = write_trial(tmp_path / "trial")
    before = file.read_bytes()
    with pytest.raises(ValueError, match="overwrite"):
        report.generate([file], file)
    assert file.read_bytes() == before
    file.write_text("{}", encoding="utf8")
    with pytest.raises(ValueError, match="model"):
        report.generate([file], tmp_path / "index.html")
