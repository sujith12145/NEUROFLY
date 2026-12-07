import numpy as np
import pytest

from neurofly.navigation import Navigation, navigation_models
from neurofly.navigation_api import update


def test_flank_clearance_completes_seed_61_without_contact():
    from neurofly.navigation_study import trial
    row = trial(("Follow insect", 61, "healthy", True))
    assert row["status"] == "Followed"
    assert row["follow_dwell_s"] >= .4
    assert row["collisions"] == 0
    assert row["contact_s"] == 0


def test_visible_target_occlusion_edits_and_physical_steps():
    world = Navigation("Food",41)
    try:
        assert world.f[3] == 1 and world.steps == 0
        start = world.pose()[0]
        update(world,"add",dict(kind="wall",x=.54,y=.04,angle=90,size=2,solid=True))
        assert world.f[3] == 0 and world.f[4:6].max() > 0
        assert np.max(np.abs(world.flow)) > .1
        blocked, _ = world.models["healthy"].step(world.f,world.state)
        update(world,"remove",dict(id=1))
        clear, _ = world.models["healthy"].step(world.f,world.state)
        assert world.f[3] == 1 and np.linalg.norm(clear-blocked) > .1
        update(world,"waypoint",dict(x=.95,y=.30))
        assert world.target == 1
        np.testing.assert_array_equal(world.pose()[0],start)
        update(world,"go",{})
        update(world,"step",{})
        assert world.steps == 30 and world.travel > 0
        update(world,"pause",{})
        update(world,"step",{})
        assert world.steps == 30
        with pytest.raises(ValueError):
            update(world,"remove",dict(id=world.target))
    finally:
        world.env.close()


def test_repair_preserves_lesion_and_edge_budget():
    models = navigation_models()
    healthy,broken,tuned,rewired = (models[k] for k in ("healthy","damaged","fine_tuned","rewired"))
    assert not broken.live.all()
    for model in (tuned,rewired):
        np.testing.assert_array_equal(model.live,broken.live)
    np.testing.assert_array_equal(tuned.w,broken.w)
    new = (healthy.w==0) & (rewired.w!=0)
    assert 0 < np.count_nonzero(new) <= 12
    assert not new[~broken.live].any() and not new[:,~broken.live].any()


def test_grid_route_detours_around_observed_blockage():
    from neurofly.navigation_route import cell, route
    start, goal = np.array([0.,0.]),np.array([1.2,0.])
    blocked = cell([.55,0])
    path = route(start,goal,[blocked])
    assert path and max(abs(p[1]) for p in path) > .15
    assert all(cell(p) != blocked for p in path)
    assert cell(path[-1]) == cell(goal)
