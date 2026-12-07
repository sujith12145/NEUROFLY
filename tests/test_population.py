import numpy as np
from neurofly.controller import Controller
from neurofly.population import train_population


class TestArena:
    __test__ = False
    def __init__(self):
        self.seeds = []

    def run(self, model, seed, steps):
        self.seeds.append(seed)
        return {"score":-float(np.square(model.decoder).sum())}, []


def test_population_respects_budget_and_preserves_incumbent():
    graph = {"roles":["afferent","efferent"],"edges":[[0,1,3]]}
    rng = np.random.default_rng(20)
    incumbent = Controller(graph,3,4,rng)
    original = incumbent.decoder.copy()
    arena = TestArena()
    trained = train_population(incumbent,arena,[15,16],50,7,rng)
    np.testing.assert_equal(incumbent.decoder,original)
    assert np.linalg.norm(trained.decoder) <= np.linalg.norm(original)
    assert arena.seeds == [15,16]*8
