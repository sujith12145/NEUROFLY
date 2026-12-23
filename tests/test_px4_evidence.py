import pytest

from scripts.px4.evidence import check_landing, return_aim, verify_effect


def test_opposite_approach_learns_from_stop_and_keeps_acceptance_radius():
    assert return_aim(45, -12) == 39
    assert return_aim(45, 8) == 49
    assert return_aim(45, 70) == 52.5
    assert return_aim(45, 0) == 45
    with pytest.raises(RuntimeError, match="15 m landing radius"):
        check_landing("plane", 15.26, 0, 3)


def test_position_does_not_override_missing_fix():
    with pytest.raises(RuntimeError, match="No 3D GPS fix"):
        check_landing("quad", .34, .66, 0)
    with pytest.raises(RuntimeError, match="height"):
        check_landing("hex", 1, -3.01, 3)
    with pytest.raises(RuntimeError, match="15 m landing radius"):
        check_landing("plane", 18.39, 0, 3)
    check_landing("plane", 15, .1, 3)
    check_landing("flapping", 3, -.1, 3)


def test_plant_effect_must_match_requested_loss():
    samples = [("hex", "0.000", "0.0000", "0.0000"),
               ("hex", "0.150", "0.5201", "0.4420")]
    assert verify_effect(samples, "hex", .15)
    assert verify_effect(samples, "hex", 0)
    assert not verify_effect(samples, "quad", .15)
    assert not verify_effect(samples, "hex", 1)
    assert not verify_effect([("hex", "0.150", "0.5201", "0.5150")], "hex", .15)
    assert not verify_effect([("hex", "1.000", "0.0000", "0.0000")], "hex", 1)
