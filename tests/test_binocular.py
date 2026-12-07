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
