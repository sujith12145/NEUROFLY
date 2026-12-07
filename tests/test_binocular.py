import numpy as np
from concurrent.futures import ThreadPoolExecutor
from neurofly.navigation_api import request
from neurofly.binocular import detect


def test_camera_context_survives_different_request_threads():
    with ThreadPoolExecutor(1) as first, ThreadPoolExecutor(1) as second:
        lab = first.submit(request,dict(action="reset",scene="Binocular food",seed=19)).result()
        assert lab["frame"].startswith("data:image/jpeg")
        go = second.submit(request,dict(action="go",session=lab["session"],camera="Stereo cameras")).result()
        assert go["status"]=="Running" and go["frame"].startswith("data:image/jpeg")
        step = second.submit(request,dict(action="step",session=lab["session"])).result()
        assert step["time"]>0 and step["travel"]>0
        assert first.submit(request,dict(action="close",session=lab["session"])).result()["status"]=="Closed"


def test_image_bearing_responds_to_pixels():
    image=np.zeros((80,80,3),dtype=np.uint8)
    rotation=np.array([[0,0,-1],[-1,0,0],[0,1,0]])
    def bearing(frame):
        return detect([frame,frame],[rotation,rotation],[90,90],0)[0]
    assert bearing(image) is None
    image[30:33,12:16]=[230,15,220]
    assert bearing(image)>0 and bearing(image[:,::-1])<0


def test_crossing_camera_separates_food_and_moving_insect():
    from neurofly.navigation import Navigation
    from neurofly.navigation_api import update
    lab = Navigation("Binocular crossing", 51, planner=False, compact_eyes=True)
    try:
        for side in (-1, 1):
            lab.objects[lab.target]["y"] = side * .5
            update(lab, "select", {"id": lab.target})
            assert lab.image_bearing is not None and side * lab.image_bearing > .15
        lab.objects[lab.target]["x"] = -5.
        update(lab, "select", {"id": lab.target})
        assert lab.image_bearing is None
        assert lab.f[3] == 0
    finally:
        lab.env.close()
