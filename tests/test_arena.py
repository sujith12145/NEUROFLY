import json
from pathlib import Path

import numpy as np
import pytest

from neurofly.controller import Controller, target_damage
from neurofly.city import ASSETS, build_arena


def test_targeted_fault_is_directional_and_atomic():
    graph = {"ids":["100","200","300"],"roles":["afferent","intrinsic","efferent"],"edges":[[0,1,5],[1,2,2]]}
    model = Controller(graph,3,1,np.random.default_rng(7))
    intact = model.w.copy()
    with pytest.raises(ValueError):
        target_damage(model,graph,"weaken","100>200,300>200",.25)
    np.testing.assert_equal(model.w,intact)
    assert target_damage(model,graph,"weaken","100>200,100 > 200",.25)==.5
    assert model.w[1,0]==intact[1,0]*.25
    assert model.w[2,1]==intact[2,1]
    target_damage(model,graph,"neuron","200",0)
    assert model.live.tolist()==[True,False,True]


def test_city_cycles_match_anatomy_and_move_forward():
    anatomy = json.loads((ASSETS/"anatomy.json").read_text())
    walk,run = [json.loads((ASSETS/(name+".json")).read_text()) for name in ("walk","run")]
    assert run["speed"]>walk["speed"]>0
    for clip in (walk,run):
        poses=np.asarray(clip["frames"])
        assert poses.shape==(32,len(anatomy),7)
        assert np.isfinite(poses).all()
        np.testing.assert_allclose(np.linalg.norm(poses[:,:,3:],axis=2),1,atol=1e-4)
    page=build_arena("research.html")
    assert 'data-mode="fly"' in page and '/*ASSETS*/' not in page
