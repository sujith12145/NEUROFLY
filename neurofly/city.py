"""Assemble the self-contained street scene for both file and HTTP entry points."""
import base64
import json
from pathlib import Path

ASSETS = Path(__file__).with_name("arena")


def build_arena(research_url):
    page = (ASSETS/"template.html").read_text(encoding="utf-8-sig")
    embedded = {}
    for name in ("anatomy","walk","run"):
        embedded[name] = json.loads((ASSETS/(name+".json")).read_text())
    for key,filename in (("road","road.jpg"),("brick","brick.jpg"),("sky","courtyard.jpg")):
        encoded = base64.b64encode((ASSETS/filename).read_bytes()).decode("ascii")
        embedded[key] = "data:image/jpeg;base64," + encoded
    page = page.replace("RESEARCH_URL",research_url).replace("/*ASSETS*/",json.dumps(embedded,separators=(",",":")))
    for tag,filename in (("THREE","three.min.js"),("STYLES","city.css"),("UI","ui.js"),
                         ("SCENE","scene.js"),("LIFE","streetlife.js"),("CONTROL","control.js"),
                         ("DETAIL","detail.js"),("OPTICS","optics.js"),("MAP","map.js")):
        page = page.replace("/*"+tag+"*/",(ASSETS/filename).read_text(encoding="utf-8-sig"))
    return page.replace("/*DISTRICTS*/",(ASSETS/"districts.js").read_text(encoding="utf-8-sig"))
