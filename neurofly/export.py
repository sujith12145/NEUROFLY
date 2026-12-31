"""Build an offline experiment viewer alongside the saved reports."""
import json
from .city import build_arena
from .inspection import inspect_report
from .graph import ROOT, GRAPH


def export_expo(*, dispatch=False):
    """Build a portable demo without links to the lab server or local archives."""
    name = "NEUROFLY-Dispatch.html" if dispatch else "NEUROFLY-Expo.html"
    target = ROOT / "results" / name
    target.parent.mkdir(exist_ok=True)
    page = build_arena("", portable=True)
    if dispatch:
        page = page.replace("<body data-expo-entry>", "<body data-dispatch-entry>", 1)
    target.write_text(page, encoding="utf-8")
    return target


def export():
    (ROOT / "results").mkdir(exist_ok=True)
    files = sorted((ROOT/"results").glob("*/report.json"), key=lambda f:f.stat().st_mtime,reverse=True)
    archive = {"/graph":json.loads(GRAPH.read_text()),"/runs":[f.parent.name for f in files]}
    for f in files:
        archive["/results/"+f.parent.name+"/report.json"] = inspect_report(f)
    page = (ROOT/"neurofly/dashboard.html").read_text(encoding="utf-8")
    data = json.dumps(archive).replace("<",r"\u003c")
    page = page.replace("<script>", "<script>window.archive="+data+";document.getElementById('form').closest('section').hidden=true;</script><script>",1)
    (ROOT/"results/research.html").write_text(page.replace("ARENA_URL","index.html").replace("EXPERT_URL","expert"),encoding="utf-8")
    (ROOT/"results/index.html").write_text(build_arena("research.html"),encoding="utf-8")


if __name__ == "__main__":
    import argparse
    import webbrowser

    parser = argparse.ArgumentParser(description=__doc__)
    workspace = parser.add_mutually_exclusive_group()
    workspace.add_argument("--rescue", action="store_true", help="Open the offline valley drill after export")
    workspace.add_argument("--expo", action="store_true", help="Open the offline paired flight challenge")
    workspace.add_argument("--dispatch", action="store_true", help="Open the moving vehicle relay")
    args = parser.parse_args()
    if args.expo or args.dispatch:
        webbrowser.open(export_expo(dispatch=args.dispatch).as_uri())
    else:
        export()
        if args.rescue:
            webbrowser.open((ROOT/"results/index.html").as_uri()+"#rescue")
