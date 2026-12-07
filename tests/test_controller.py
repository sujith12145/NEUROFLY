import copy
import json

import numpy as np
import pytest
from neurofly.controller import Controller, damage, rewire
from neurofly.graph import GRAPH


@pytest.mark.parametrize("kind", ["neuron", "synapse", "weaken"])
def test_damage_and_budget(kind):
    rng = np.random.default_rng(42)
    graph = json.loads(GRAPH.read_text())
    original = Controller(graph, 4, 59, rng)
    injured = copy.deepcopy(original)
    damage(injured, kind, .2, rng)
    n = len(original.live) if kind=="neuron" else np.count_nonzero(original.w)
    changed = np.count_nonzero(original.live!=injured.live) if kind=="neuron" else np.count_nonzero(original.w!=injured.w)
    assert changed == round(.2*n)
    candidate = copy.deepcopy(injured)
    rewire(candidate, original, rng, 3, True)
    targets, sources = np.where(candidate.w != injured.w)
    assert len(targets) == 3
    assert np.all(original.w[targets,sources] == 0)
    assert candidate.live[targets].all() and candidate.live[sources].all()
    action, state = candidate.step(np.ones(4), np.ones(len(original.live)))
    assert action.shape == (59,) and np.all(np.abs(action)<=1)
    assert np.all(state[~candidate.live] == 0)
