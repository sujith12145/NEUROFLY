"""Exercise the offline city using a temporary Chromium profile and software WebGL."""
import argparse
import base64
import json
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Drive the same control handlers and motion integrator as an interactive frame.
PROBE = """
<script>
window.addEventListener("load",async()=>{
 try {
  ui("quality").value="low";ui("quality").onchange();
  const step=(n)=>{for(let i=0;i<n;i++)move(1/60)};
  step(60);
  if(state.distance<=0 || state.phase<=0)throw Error("ground motion");
  ui("site").value="1";ui("site").onchange();
  if(state.x!==205 || state.distance<=0)throw Error("district relocation");
  document.querySelector("[data-mode=run]").click();step(60);
  ui("target").value="grip";ui("severity").value=100;ui("duration").value=2;ui("apply").click();
  const before=JSON.stringify(state);ui("compare").click();
  const trial=events.at(-1);
  if(trial.type!=="paired_trial" || trial.healthy.forward_mm<=trial.injured.forward_mm ||
     JSON.stringify(state)!==before)throw Error("paired trial");
  step(130);if(faults.grip)throw Error("expired ground fault");
  document.querySelector("[data-mode=fly]").click();step(60);
  if(state.z<=0)throw Error("takeoff");
  ui("wind").value=4;ui("wind").oninput();
  ui("target").value="LWing";ui("apply").click();step(30);
  if(faults.LWing!==1 || !route.length)throw Error("wing fault or telemetry");
  let exported;
  const create=URL.createObjectURL, linkClick=HTMLAnchorElement.prototype.click;
  URL.createObjectURL=blob=>{exported=blob;return create.call(URL,blob)};
  HTMLAnchorElement.prototype.click=function(){};
  try{ui("log").click()}finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=linkClick}
  if(!exported)throw Error("missing export");
  const log=JSON.parse(await exported.text());
  if(!log.events.some(e=>e.type==="paired_trial") || !log.route.length)throw Error("missing export data");
  document.body.dataset.trial=btoa(JSON.stringify(trial));
  for(let i=0;i<sites.length;i++){
   ui("site").value=i;ui("site").onchange();
   if(obstacles.some(o=>inside(o,state.x,state.y)))throw Error("obstructed spawn "+sites[i].name);
  }
  pose();view(1/60);renderer.render(scene,camera);
  if(!renderer.info.render.triangles)throw Error("empty scene");
  ui("reset").click();if(state.distance!==0 || state.phase!==0 || Object.keys(faults).length)throw Error("reset");
  document.body.dataset.result="passed";
 }catch(e){document.body.dataset.result=String(e)}
});
</script>
"""


def verify(chrome, demo_output):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as scratch:
        folder=Path(scratch)
        source=(ROOT/"results/index.html").read_text(encoding="utf8")
        page=folder/"check.html"
        page.write_text(source.replace("</body>",PROBE+"</body>"),encoding="utf8")
        command=[str(chrome),"--headless","--disable-background-networking","--no-first-run",
                 "--use-angle=swiftshader","--enable-unsafe-swiftshader","--window-size=640,480",
                 "--virtual-time-budget=100",f"--user-data-dir={folder/'profile'}","--dump-dom",page.as_uri()]
        completed=subprocess.run(command,capture_output=True,timeout=170,check=True)
        result=re.search(rb'<body[^>]*data-result="([^"]+)"',completed.stdout)
        if result is None or result[1]!=b"passed":
            raise RuntimeError(result[1].decode() if result else "City controls did not initialize")
        trial=json.loads(base64.b64decode(re.search(rb'data-trial="([^"]+)"',completed.stdout)[1]))
        if demo_output:
            demo_output.write_text(json.dumps(trial, indent=2),encoding="utf8")
        print("Forward distance (mm):",trial["healthy"]["forward_mm"],trial["injured"]["forward_mm"])
        print("City WebGL and control checks passed")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("chrome",type=Path)
    parser.add_argument("--demo-output",type=Path)
    args=parser.parse_args()
    verify(args.chrome,args.demo_output)
