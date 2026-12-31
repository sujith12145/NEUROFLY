"""Assemble the self-contained street scene for both file and HTTP entry points."""
import base64
import json
from pathlib import Path

from .city_brain import city_brain_payload

ASSETS = Path(__file__).with_name("arena")


def build_arena(research_url, *, portable=False):
    page = (ASSETS/"template.html").read_text(encoding="utf-8-sig")
    if portable:
        page = page.replace("<body>", "<body data-expo-entry>")
    else:
        page = page.replace("<!--LAB_LINKS-->", (
            '<a href="http://127.0.0.1:8765/navigation" data-icon="compass">Navigation</a>'
            f'<a href="{research_url}" data-icon="chart">Research</a>'
        ))
    if not portable and (ASSETS.parents[1]/"results"/"px4"/"index.html").is_file():
        url = "/px4" if research_url.startswith("/") else "px4/index.html"
        page = page.replace("<!--PX4_RESULTS-->", f'<a class="px4Link" href="{url}" target="_blank" rel="noopener">View PX4 flight results ↗</a>')
    embedded = {"brain": city_brain_payload()}
    for name in ("anatomy","walk","run"):
        embedded[name] = json.loads((ASSETS/(name+".json")).read_text())
    for key,filename in (("road","road.jpg"),("brick","brick.jpg"),("sky","courtyard.jpg")):
        encoded = base64.b64encode((ASSETS/filename).read_bytes()).decode("ascii")
        embedded[key] = "data:image/jpeg;base64," + encoded
    page = page.replace("/*ASSETS*/",json.dumps(embedded,separators=(",",":")))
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
                         ("EXPO_HTML","expo.html"),("EXPO_CSS","expo.css"),
                         ("EXPO_ENGINE","expo_engine.js"),("EXPO_GRAPH","expo_graph.js"),
                         ("EXPO_REPORT","expo_report.js"),("EXPO_VIEW","expo_view.js"),
                         ("EXPO","expo.js"),
                         ("DISPATCH_VAN","dispatch_van.js"),("DISPATCH_RUN","dispatch_run.js"),
                         ("DISPATCH_HTML","dispatch.html"),("DISPATCH_CSS","dispatch.css"),
                         ("DISPATCH","dispatch.js"),("DISPATCH_REVIEW","dispatch_review.js"),
                         ("WORKSPACE_CSS","workspace.css"),
                         ("RESCUESTYLES","rescue.css")):
        page = page.replace("/*"+tag+"*/",(ASSETS/filename).read_text(encoding="utf-8-sig"))
    return page.replace("/*DISTRICTS*/",(ASSETS/"districts.js").read_text(encoding="utf-8-sig"))
