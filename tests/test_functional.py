from copy import deepcopy
import numpy as np
from neurofly.controller import Controller
from neurofly.functional import bypass_path


class Calibration:
    def run(self, policy, seed, steps):
        state = np.zeros(3)
        for value in np.random.default_rng(seed).uniform(.1,1.,steps):
            _, state = policy.step(np.array([value]),state)


def test_activity_fit_routes_around_disabled_relay():
    graph = {"roles":["afferent","intrinsic","efferent"],"edges":[[0,1,2],[1,2,2]]}
    healthy = Controller(graph,1,1,np.random.default_rng(5))
    healthy.encoder[:] = 1
    broken = deepcopy(healthy)
    broken.live[1] = False
    before = broken.w.copy()
    candidates = list(bypass_path(healthy,broken,Calibration(),[1,2],40,1))
    assert len(candidates)==1
    assert 0 < candidates[0].w[2,0] <= 1
    assert np.count_nonzero(candidates[0].w != before)==1
    np.testing.assert_equal(broken.w,before)
    assert not candidates[0].live[1]
