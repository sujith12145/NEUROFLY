"""Local navigation session and editing operations for the research dashboard."""
import base64
import io
import threading
from concurrent.futures import ThreadPoolExecutor
import time
import uuid

import numpy as np
from PIL import Image

from .navigation import COLORS, CONDITIONS, PATTERNS, Navigation, object_spec


def number(value, low, high):
    value = float(value)
    if not np.isfinite(value) or not low <= value <= high:
        raise ValueError(f"Expected a value between {low} and {high}")
    return value


def update(lab, action, data):
    if action == "view":
        return
    if action in ("go","pause","cancel"):
        if lab.status in ("Arrived","Followed","Failed"):
            if action == "go":
                raise ValueError("Reset the completed trial to start another")
            return
        lab.status = {"go":"Running","pause":"Paused","cancel":"Cancelled"}[action]
    elif action == "step":
        for _ in range(3):
            lab.advance()
    elif action == "condition":
        if data["condition"] not in CONDITIONS:
            raise ValueError("Unknown controller")
        lab.condition=data["condition"]
        lab.state *= lab.models[lab.condition].live
    elif action == "planner":
        if not isinstance(data["enabled"],bool):
            raise ValueError("Planner selection must be true or false")
        lab.planner = data["enabled"]
        lab.route = []
    elif action == "wind":
        lab.wind = number(data["wind"],-.2,.2)
    elif action == "select":
        index = int(data["id"])
        if index not in lab.objects:
            raise ValueError("Unknown destination")
        if index != lab.target:
            lab.follow_steps = lab.best_follow = lab.reacquired = 0
            lab.was_visible = lab.ever_visible = False
        lab.target=index
        lab.sync()
        lab.sense()
    elif action in ("add","edit","remove","waypoint"):
        if action in ("add","waypoint"):
            index = next((i for i in range(lab.capacity) if i not in lab.objects),None)
            if index is None:
                raise ValueError("All object slots are occupied")
        else:
            index = int(data["id"])
            if index not in lab.objects:
                raise ValueError("Unknown object")
        if action == "remove":
            if index == lab.target:
                raise ValueError("Select a different destination before removing this object")
            del lab.objects[index]
        else:
            kind = "waypoint" if action == "waypoint" else data["kind"]
            pattern = data.get("pattern","still")
            size = int(data.get("size",1))
            if kind not in COLORS or pattern not in PATTERNS or size not in (1,2):
                raise ValueError("Invalid object properties")
            lab.objects[index] = object_spec(kind,number(data["x"],-.92,2.92),number(data["y"],-1.32,1.32),
                pattern,size,number(data.get("angle",0),-180,180),number(data.get("speed",1),0,5),data.get("solid"))
            if action == "waypoint":
                lab.target = index
        lab.sync()
        lab.sense()
    else:
        raise ValueError("Unknown navigation command")


_sessions = {}
_guard = threading.Lock()


# A GLFW context belongs to its creating thread for the lifetime of a session.
_render_worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="flybody-render")


def request(data):
    return _render_worker.submit(_handle, data).result()


def _handle(data):
    action = data["action"]
    with _guard:
        now = time.monotonic()
        for key,(lab,lock,stamp) in list(_sessions.items()):
            if now-stamp>1800 and lock.acquire(False):
                del _sessions[key]
                lab.env.close()
                lock.release()
        token = data.get("session")
        if action == "close":
            if token in _sessions:
                lab,_,_ = _sessions.pop(token)
                lab.env.close()
            return {"status":"Closed"}
        if action == "reset":
            if token in _sessions:
                old,lock,_ = _sessions.pop(token)
                with lock:
                    old.env.close()
            if len(_sessions)>=6:
                raise ValueError("All navigation sessions are occupied")
            token = uuid.uuid4().hex
            lab = Navigation(data.get("scene","Food"),int(number(data.get("seed",19),0,100000)),int(data.get("difficulty",1)))
            lock = threading.Lock()
        else:
            if token not in _sessions:
                raise ValueError("Reset to start a navigation session")
            lab,lock,_ = _sessions[token]
        _sessions[token] = lab,lock,now
        lock.acquire()
    try:
        if action!="reset":
            update(lab,action,data)
        view = lab.snapshot()
        camera = data.get("camera","Third person")
        if camera in ("Left camera","Right camera","Stereo cameras"):
            frames = lab.eye_frames if lab.eye_frames is not None else lab.binocular_frames()
            frame = np.concatenate(frames,axis=1) if camera=="Stereo cameras" else frames[int(camera=="Right camera")]
        elif data.get("render",True):
            frame = lab.render(height=336,width=576)
        else:
            frame = None
        if frame is not None:
            buf = io.BytesIO()
            Image.fromarray(frame).save(buf,"JPEG",quality=80)
            view["frame"] = "data:image/jpeg;base64,"+base64.b64encode(buf.getvalue()).decode()
        view["session"] = token
        return view
    finally:
        lock.release()
