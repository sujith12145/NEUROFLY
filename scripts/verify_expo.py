"""Exercise the exported paired-flight desk, including WebGL and local exports."""
import argparse
import base64
import json
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]

PROBE = """<script>
window.addEventListener("load",async()=>{
  const checks=[],errors=window.expoErrors;
  const check=(ok,name)=>{
    if(!ok)throw Error(name);
    checks.push(name);document.body.dataset.lastCheck=name;
  };
  const click=id=>ui(id).click();
  function change(id,value){
    ui(id).value=value;
    ui(id).dispatchEvent(new Event("change"));
  }
  function step(n){
    const start=performance.now();
    for(let i=1;i<=n;i++)expoDesk.frame(start+250*i);
  }
  function visit(hash){
    location.hash=hash;
    dispatchEvent(new HashChangeEvent("hashchange"));
  }
  try{
    if(document.body.dataset.dispatchEntry!==undefined){
      check(dispatchDesk?.active&&ui("drTitle").textContent==="Night relay","Standalone dispatch started");
      visit("#expo");
    }
    check(expoDesk?.active&&canvas.parentNode===ui("xpViews"),"Expo started offline");
    check(!renderer.getScissorTest()&&!renderer.getRenderTarget(),"Viewport restored");
    check(ui("xpReport").disabled&&ui("xpJSON").disabled,"Empty exports blocked");
    const exports=[];
    download=(blob,name)=>exports.push({blob,name});
    change("xpSpeed","4");
    click("xpGo");step(11);click("xpGo");
    check(ui("xpStatus").textContent==="Paused"&&ui("xpGPS").textContent.includes("No fix"),"GPS blackout");
    check(ui("xpBalance").textContent.includes("45%"),"Estimated motor health");
    check(ui("xpGraph").width>10&&ui("xpLeft").width===64,"Instruments initialized");
    click("xpExpand");
    ui("xpGraph").dispatchEvent(new KeyboardEvent("keydown",{key:"End"}));
    check(ui("xpGraph").getAttribute("aria-valuenow")===String(ASSETS.brain.neurons-1),"Neuron selection");
    click("xpClose");
    change("xpInspect","0");change("xpCamera","over");
    check(ui("xpEyeTitle").textContent.startsWith("A"),"Baseline telemetry");
    click("xpGo");step(45);
    check(ui("xpStatus").textContent==="Complete"&&ui("xpAPhase").textContent==="Water contact"
      &&ui("xpBPhase").textContent==="Delivered & returned","Motor challenge outcome");
    check(ui("xpMotors").getBoundingClientRect().bottom<=innerHeight,"Telemetry stays visible");
    check(ui("xpEvents").scrollHeight>ui("xpEvents").clientHeight,"Event list scrolls independently");
    click("xpReport");click("xpJSON");
    const report=await exports[0].blob.text(),data=JSON.parse(await exports[1].blob.text());
    check(report.includes(data.provenance.checkpoint_sha256)&&report.includes("Water contact")&&
      data.done&&data.arms[1].returned,"Offline exports match");
    [...ui("xpEvents").children].find(b=>b.textContent.includes("redistributing")).click();
    check(ui("xpStatus").textContent==="Replay"&&ui("xpTime").textContent==="6.10 s","Decision seek");
    click("xpPrev");
    check(ui("xpTime").textContent==="6.00 s","Previous event");
    click("xpNext");
    check(ui("xpTime").textContent==="6.10 s"&&
      ui("xpEvents").querySelectorAll('[aria-current="time"]').length===2,"Simultaneous decisions highlighted");
    click("xpChooseB");
    check(ui("xpInspect").value==="1"&&ui("xpEyeTitle").textContent.startsWith("B"),"Inspect second flight");
    ui("xpSeek").value=3;ui("xpSeek").dispatchEvent(new Event("input"));
    check(ui("xpGPS").textContent==="GPS fix","Replay restored earlier sensors");
    click("xpLive");click("xpJSON");
    check(await exports[2].blob.text()===await exports[1].blob.text(),"Replay preserved evidence");
    visit("#rescue");
    check(!expoDesk.active&&rescue.enabled&&canvas.parentNode===ui("viewport"),"Rescue restored");
    visit("#city");
    check(!rescue.enabled&&ui("cityLink").hasAttribute("aria-current"),"City restored");
    visit("#expo");
    check(ui("xpStatus").textContent==="Complete","Recording retained");
    change("xpPreset","manual");
    click("xpEdit");
    const f=ui("xpForm");
    f.elements.motor.value="4";f.elements.motorLoss.value="39";
    f.requestSubmit();
    check(!ui("xpConfig").open&&ui("xpPreset").value==="custom","Custom challenge applied");
    click("xpGo");step(2);click("xpInject");step(2);click("xpGo");click("xpJSON");
    const manual=JSON.parse(await exports[3].blob.text());
    check(!manual.done&&manual.settings.motor===4&&manual.settings.motorLoss===39&&
      manual.faultTime>0&&manual.arms.every(a=>a.events.some(e=>e.type==="fault"
      &&e.time_s===manual.faultTime))&&ui("xpInject").disabled,"Shared manual fault");
    click("xpReset");
    check(ui("xpTime").textContent==="0.00 s"&&ui("xpReport").disabled,"Reset");
    click("xpUndo");
    check(ui("xpStatus").textContent==="Paused"&&!ui("xpJSON").disabled,"Restore previous pair");
    change("xpPreset","neural");
    click("xpGo");step(50);click("xpJSON");
    const neural=JSON.parse(await exports[4].blob.text());
    check(neural.done&&!neural.arms[0].neural.bypass.length&&neural.arms[1].neural.bypass.length&&
      neural.faultTime===null,"Preflight neural challenge");
    change("xpPreset","control");click("xpGo");step(46);click("xpJSON");
    const clean=JSON.parse(await exports[5].blob.text());
    check(clean.done&&clean.faultTime===null&&clean.arms.every(a=>a.returned&&a.delivered),"No-fault control");
    const citySession=()=>JSON.stringify([state,elapsed,faults,ui("light").value,ui("weather").value,obstacles.length]);
    const before=citySession();
    visit("#dispatch");
    check(dispatchDesk.active&&!expoDesk.active&&canvas.parentNode===ui("viewport"),"Dispatch owns the city viewport");
    const car=scene.getObjectByName("Rescue 07");
    check(car.visible&&car.position.x===-51,"Rescue vehicle on the actual traffic route");
    function relaySteps(n){
      const start=performance.now();
      for(let i=1;i<=n;i++)dispatchDesk.frame(start+250*i);
    }
    change("drRate","2");click("drLaunch");relaySteps(5);click("drLaunch");
    const carX=car.position.x;
    relaySteps(2);
    check(carX>-51&&carX===car.position.x,"Moving vehicle pauses with mission");
    click("drFault");click("drLaunch");relaySteps(11);click("drLaunch");
    check(ui("drHealth").textContent==="70%"&&ui("drTitle").textContent==="Transmitting alert","Damaged fly established link");
    click("drLaunch");relaySteps(48);
    click("drExport");
    const relay=JSON.parse(await exports.at(-1).blob.text());
    check(relay.phase==="complete"&&relay.packet&&relay.collisions===0,"Alert and return flight");
    click("drReplay");relaySteps(6);
    check(ui("drTitle").textContent==="Handoff replay"&&ui("drReplay").textContent==="End replay","Reviewing recorded poses");
    click("drExport");
    check(JSON.stringify(relay)===JSON.stringify(JSON.parse(await exports.at(-1).blob.text())),"Replay left evidence intact");
    relaySteps(15);
    check(ui("drTitle").textContent==="Relay complete","Review restored last state");
    click("drReset");change("drLoss","90");change("drClimate","clear");change("drCam","unit");
    click("drLaunch");relaySteps(4);click("drFault");relaySteps(4);
    check(ui("drTitle").textContent==="Relay stopped"&&ui("drReplay").hidden,"Loss of lift stopped handoff");
    visit("#city");frame(last);
    check(!dispatchDesk.active&&!car.visible&&citySession()===before,"Original city restored");
    visit("#dispatch");
    check(ui("drTitle").textContent==="Relay stopped","Stopped flight retained");
    async function openReview(){
      click("drReview");
      for(let k=0;k<300&&ui("drPairExport").disabled;k++)await new Promise(r=>setTimeout(r,10));
    }
    await openReview();
    check(ui("drSummary").textContent.startsWith("Neither flight")&&!ui("drPairExport").disabled,
      "Review reports failures");
    click("drReviewClose");
    click("drPresenter");
    check(document.body.classList.contains("dr-present")&&!ui("drReturnHUD").hidden,"Presentation mode");
    click("drReturnHUD");click("drSettings");click("drDemo");click("drCancel");
    check(!document.body.classList.contains("dr-present")&&ui("drTitle").textContent==="Relay stopped",
      "Cancel preserves the flight");
    click("drSettings");click("drDemo");click("drApply");
    check(ui("drPlan").textContent.includes("50% loss at 2.20 s")&&ui("drLoss").disabled,"Scheduled preset");
    click("drLaunch");relaySteps(55);
    check(ui("drTitle").textContent==="Relay complete"&&ui("drHealth").textContent==="50%","Scheduled fault and return");
    await openReview();
    check(!ui("drComparison").hidden&&ui("drNow")&&ui("drTable").querySelectorAll("tbody tr").length===5,
      "Comparison plotted");
    click("drPairExport");
    const pair=JSON.parse(await exports.at(-1).blob.text());
    check(pair.schema==="neurofly-dispatch-pair-v1"&&pair.recorded.trim&&!pair.comparison.trim&&
      [pair.recorded,pair.comparison].every(r=>r.events.some(e=>e.type==="left_wing_loss"&&
      e.time_s===2.2&&e.fraction===.5)),"Matched fault on both flights");
    const sample=pair.recorded.trace.find(p=>p.time_s===2.2);
    check(ui("drOnSample").textContent==="On "+Math.hypot(sample.vx,sample.vy).toFixed(2),"Measured speed at fault");
    change("drMetric","height");
    check(ui("drOnSample").textContent==="On "+sample.z.toFixed(2),"Recorded altitude at fault");
    const box=ui("drChart").getBoundingClientRect();
    ui("drChart").dispatchEvent(new MouseEvent("click",{clientX:box.left+box.width/2}));
    check(Math.abs(+ui("drSeek").value-pair.comparison.time_s/2)<.25,"Chart sets replay time");
    ui("drSeek").value=2;ui("drSeek").dispatchEvent(new Event("input"));
    check(ui("drAt").textContent==="2.00 s","Review seek");
    click("drWatch");relaySteps(3);
    check(ui("drTitle").textContent==="Flight replay"&&ui("drHealth").textContent==="50%","Watch from cursor");
    click("drReplay");click("drExport");
    check(JSON.stringify(pair.recorded)===JSON.stringify(JSON.parse(await exports.at(-1).blob.text())),
      "Matched comparison and replay preserved original");
    check(renderer.getContext().getError()===0,"No WebGL errors");
  }catch(e){errors.push(e.stack||String(e))}
  document.body.dataset.expoTest=btoa(unescape(encodeURIComponent(JSON.stringify({checks,errors}))));
});
</script>"""


