import numpy as np
import pytest

from experiments.cue_control import CueExperiment
from neurofly.navigation_api import update


@pytest.mark.parametrize("cue",[True,False])
def test_target_signal_intervention_preserves_real_stereo(cue):
    lab=CueExperiment(51,cue)
    try:
        update(lab,"remove",{"id":1})
        initial=lab.pose()[0].copy()
        for side in (-1,1):
            lab.objects[lab.target]["y"]=side*.5
            update(lab,"select",{"id":lab.target})
            assert len(lab.eye_frames)==2 and sum(lab.pixel_counts)>0
            assert lab.image_bearing*side>0
            if cue:
                assert lab.f[1]*side>0 and lab.f[3]==1
            else:
                np.testing.assert_array_equal(lab.f[1:4],np.zeros(3))
            np.testing.assert_array_equal(initial,lab.pose()[0])
    finally:
        lab.env.close()
