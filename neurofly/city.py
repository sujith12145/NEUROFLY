"""Assemble the self-contained street scene for both file and HTTP entry points."""
import base64
import json
from pathlib import Path

from .city_brain import city_brain_payload

ASSETS = Path(__file__).with_name("arena")


def build_arena(research_url):
    page = (ASSETS/"template.html").read_text(encoding="utf-8-sig")
    if (ASSETS.parents[1]/"results"/"px4"/"index.html").is_file():
        url = "/px4" if research_url.startswith("/") else "px4/index.html"
        page = page.replace("<!--PX4_RESULTS-->", f'<a class="px4Link" href="{url}" target="_blank" rel="noopener">View PX4 flight results ↗</a>')
    embedded = {"brain": city_brain_payload()}
    for name in ("anatomy","walk","run"):
        embedded[name] = json.loads((ASSETS/(name+".json")).read_text())
    for key,filename in (("road","road.jpg"),("brick","brick.jpg"),("sky","courtyard.jpg")):
        encoded = base64.b64encode((ASSETS/filename).read_bytes()).decode("ascii")
        embedded[key] = "data:image/jpeg;base64," + encoded
    page = page.replace("RESEARCH_URL",research_url).replace("/*ASSETS*/",json.dumps(embedded,separators=(",",":")))
    for tag,filename in (("THREE","three.min.js"),("STYLES","city.css"),("UI","ui.js"),
                         ("SCENE","scene.js"),("LIFE","streetlife.js"),("CONTROL","control.js"),
                         ("DETAIL","detail.js"),("OPTICS","optics.js"),("MAP","map.js"),
                         ("MATERIALS","materials.js"),("REFLECTIONS","reflections.js"),
                         ("ATMOSPHERE","atmosphere.js"),
                         ("LANDMARKS","landmarks.js"),("HISTORIC","historic.js"),
                         ("MODERN","modern.js"),("GARDENS","gardens.js"),("TOUR","landmark_view.js"),
                         ("DYNAMICS","dynamics.js"),("BRAIN","brain.js"),
                         ("PATH","city_path.js"),("TRAFFIC","city_traffic.js"),("PILOT","city_pilot.js"),
                         ("BARRIER","city_barrier.js"),("TOLERANCE","tolerance.js"),
                         ("GPS","gps.js"),("GPS_PANEL","gps_panel.html"),("GPS_CSS","gps.css"),
                         ("AID","aid_scene.js"),("SUPPLY_CSS","supply.css"),
                         ("FLIGHT_VISION","flight_vision.js"),("FLIGHT_GPS","flight_gps.js"),
                         ("ROTORS","rotor_model.js"),("DRONE","drone_scene.js"),
                         ("WINGS","wing_model.js"),("PLANE","plane_flight.js"),("AIRCRAFT","plane_scene.js"),
                         ("COURSE","rescue_course.js"),("FLIGHT","rescue_flight.js"),
                         ("VALLEY","rescue_scene.js"),("MISSION","rescue_ui.js"),
                         ("RESCUESTYLES","rescue.css")):
        page = page.replace("/*"+tag+"*/",(ASSETS/filename).read_text(encoding="utf-8-sig"))
    return page.replace("/*DISTRICTS*/",(ASSETS/"districts.js").read_text(encoding="utf-8-sig"))