def verify(chrome, driver, portable=False, dispatch=False):
    filename = "NEUROFLY-Expo.html" if portable else "index.html"
    if dispatch:
        filename = "NEUROFLY-Dispatch.html"
    page = (ROOT / "results" / filename).read_text(encoding="utf8")
    # Keep all app handlers. The probe drives the clock instead of the monitor.
    page = page.replace("requestAnimationFrame(frame);", "")
    page = page.replace("<head>", """<head><script>
      window.expoErrors=[];
      addEventListener('error',e=>expoErrors.push(e.message));
    </script>""", 1)
    body, end, tail = page.rpartition("</body>")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as work:
        folder = Path(work)
        test = folder / "expo.html"
        test.write_text(body + PROBE + end + tail, encoding="utf8")
        result = subprocess.run([
            str(chrome), "--headless", "--no-first-run", "--disable-background-networking",
            "--disable-default-apps", "--disable-sync", "--window-size=1366,768",
            "--force-device-scale-factor=1", "--use-angle=" + driver, "--enable-unsafe-swiftshader",
            "--virtual-time-budget=60000", "--user-data-dir=" + str(folder / "profile"),
            "--dump-dom", test.as_uri() + ("" if portable or dispatch else "#expo"),
        ], check=True, capture_output=True, timeout=300)
    match = re.search(rb'data-expo-test="([^"]+)"', result.stdout)
    if not match:
        last = re.search(rb'<body[^>]*>', result.stdout)
        status = last[0][:400].decode(errors="replace") if last else "No document"
        raise RuntimeError(status + " " + result.stderr[-900:].decode(errors="replace"))
    data = json.loads(base64.b64decode(match[1]))
    print(json.dumps(data, indent=2))
    if data["errors"] or not data["checks"]:
        raise RuntimeError("Expo verification failed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("chrome", type=Path)
    parser.add_argument("--driver", default="d3d11")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--portable", action="store_true")
    group.add_argument("--dispatch", action="store_true")
    args = parser.parse_args()
    verify(args.chrome, args.driver, args.portable, args.dispatch)
