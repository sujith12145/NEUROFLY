import json
import shutil
import subprocess

import numpy as np
import pytest

from neurofly import city_brain
from neurofly.city import ASSETS
from neurofly.controller import Controller
from neurofly.graph import ROOT, load_graph


def test_offline_brain_uses_validated_directed_graph():
    payload = city_brain.city_brain_payload()
    graph = load_graph()
    assert payload["neurons"] == len(graph["ids"])
    assert {(s, t) for s, t, _ in payload["edges"]} == {(s, t) for s, t, _ in graph["edges"]}
    json.dumps(payload, allow_nan=False)


def test_offline_brain_rejects_changed_graph(monkeypatch, tmp_path):
    changed = tmp_path / "graph.json"
    changed.write_text("{}", encoding="utf-8")
    monkeypatch.setattr(city_brain, "GRAPH", changed)
    with pytest.raises(ValueError, match="differs"):
        city_brain.city_brain_payload()


@pytest.mark.skipif(not shutil.which("node"), reason="JS parity requires Node.js")
def test_offline_brain_matches_recurrent_controller():
    payload = city_brain.city_brain_payload()
    script = (ASSETS / "brain.js").read_text(encoding="utf-8") + """
const {payload, samples} = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const brain = createArenaBrain(payload);
const output = samples.map(([bearing, dt, risk]) => brain.step(bearing, dt, risk));
brain.reset();
output.push(brain.step(0, 0));
output.push(brain.step(0, .2));
output.push(brain.step(1, .4));
process.stdout.write(JSON.stringify(output.map(x => [x.turn, x.pace, x.activity])));
"""
    # A held sample, three updates in one call, asymmetric risks and a U-turn.
    samples = [[0.3, .006, {}], [-0.5, .014, {}], [0.1, .020, {"left": .45}],
               [-0.6, .060, {"right": .2, "expansion": .7}], [2.9, .002, {}]]
    process = subprocess.run([shutil.which("node"), "-e", script], capture_output=True,
                             input=json.dumps(dict(payload=payload, samples=samples)),
                             text=True, check=True, timeout=10)
    actual = json.loads(process.stdout)

    model = Controller.__new__(Controller)
    with np.load(ROOT / payload["checkpoint"]) as saved:
        vars(model).update(saved)
    states = np.zeros((2, len(model.live)))
    commands = np.zeros((2, 2))
    expected = []
    for (bearing, _, risk), ticks in zip(samples, [1, 0, 1, 3, 1]):
        angle = np.clip(bearing, -np.pi/2, np.pi/2)
        sides = [risk.get(k, 0) for k in ("left", "right")]
        for _ in range(ticks):
            for i, side in enumerate((1, -1)):
                f = [1, side*np.sin(angle), min(1, abs(angle)), 1,
                     *sides[::side], risk.get("expansion", 0), commands[i, 0]]
                commands[i], states[i] = model.step(f, states[i])
        expected.append([(commands[0, 0]-commands[1, 0])/2, commands[:, 1].mean(),
                         np.abs(states).mean()])
    np.testing.assert_allclose(actual[:len(samples)], expected, rtol=1e-11, atol=1e-12)
    assert actual[-3] == [0, 0, 0]
    assert actual[-2][0] == 0
    assert actual[-1][0] > 0
