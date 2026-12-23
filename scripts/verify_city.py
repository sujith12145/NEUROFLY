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
  const wing=ASSETS.anatomy.findIndex(part=>part.name==="LWing");
  if(parts[wing].material===normalSurfaces[wing])throw Error("wing highlight");
  pose();
  if(parts.some(part=>!part.position.toArray().every(Number.isFinite)))throw Error("flight pose");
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
  if(parts[wing].material!==normalSurfaces[wing])throw Error("wing reset");
  keys.add("s");for(let i=0;i<240;i++)move(1/240);keys.clear();
  if(Math.abs(+ui("pace").value-10)>.05)throw Error("throttle at high refresh rate");
  const firstX=streetLife.vehicleBounds(0)[0][0];
  if(streetLife.vehicleBounds(1)[0][0]===firstX)throw Error("stationary traffic");
  const car=streetLife.vehicleBounds(0).find(c=>Math.abs(c[0])<50 && Math.abs(c[1])<8);
  const collisionTest={...state,x:car[0],y:car[1]};
  integrate(collisionTest,{},1/60,70,0,0,0,0);
  if(!collisionTest.contact||collisionTest.collisions!==1)throw Error("traffic collision");
  ui("weather").value="Rain";ui("weather").onchange();
  if(!rain.visible)throw Error("rain");
  for(let i=0;i<sites.length;i++){
   ui("reset").click();
   ui("site").value=i;ui("site").onchange();
   ui("food").value=i;ui("food").onchange();
   ui("pilot").click();step(320);
   if(!events.some(e=>e.type==="waypoint_arrived")||piloting||state.collisions)throw Error("food route "+i);
  }
  ui("reset").click();
  ui("food").value=0;ui("food").onchange();ui("pilot").click();step(10);ui("cancelTrip").click();
  if(waypoint||piloting||state.v>0)throw Error("route cancellation");
  // Exercise the actual map, including a click behind a solid tower.
  for(const mode of ["walk","run","fly"]){
    ui("reset").click();
    Object.assign(state,{x:113,y:114});
    ui("map").parentElement.click();
    ui("tripMode").value=mode;ui("tripMode").onchange();
    const bounds=ui("atlas").getBoundingClientRect();
    ui("atlas").dispatchEvent(new MouseEvent("click",{
      clientX:bounds.left+(1+144/world.halfX)*bounds.width/2,
      clientY:bounds.top+(1-114/world.halfY)*bounds.height/2
    }));
    if(!preview||(mode==="fly"?preview.height<26:preview.points.length<2))throw Error("missing "+mode+" route preview");
    ui("pilot").click();step(900);
    if(state.mode!==mode||piloting||state.collisions||Math.hypot(state.x-144,state.y-114)>4||
       !events.some(e=>e.type==="waypoint_arrived"&&!e.adjusted))throw Error("tower detour "+mode);
  }
  ui("reset").click();
  ui("tripMode").value="run";
  waypoint={x:62,y:-3};previewTrip();ui("pilot").click();step(60);
  if(ui("roadblock").hidden)throw Error("missing roadblock control");
  ui("roadblock").click();step(8);instruments();pose();view(1/60);renderFrame();
  if(!scene.getObjectByName("City roadblock")?.visible||
     !events.some(e=>e.type==="city_plan"&&e.reason==="obstacle"))throw Error("stale obstacle map");
  step(1200);
  if(piloting||state.collisions||!events.some(e=>e.type==="waypoint_arrived"))throw Error("roadblock detour");
  ui("roadblock").click();
  if(scene.getObjectByName("City roadblock").visible)throw Error("roadblock removal");
  ui("reset").click();
  ui("pause").click();
  if(!state.paused)throw Error("pause");
  ui("pause").click();
  if(state.paused)throw Error("resume");
  ui("target").value="LF";ui("duration").value=0;ui("apply").click();
  const saved=JSON.stringify(state),cityTime=elapsed;
  function openWorkspace(hash){
    location.hash=hash;
    window.dispatchEvent(new Event("hashchange"));
  }
  openWorkspace("rescue");
  if(!rescue.enabled||faults.LF||ui("rate").value!=="1")throw Error("rescue entry");
  ui("openGPS").click();
  for(const [id,value] of Object.entries({BaseLat:0,BaseLon:179.5,TargetLat:0,TargetLon:-179.5}))
    ui("gps"+id).value=value;
  ui("gpsApply").click();
  const reference=rescue.report().gps_reference;
  if(!reference||Math.abs(reference.distance_m-111195)>2||Math.abs(reference.bearing_deg-90)>.01||
     !ui("gpsPosition").textContent.includes("179.50000"))throw Error("GPS reference");
  ui("close").click();ui("motorStatus").click();ui("testRecovery").click();
  const paired=rescue.report().recovery.rows;
  if(paired[0].returned||!paired[1].returned)throw Error("motor recovery comparison");
  ui("close").click();ui("openTolerance").click();
  ui("testTolerance").click();
  if(ui("trialRows").children.length!==5||ui("report").disabled||rescue.report().result!=="ready")
    throw Error("comparison UI");
  ui("close").click();ui("launch").click();step(300);instruments();
  pose();view(1/60);renderFrame();
  if(rescue.report().replans!==1||!ui("missionType").disabled||rescue.report().payload!=="onboard")
    throw Error("delivery detour");
  ui("openSensors").click();step(125);instruments();
  const leftPixels=ui("depthLeft").getContext("2d").getImageData(0,0,64,36).data;
  const rightPixels=ui("depthRight").getContext("2d").getImageData(0,0,64,36).data;
  if(ui("sensorGPS").textContent!=="Dead reckoning"||ui("sensorDetections").textContent!=="1"||
     !leftPixels.some((value,i)=>value!==rightPixels[i]))throw Error("no binocular response during outage");
  ui("sensorAction").click();if(!state.paused)throw Error("sensor pause");
  ui("sensorAction").click();step(210);instruments();
  if(ui("sensorGPS").textContent!=="GPS fix")throw Error("receiver failed to recover");
  ui("sensorDone").click();
  step(2000);instruments();pose();view(1/60);renderFrame();
  const trip=rescue.report();
  if(trip.result!=="returned"||trip.payload!=="delivered"||!trip.droppedAt||trip.minGap<=0||
     trip.neural.live!==110||trip.comparison.rows[1].returned||!trip.comparison.rows[4].returned||
     trip.rotors.length!==6||Math.abs(trip.rotors[1].health-.45)>.01||fly.visible||
     !trip.events.some(e=>e.motor===2&&e.time_s>6)||
     Object.keys(trip.gps_reference).some(k=>/lat|lon/i.test(k)))throw Error("delivery outcome");
  ui("openGPS").click();ui("gpsClear").click();ui("close").click();
  if(rescue.report().gps_reference)throw Error("GPS clearing");
  ui("reset").click();ui("launch").click();step(340);ui("launch").click();step(1500);instruments();
  if(rescue.report().result!=="recalled"||rescue.report().payload!=="onboard")throw Error("supply recall");
  for(const mode of ["quad","flapping","plane","delivery"]){
    ui("reset").click();ui("missionType").value=mode;ui("missionType").onchange();
    ui("launch").click();step(450);instruments();pose();view(1/60);renderFrame();
    if(renderer.getContext().getError()!==0)throw Error("renderer "+mode);
    if(mode!=="delivery"){
      ui("motorStatus").click();instruments();
      if(!ui("motorBars").querySelector(".weak"))throw Error("damage not detected "+mode);
      ui("close").click();
    }
    step(2300);instruments();
    const landed=rescue.report();
    if(mode!=="delivery"&&(!landed.vision?.detections||!landed.gps?.fixes||
      !landed.trace.some(p=>p.gps?.mode==="dead_reckoning")))throw Error("missing sensor trace "+mode);
    if(landed.result!=="returned"||!landed.droppedAt)throw Error(mode+" "+landed.result+" "+landed.reason);
  }
  ui("reset").click();ui("missionType").value="survey";ui("missionType").onchange();
  ui("map").parentElement.click();
  if(!ui("drawer").open||ui("routePlan").hidden)throw Error("rescue map");
  ui("resumeMap").click();
  ui("launch").click();step(365);instruments();
  if(rescue.report().result!=="cruise"||state.z<4)throw Error("rescue cruise");
  pose();view(1/60);renderFrame();
  if(!scene.getObjectByName("Rescue valley").visible||renderer.getContext().getError()!==0)throw Error("valley render");
  step(720);instruments();
  if(rescue.report().result!=="surveyed"||ui("launchText").textContent!=="Return to base")throw Error("outpost touchdown");
  ui("viewPhoto").click();
  if(ui("surveyPhoto").hidden||!ui("drawer").open)throw Error("survey camera viewer");
  ui("close").click();
  ui("launch").click();step(1200);instruments();
  URL.createObjectURL=blob=>{exported=blob;return create.call(URL,blob)};
  HTMLAnchorElement.prototype.click=function(){};
  try{ui("report").click()}finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=linkClick}
  const flight=JSON.parse(await exported.text());
  if(flight.result!=="returned"||!flight.survey||flight.controller.edges!==705||
     !flight.photo.image.startsWith("data:image/jpeg")||flight.photo.image.length<25000||
     !flight.trace.some(p=>p.activity>0&&Math.abs(p.turn)>.25)||flight.trace.length<200)
    throw Error("incomplete rescue log");
  document.body.dataset.flight=btoa(JSON.stringify({duration:flight.elapsed_s,charge:flight.remaining_energy}));
  document.body.dataset.camera=flight.photo.image.split(",")[1];
  ui("reset").click();
  for(const wing of ["LWing","RWing"]){
    ui("target").value=wing;ui("severity").value=100;ui("apply").click();
  }
  ui("launch").click();step(60);
  if(rescue.report().reason!=="Insufficient lift")throw Error("damaged takeoff");
  openWorkspace("city");
  if(rescue.enabled||!faults.LF||JSON.stringify(state)!==saved||elapsed!==cityTime)throw Error("city restore");
  openWorkspace("rescue");
  if(rescue.report().result!=="failed"||!faults.LWing)throw Error("mission restore");
  ui("reset").click();
  if(rescue.report().trace.length||rescue.report().photo||Object.keys(faults).length)throw Error("rescue reset");
  ui("duration").value=2;ui("severity").value=10;ui("apply").click();step(180);
  if(!faults.RWing)throw Error("flight fault expired before launch");
  ui("launch").click();step(125);
  if(faults.RWing)throw Error("timed flight fault did not expire");
  if(performance.getEntriesByType("resource").some(r=>r.name.startsWith("http")))throw Error("external resource load");
  ui("quality").value="balanced";ui("quality").onchange();
  pose();view(1/60);renderFrame();
  if(renderer.getContext().getError()!==0)throw Error("WebGL render error");
  document.body.dataset.result="passed";
 }catch(e){document.body.dataset.result=String(e)}
});
</script>
"""


def verify(chrome, demo_output, camera_output=None):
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
        flight=json.loads(base64.b64decode(re.search(rb'data-flight="([^"]+)"',completed.stdout)[1]))
        print("Valley round trip (s), remaining charge:",flight["duration"],flight["charge"])
        if demo_output:
            demo_output.write_text(json.dumps(trial, indent=2),encoding="utf8")
        if camera_output:
            camera_output.write_bytes(base64.b64decode(re.search(rb'data-camera="([^"]+)"',completed.stdout)[1]))
        print("Forward distance (mm):",trial["healthy"]["forward_mm"],trial["injured"]["forward_mm"])
        print("City and rescue WebGL and control checks passed")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("chrome",type=Path)
    parser.add_argument("--demo-output",type=Path)
    parser.add_argument("--camera-output",type=Path)
    args=parser.parse_args()
    verify(args.chrome,args.demo_output,args.camera_output)
