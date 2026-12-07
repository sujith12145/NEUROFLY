import numpy as np
from neurofly.gait import summarize_gait


def test_stationary_slide_cannot_pass_stepping_screen():
    feet = np.zeros((12,6,3))
    feet[:,:,0] = np.arange(12)[:,None]*.01
    g = summarize_gait(np.ones((12,6)),feet,np.arange(12)*.01,.01,12,False)
    assert not g["passed"] and g["active_legs"]==0
    assert np.isclose(g["stance_slip_cm_s"],1)
    assert g["contacts"] == [63]*12


def test_alternating_support_and_early_termination():
    a = np.array([1,0,0,1,1,0])
    support = np.tile([a,1-a],(6,1))
    args = support,np.zeros((12,6,3)),np.arange(12)*.01,.01
    assert summarize_gait(*args,12,False)["passed"]
    assert not summarize_gait(*args,20,False)["passed"]
    assert not summarize_gait(*args,12,True)["passed"]
