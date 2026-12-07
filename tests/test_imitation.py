import numpy as np
import pytest

from neurofly.imitation import fit, motor_states


def test_distilled_policy_uses_graph_state_and_generalizes():
    graph = {"roles": ["afferent", "intrinsic", "efferent"], "edges": [[0, 1, 2], [1, 2, 2]]}

    def trajectory(phase):
        t = np.linspace(phase, 2 * np.pi + phase, 80)
        x = np.column_stack((np.sin(t), np.cos(t), np.ones(len(t))))
        return x, (0.5 * np.sin(t))[:, None]

    train, valid = [trajectory(0), trajectory(1)], [trajectory(2)]
    policy, trials, constant = fit(graph, train, valid)
    z = motor_states(policy, valid)
    predicted = np.tanh(z @ policy.decoder.T)
    error = np.mean((predicted - valid[0][1]) ** 2)
    assert np.isclose(error, min(trial["validation_mse"] for trial in trials))
    assert error < constant
    policy.w.fill(0)
    assert not motor_states(policy, valid).any()


def test_identical_teacher_walk_cannot_cross_split():
    trajectory = (np.ones((3, 3)), np.ones((3, 1)))
    with pytest.raises(ValueError, match="identical expert action"):
        fit({}, [trajectory], [trajectory])