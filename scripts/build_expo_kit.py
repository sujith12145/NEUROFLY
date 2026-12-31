"""Run the portable demos' reference cases and bundle the offline expo kit.

Run from the project root with python -m scripts.build_expo_kit.
"""
import json
from pathlib import Path
import re
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile

from neurofly.city import ASSETS
from neurofly.export import export_expo

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results"
START = """NEUROFLY | Offline simulation

Extract the ZIP, then open NEUROFLY-Dispatch.html in Chrome with WebGL enabled.
Choose Setup > Set up judge demo > Apply setup > Launch relay.
At 2.20 simulated seconds the fly loses 50% of its left-wing authority.
Press H to simplify the display. Press Escape to restore the controls.
After the flight, choose Review flight. Compare the two speed traces, select
a recorded event, then choose Replay from here. Paired JSON saves both runs.

For the delivery experiment, open NEUROFLY-Expo.html and choose Launch pair.
Select the decision at 6.10 s to inspect the two responses to motor damage.
Use Judge report to save a printable record.

See docs/EXPO.md for the method and limitations. The examples folder contains
reference runs. The simulations do not connect to aircraft or emergency services.
"""

# Exercise the bundled application with the same display stubs as test_dispatch.
CASES = """
for(const [name,cfg] of Object.entries({
  motor:{}, neural:{mode:"neural",motorLoss:0,blackout:0},
  control:{loss:0,motorLoss:0,blackout:0,rockfall:false},
  limit:{loss:0,motorLoss:100,motor:1,blackout:0,faultAt:0}
})){
  const exp=createExpoExperiment(makeRescueCourse(),ASSETS.brain,cfg);
  exp.launch();exp.advance(91);
  const data=exp.summary();
  assert.ok(data.done);
  console.log(JSON.stringify({name,data,html:expoReportHTML(data)}));
}
for(const loss of [0,.3,.5,.9]){
  const run=createDispatchRun({scheduledLoss:loss});
  run.launch();run.advance(37);
  const data=run.report(), comparison=compareDispatch(data);
  assert.ok(run.done&&data.trim&&!comparison.trim);
  const name=loss?"relay-wing"+Math.round(loss*100):"relay";
  console.log(JSON.stringify({name,data,comparison}));
}
"""


def examples(page):
    harness = (ROOT / "tests/city_pilot_cases.js").read_text(encoding="utf8")
    prefix, marker, _ = harness.partition("/*ARENA_APPLICATION*/")
    # Three.js is loaded locally by the harness.
    _, *scripts = re.findall(r"<script>(.*?)</script>", page, flags=re.S)
    if not marker or not scripts:
        raise ValueError("Missing city test harness or application scripts")
    process = subprocess.run(
        ["node", "-"], cwd=ASSETS, input="\n".join([prefix, *scripts, CASES]),
        capture_output=True, encoding="utf8", timeout=120,
    )
    if process.returncode:
        raise RuntimeError(process.stderr[-3000:])
    rows = [json.loads(line) for line in process.stdout.splitlines() if line.startswith('{"name":')]
    if len(rows) != 8:
        raise ValueError("Incomplete set of reference runs")
    files = {}
    for row in rows:
        name, data = row["name"], row["data"]
        files[name + ".json"] = json.dumps(data, indent=2)
        if "html" in row:
            files[name + ".html"] = row["html"]
            print(name, [(a["result"], round(a["time_s"], 2)) for a in data["arms"]])
        else:
            other = row["comparison"]
            pair = dict(schema="neurofly-dispatch-pair-v1", recorded=data, comparison=other)
            files[name + "-pair.json"] = json.dumps(pair, indent=2)
            print(name, [(r["phase"], round(r["time_s"], 2)) for r in [data, other]])
    return files


def build():
    apps = [export_expo(dispatch=True), export_expo()]
    reports = examples(apps[0].read_text(encoding="utf8"))
    folder = OUT / "expo"
    folder.mkdir(exist_ok=True)
    kit = OUT / "NEUROFLY-Expo-Kit.zip"
    pending = kit.with_suffix(".tmp")
    with ZipFile(pending, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("START-HERE.txt", START)
        for app in apps:
            archive.write(app, app.name)
        for name in ("EXPO.md", "night-relay.png", "relay-review.png", "expo-challenge.png"):
            archive.write(ROOT / "docs" / name, "docs/" + name)
        for name in ("CREDITS.md", "THREE-LICENSE.txt", "FLYGYM-LICENSE.txt"):
            archive.write(ASSETS / name, "credits/" + name)
        for name, content in reports.items():
            (folder / name).write_text(content, encoding="utf8", newline="\n")
            archive.writestr("examples/" + name, content)
    with ZipFile(pending) as archive:
        if archive.testzip() or any(archive.read(app.name) != app.read_bytes() for app in apps):
            raise ValueError("Offline kit verification failed")
    pending.replace(kit)
    print(kit)


if __name__ == "__main__":
    build()
