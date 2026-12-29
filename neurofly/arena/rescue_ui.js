// The two workspaces share a renderer and camera controls. Keep timers,
// damage, waypoint progress and telemetry separate when switching tabs.
function createRescueInterface(){
  let course,scenery,flight,chart,photo,enabled=false,citySession,missionSession;
  let gps,aid,drone,plane,config,neural,comparison=null,recovery=null,demoPending=false,demoActive=false;
  const settings=["cam","zoom","light","weather","rate","wind","target","severity","duration"];
  const status={
    ready:"Ready for launch",ascent:"Climbing",cruise:"Survey in progress",
    descent:"Landing",surveyed:"Outpost reached",returned:"Survey complete",failed:"Flight stopped",
    braking:"Braking",unloading:"Unloading",recalled:"Recalled to base",
    diverting:"Emergency descent",holding:"Waiting on pad"
  };
  function saveSession(){
    return {state:{...state},faults:{...faults},expiry:{...expiry},elapsed,orbit,tilt,
      controls:settings.map(id=>ui(id).value),comparison:ui("comparisonResult").textContent};
  }
  function clearDamage(){
    for(const table of [faults,expiry])for(const key of Object.keys(table))delete table[key];
  }
  function restore(session){
    Object.assign(state,session.state);
    clearDamage();Object.assign(faults,session.faults);Object.assign(expiry,session.expiry);
    elapsed=session.elapsed;orbit=session.orbit;tilt=session.tilt;
    settings.forEach((id,i)=>{ui(id).value=session.controls[i]});
    ui("zoom").oninput();ui("severity").oninput();
    ui("comparisonResult").textContent=session.comparison;
    setPaused(state.paused);showFaults();updateFaultTints();
  }
  function switchWorkspace(){
    const next=location.hash==="#rescue";
    if(next===enabled)return;
    if(next)citySession=saveSession();
    else missionSession=saveSession();
    enabled=next;
    if(ui("drawer").open)ui("drawer").close();
    keys.clear();ui("notice").textContent="";
    document.body.classList.toggle("rescue",enabled);
    document.title=enabled?"NEUROFLY · Rescue drill":"NEUROFLY · City arena";
    ui("viewport").setAttribute("aria-label",enabled?"Interactive 3D rescue simulation":"Interactive 3D city");
    for(const id of ["cityLink","rescueLink"])ui(id).removeAttribute("aria-current");
    ui(enabled?"rescueLink":"cityLink").setAttribute("aria-current","page");
    const map=ui("map").parentElement;
    map.title=enabled?"Route and flight decisions":"City map and destinations";
    map.setAttribute("aria-label",map.title);
    ui("map").width=enabled?500:320;
    ui("routeStatus").hidden=enabled||!piloting;
    for(const unit of document.querySelectorAll(".unit"))unit.textContent=enabled?"u":"mm";
    ui("speedUnit").textContent=enabled?"u/s":"mm/s";
    ui("altLabel").textContent=enabled?"Clearance":"Altitude";
    ui("distLabel").textContent=enabled?"To goal":"Distance";
    if(enabled){
      if(!scenery){
        course=makeRescueCourse();
        scenery=createRescueScene(course);
        chart=createSurveyMap(course);
        aid=createAidScene(course,scenery,fly);
        drone=createDroneScene(scene);
        plane=createPlaneScene(scene);
        gps=createGPSPlan(()=>instruments());
      }
      if(missionSession)restore(missionSession);
      else {
        ui("rate").value="1";ui("wind").value=0;ui("target").value="LWing";
        ui("light").value="Golden hour";ui("weather").value="Clear";
        reset();
      }
    }else restore(citySession);
    scenery.group.visible=enabled;
    faultTargets();
    updateAid();
    ui("windValue").value=ui("wind").value+(enabled?" u/s":" mm/s");fillSlider(ui("wind"));
    document.body.classList.toggle("airborne",state.mode==="fly");
    weather();cameraReady=false;last=performance.now();
    if(enabled)instruments();
    else drawMap(false);
  }
  function floor(x,y){return Math.max(course.water,course.ground(x-course.originX,y))}
  function sync(){
    const s=flight.s;
    Object.assign(state,{x:s.x+course.originX,y:s.y,z:s.z,heading:s.heading,
      v:Math.hypot(s.vx,s.vy,s.vz),vz:s.vz,bank:s.bank,air:s.air,phase:s.wingCycle,distance:s.distance});
  }
  function reset(){
    clearDamage();showFaults();updateFaultTints();
    ui("comparisonResult").textContent="";
    ui("cam").value="chase";recenter();cameraReady=false;
    Object.assign(state,initial,{mode:"fly"});
    elapsed=0;keys.clear();setPaused(false);
    configure();
  }
  function updateAid(){
    const s=flight.s;
    aid.update(s.delivery?s:null,enabled,elapsed);
    const pose={...s,x:s.x+course.originX};
    drone.update(pose,enabled,elapsed);
    plane.update(pose,enabled&&config.plane,elapsed);
    fly.visible=!enabled||(!s.rotors&&!config.plane);
  }
  function faultTargets(){
    const n=config.rotors||0;
    for(const option of ui("target").options){
      const k=option.value,motor=k.startsWith("M");
      const show=!enabled?!motor:n?motor&&Number(k.slice(1))<=n:["LWing","RWing","steer"].includes(k);
      option.disabled=option.hidden=!show;
      if(!show&&option.selected)ui("target").value=n&&enabled?"M2":"LWing";
    }
  }
  function motorPanel(s){
    const drives=s.rotors||s.wings;
    const weak=drives.filter(r=>r.health<.99).length;
    const message=s.emergency||s.recallReason||(weak?
      config.compensate?"Rebalancing active":"Recovery off":demoPending?
        (config.rotors?"M2":"Left wing")+" test at 6 s":"Flight monitor");
    ui("motorStatus").textContent=message+(s.rotors?" · "+(s.imbalance*180/Math.PI).toFixed(1)+"°":"");
    if(ui("motorLab").hidden)return;
    ui("motorConclusion").textContent=message+" · "+weak+" of "+drives.length+(s.rotors?" motors":" wings")+" impaired";
    drives.forEach(({health,power},i)=>{
      const row=ui("motorBars").children[i];
      row.classList.toggle("weak",health<.99);
      row.children[1].value=power;
      row.children[2].textContent=Math.round(power*100)+"%";
      row.children[3].textContent=Math.round(health*100)+"% health";
    });
    ui("motorMargin").textContent=(s.rotors?"Peak imbalance "+(s.peakImbalance*180/Math.PI).toFixed(1)+"°":
      config.plane?"Airspeed "+(s.airspeed||0).toFixed(1)+" u/s · Stall "+(s.stallSpeed||0).toFixed(1)+" u/s":"Paired flapping wings")+
      (s.reserve==null?"":" · Estimated balanced lift "+s.reserve.toFixed(2)+"× weight");
  }
  function sensorOptions(){
    const gps=ui("enableGPS").checked,drop=gps&&ui("gpsBlackout").checked;
    ui("gpsBlackout").disabled=!gps;
    function seconds(id){
      const input=ui(id);
      input.disabled=!drop;
      input.value=clamp(Math.round(+(input.value||input.defaultValue)),+input.min,+input.max);
      return +input.value;
    }
    const start_s=seconds("blackoutStart"),duration_s=seconds("blackoutDuration");
    return {gps,vision:ui("enableVision").checked,gpsBlackout:drop?{start_s,duration_s}:null};
  }
  function gpsSummary(s){
    if(!s.gps)return null;
    const {mode,fixes,age_s,accuracy,fix,x,y}=s.gps;
    return {mode,fixes,age_s,accuracy,last_fix_s:fix?.time_s??null,error_u:Math.hypot(s.x-x,s.y-y)};
  }
  function sensorPanel(s){
    const nav=s.gps,vision=s.vision;
    const drifting=nav?.mode==="dead_reckoning"&&s.t>0;
    const status=!nav?"GPS off":drifting?"Dead reckoning":nav.fixes?"GPS fix":"Awaiting fix";
    ui("sensorBadge").textContent=drifting?"GPS lost":status;
    ui("openSensors").classList.toggle("lost",drifting);
    if(ui("sensorLab").hidden)return;
    ui("sensorGPS").classList.toggle("lost",drifting);
    if(ui("sensorGPS").textContent!==status)ui("sensorGPS").textContent=status;
    ui("sensorClock").textContent=(state.paused?"Paused · ":"")+s.t.toFixed(1)+" s";
    ui("depthPreview").hidden=!vision;
    if(vision){
      const {width,height,left,right}=flight.eyes;
      ui("depthLeft").getContext("2d").putImageData(new ImageData(left,width,height),0,0);
      ui("depthRight").getContext("2d").putImageData(new ImageData(right,width,height),0,0);
      ui("depthFormat").textContent=width+" × "+height+" · "+vision.hz+" Hz";
    }
    ui("sensorFixes").textContent=nav?.fixes??"—";
    ui("sensorAge").textContent=nav?.fix?nav.age_s.toFixed(2)+" s":"—";
    ui("sensorError").textContent=nav&&s.t?gpsSummary(s).error_u.toFixed(3)+" u":"—";
    ui("sensorDetections").textContent=vision?.detections??"—";
    ui("sensorReplans").textContent=s.replans;
    ui("sensorGap").textContent=s.minGap==null?"—":s.minGap.toFixed(2)+" u";
    const last=s.events.findLast(e=>e.type==="vision_detection");
    ui("sensorEvidence").textContent=!vision?"Depth cameras off. The simulator supplies obstacle data.":
      last?"Obstacle detected at "+last.time_s.toFixed(2)+" s · Range "+last.range.toFixed(1)+" u":
      s.phase==="ready"?"Cameras ready. Launch to watch for unmapped obstacles.":
      "No new obstacle confirmed · "+vision.frames+" stereo frames";
    ui("sensorAction").textContent=s.phase==="ready"?"Launch delivery":!flight.active()?"Save report":
      state.paused?"Resume":"Pause";
  }
  function configure(){
    const mode=ui("missionType").value,delivery=mode!=="survey";
    const rotors=mode==="hex"?6:mode==="quad"?4:0;
    const seed=Math.round(clamp(+ui("lesionSeed").value,0,999999));
    ui("lesionSeed").value=seed;
    config=delivery?{delivery,loss:+ui("loss").value,seed,adapt:ui("adapt").checked,
      mass:+ui("mass").value/100,rockfall:ui("rockfall").checked}:{delivery};
    const count=rotors||(["flapping","plane"].includes(mode)?2:0);
    const sample={key:rotors?"M2":"LWing",loss:rotors===6?.55:rotors===4?.30:mode==="plane"?.25:.35,at:6};
    demoActive=false;
    demoPending=!!count&&ui("demoMotor").checked;
    ui("openSensors").hidden=!count;
    if(count)Object.assign(config,{...sensorOptions(),rotors,flapping:mode==="flapping",plane:mode==="plane",
      compensate:ui("compensate").checked,demo:demoPending?sample:null});
    ui("demoDescription").textContent="Test "+Math.round(sample.loss*100)+"% loss on "+(rotors?"M2":"left wing")+" at 6 s";
    ui("motorStatus").hidden=!count;
    ui("motorBars").replaceChildren();
    for(let i=1;i<=count;i++){
      const row=document.createElement("div");
      const name=rotors?"M"+i:i===1?"L":"R";
      row.innerHTML='<b>'+name+'</b><progress max="1" aria-label="'+name+' command"></progress><span></span><span></span>';
      ui("motorBars").append(row);
    }
    faultTargets();
    const brain=delivery?missionBrain(ASSETS.brain,config):createArenaBrain(ASSETS.brain);
    neural=brain.info||null;
    flight=createRescueFlight(course,brain,config);
    comparison=recovery=null;
    ui("recoveryResults").textContent="";
    ui("trialOutcome").hidden=true;
    ui("openTolerance").hidden=ui("cargoStatus").hidden=!delivery;
    photo=null;ui("viewPhoto").hidden=true;ui("outpostImage").removeAttribute("src");
    if(neural){
      ui("graphStats").textContent=neural.live+" of "+ASSETS.brain.neurons+" neurons active · "+
        neural.removedEdges+" edges removed · "+neural.bypass.length+" bypasses · "+
        (neural.calibration?"decoder refitted":"original decoder");
    }
    updateAid();sync();instruments();
  }
  function trialInput(){
    const durations=Object.fromEntries(Object.keys(faults).map(k=>[k,
      Number.isFinite(expiry[k])?Math.max(0,expiry[k]-flight.s.t):null]));
    const input={wind:+ui("wind").value,rain:ui("weather").value==="Rain",faults:{...faults},durations};
    if(demoActive&&config.demo)delete input.faults[config.demo.key];
    return input;
  }
  function compareRecovery(){
    const input=trialInput();
    const rows=[false,true].map(compensate=>({compensate,...evaluateDelivery(course,ASSETS.brain,{...config,compensate},input)}));
    recovery={config,input,rows};
    ui("recoveryResults").textContent=rows.map(r=>(r.compensate?"On":"Off")+" · "+
      (r.returned?"Delivered and home":r.reason||r.recallReason||r.result)+" · "+r.time_s.toFixed(1)+" s").join("\n");
    ui("report").disabled=false;
  }
  function runTrials(){
    const input=trialInput();
    const rows=deliveryComparison(course,ASSETS.brain,config,input);
    comparison={config,input,rows};
    ui("trialRows").replaceChildren();
    const notes=[];
    for(const r of rows){
      const tr=document.createElement("tr");
      const outcome=r.returned?"Delivered + home":r.delivered?"Drop only":r.result==="recalled"?"Recalled":"Failed";
      tr.classList.toggle("success",r.returned);
      for(const v of [r.name,outcome,r.time_s.toFixed(1)+" s",Math.round(100*r.remainingEnergy)+"%"]){
        const td=document.createElement("td");td.textContent=v;tr.append(td);
      }
      ui("trialRows").append(tr);
      if(!r.returned)notes.push(r.name+" — "+(r.reason||r.recallReason||r.result));
    }
    ui("trialSummary").textContent="Seed "+config.seed+" · "+config.loss+"% loss · Wind "+input.wind+
      " u/s · "+(input.rain?"Rain":"Dry")+" · "+Object.keys(input.faults).length+" actuator faults"+
      (config.demo&&!input.faults[config.demo.key]?" · "+ui("demoDescription").textContent:"");
    ui("trialDetails").textContent=notes.join(" · ");
    ui("trialOutcome").hidden=false;
    ui("report").disabled=false;
  }
  function move(dt){
    if(demoPending&&flight.active()&&flight.s.t>=config.demo.at){
      const {key,loss}=config.demo;
      demoPending=false;
      if(!faults[key]){
        demoActive=true;
        faults[key]=loss;expiry[key]=Infinity;
        log("fault",{target:key,impairment:loss,duration_s:0,source:"demo"});
        showFaults();
      }
    }
    flight.advance(dt,{wind:+ui("wind").value,rain:ui("weather").value==="Rain",faults});
    sync();
    const s=flight.s;
    if(!photo&&!s.inbound&&s.phase==="descent"){
      const position={x:s.x,y:s.y,z:s.z+.95};
      photo={time_s:s.t,...position,view:"nadir, north up",image:surveyImage(course,position,drone.group,plane.group)};
      ui("outpostImage").src=photo.image;
      ui("photoPosition").textContent="Descent at "+s.t.toFixed(2)+" s · North up · "+
        (s.clearance+.95).toFixed(1)+" u above ground";
      ui("viewPhoto").hidden=false;
    }
  }
  function log(type,details){
    if(type==="clear"||type==="fault"&&!details.source&&(demoPending||details.target===config?.demo?.key)){
      demoPending=demoActive=false;
      if(config?.demo){config={...config,demo:null};ui("demoMotor").checked=false}
    }
    if(flight)flight.s.events.push({time_s:flight.s.t,type,...details});
  }
  function report(){
    const s=flight.s;
    const {dataset,neurons,edges,graph_sha256,checkpoint_sha256,checkpoint}=ASSETS.brain;
    return {model:"NEUROFLY offline valley drill v2",units:"model units (u), seconds, radians",
      guidance:"A* from stored map, mirrored graph steering and pace, bounded thrust servo",
      controller:{dataset,neurons,edges:edges.length,graph_sha256,checkpoint,checkpoint_sha256},
      config,neural,comparison,gps_reference:gps.summary(),payload:s.payload,droppedAt:s.droppedAt,
      gps:gpsSummary(s),vision:s.vision?{...s.vision}:null,
      recovery,rotors:s.rotors,wings:s.wings,peakImbalanceRad:s.rotors?s.peakImbalance:null,emergency:s.emergency,
      hazard:s.hazard,replans:s.replans,minGap:s.minGap,recallReason:s.recallReason,
      result:s.phase,reason:s.reason,elapsed_s:s.t,remaining_energy:s.charge,travelled:s.distance,
      course:{start:course.start,target:course.target,water:course.water,obstacles:course.obstacles},
      survey:s.survey,photo,events:s.events,
      trace:s.gps?s.trace.map(sample=>({...sample,gps:gpsSummary(sample)})):s.trace};
  }
  function drawMap(full){
    const canvas=ui(full?"routeMap":"map"),ctx=canvas.getContext("2d");
    chart(ctx,flight.s);
    if(full){
      const decisions=flight.s.events.filter(e=>e.type==="decision");
      ui("routeDecisions").textContent=decisions.slice(-5).map(e=>e.time_s.toFixed(1)+" s · "+e.text).join("\n");
    }
  }
  function instruments(){
    const s=flight.s;
    ui("district").textContent="Kestrel Valley";
    ui("clock").textContent=[Math.floor(s.t/60),Math.floor(s.t%60)].map(n=>String(n).padStart(2,"0")).join(":");
    ui("speed").textContent=state.v.toFixed(1);
    ui("alt").textContent=s.clearance.toFixed(1);
    ui("dist").textContent=s.remaining.toFixed(1);
    ui("chargeBar").style.width=100*s.charge+"%";
    ui("charge").textContent=Math.round(s.charge*100)+"%";
    const projected=gps.project(course,s.gps||s);
    if(projected)ui("gpsPosition").textContent=projected.lat.toFixed(5)+", "+projected.lon.toFixed(5);
    ui("openGPS").textContent=projected?"GPS route ✓":"GPS route";
    ui("neuralText").textContent=(neural?neural.live+"/":"")+ASSETS.brain.neurons+" neurons · "+
      (s.signal?"Activity "+s.signal.activity.toFixed(3):neural?neural.bypass.length+" bypasses":ASSETS.brain.edges.length+" edges");
    const done=["returned","failed","recalled"].includes(s.phase);
    ui("missionType").disabled=ui("motorSettings").disabled=ui("trialSettings").disabled=s.phase!=="ready";
    ui("sensorSettings").disabled=s.phase!=="ready";
    if(s.rotors||s.wings){motorPanel(s);sensorPanel(s)}
    const phase=s.delivery&&s.phase==="returned"?"Delivery complete":
      s.phase==="cruise"?(s.inbound?"Returning":s.delivery?"En route":"Survey in progress"):
      status[s.phase]||s.phase.charAt(0).toUpperCase()+s.phase.slice(1);
    ui("objective").textContent=done?phase:s.phase==="surveyed"?"Survey logged":s.phase==="unloading"?"Unloading kit":
      s.inbound?"Return to base":s.delivery?"Deliver to Hill Outpost":"Reach Hill Outpost";
    ui("brief").textContent=s.reason||s.emergency||(s.phase==="returned"?"Landed at base. Save your flight report.":
      s.phase==="recalled"?s.recallReason+" · Kit retained":
      s.phase==="surveyed"?"Carry the flight log back to base.":
      s.phase==="unloading"?"Landed. Preparing the return flight.":
      s.decision&&s.t-s.decisionTime<2.5?s.decision:
      s.inbound?(s.recallReason||"Following the route to the orange pad."):
      s.delivery?"Land, unload the kit and return automatically.":"Cross the flood and bypass the rockfall.");
    ui("cargoStatus").textContent=(s.payload==="delivered"?"Kit delivered":"Kit onboard")+" · "+
      (s.phase==="ready"?(config.adapt?"Graph recovery on":"Graph recovery off"):s.replans+(s.replans===1?" replan":" replans"));
    ui("launchText").textContent=done?"New mission":s.phase==="surveyed"?"Return to base":
      flight.active()?(s.delivery&&!s.inbound&&!s.emergency&&s.phase!=="unloading"?"Recall":"View route"):
      s.delivery?"Launch delivery":"Launch survey";
    ui("report").disabled=!s.trace.length&&!comparison&&!recovery;
    const message=state.paused?"Paused":phase;
    if(ui("missionPhase").textContent!==message)ui("missionPhase").textContent=message;
    if(Object.keys(faults).length)showFaults();
    drawMap(false);
    if(ui("drawer").open&&!ui("routePlan").hidden)drawMap(true);
  }
  function init(){
    ui("missionType").onchange=()=>{clearDamage();showFaults();updateFaultTints();configure()};
    ui("motorFault").onclick=()=>{
      ui("drawer").close();document.querySelector("[data-open=fault]").click();
    };
    for(const id of ["loss","mass"]){
      ui(id).oninput=()=>ui(id+"Value").textContent=ui(id).value+"%";
      ui(id).oninput();
    }
    for(const id of ["loss","mass","lesionSeed","rockfall","adapt","compensate","demoMotor",
      "enableVision","enableGPS","gpsBlackout","blackoutStart","blackoutDuration"])ui(id).onchange=configure;
    ui("openSensors").addEventListener("click",()=>sensorPanel(flight.s));
    ui("sensorDone").onclick=()=>ui("drawer").close();
    ui("sensorAction").onclick=()=>{
      ui(flight.s.phase==="ready"?"launch":flight.active()?"pause":"report").click();
      instruments();
    };
    ui("testTolerance").onclick=runTrials;
    ui("testRecovery").onclick=compareRecovery;
    ui("exportImage").onclick=()=>{
      if(!photo)return;
      const link=document.createElement("a");
      link.href=photo.image;link.download="neurofly-outpost.jpg";link.click();
    };
    ui("resumeMap").onclick=()=>ui("drawer").close();
    ui("graphInfo").textContent=ASSETS.brain.neurons+" FlyWire neurons and "+ASSETS.brain.edges.length+
      " directed connections before damage. Activity is the mean absolute state across two mirrored evaluations of the selected graph.";
    ui("launch").onclick=()=>{
      if(flight.recall()){setPaused(false);instruments();return}
      if(flight.active()){ui("map").parentElement.click();return}
      if(["failed","returned","recalled"].includes(flight.s.phase)){reset();return}
      setPaused(false);
      flight.launch();
      instruments();
    };
    ui("report").onclick=()=>download(new Blob([JSON.stringify(report(),null,2)],{type:"application/json"}),
      flight.s.delivery?"neurofly-delivery.json":"neurofly-survey.json");
    addEventListener("hashchange",switchWorkspace);switchWorkspace();
  }
  return {init,reset,move,log,report,instruments,drawMap,floor,
    flightTime:()=>flight.s.t,
    legTuck:()=>T.MathUtils.smoothstep(flight.s.clearance,.15,1.7),
    update:()=>{scenery.update(elapsed);updateAid()},get enabled(){return enabled}};
}

// Render once from the descending fly. The image is an observation for the
// operator, independent of the external orbit camera and steering inputs.
function surveyImage(course,position,drone,plane){
  const w=800,h=600;
  const eye=new T.PerspectiveCamera(99,w/h,.05,150);
  eye.position.set(position.x+course.originX,position.y,position.z);
  eye.up.set(0,1,0);eye.lookAt(eye.position.x,eye.position.y,position.z-1);
  const target=new T.WebGLRenderTarget(w,h,{colorSpace:T.SRGBColorSpace});
  const previous=renderer.getRenderTarget(),pixels=new Uint8Array(w*h*4);
  const hidden=[fly,contact,rain,drone,plane],visible=hidden.map(obj=>obj.visible);
  try{
    // The planar texture belongs to the external camera, not the survey camera.
    planar?.disable();
    for(const obj of hidden)obj.visible=false;
    renderer.setRenderTarget(target);
    renderer.render(scene,eye);
    renderer.readRenderTargetPixels(target,0,0,w,h,pixels);
  }finally{
    renderer.setRenderTarget(previous);
    hidden.forEach((obj,i)=>obj.visible=visible[i]);
    target.dispose();
  }
  const image=document.createElement("canvas");
  image.width=w;image.height=h;
  const ctx=image.getContext("2d"),frame=ctx.createImageData(w,h);
  for(let row=0;row<h;row++){
    frame.data.set(pixels.subarray(row*4*w,(row+1)*4*w),(h-1-row)*w*4);
  }
  ctx.putImageData(frame,0,0);
  return image.toDataURL("image/jpeg",.92);
}

function createSurveyMap(course){
  // Bake the static relief once, then overlay the plan and measured track.
  const base=document.createElement("canvas");base.width=600;base.height=384;
  const g=base.getContext("2d");
  for(let i=0;i<base.width;i+=2)for(let j=0;j<base.height;j+=2){
    const x=i/4-course.halfX,y=course.halfY-j/4,h=course.ground(x,y);
    const b=Math.round(5*h);
    g.fillStyle=h<course.water?"#287da3":"rgb("+ (23+b)+","+(53+b)+","+(52+b/2)+")";
    g.fillRect(i,j,2,2);
  }
  function disk(ctx,x,y,r,fill){
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();
  }
  g.translate(300,192);g.scale(4,-4);
  for(const o of course.obstacles)disk(g,o.x,o.y,o.r,{pine:"#122f2c",rock:"#a57857",hut:"#bcc2af"}[o.kind]);
  return (ctx,s)=>{
    const {width:w,height:h}=ctx.canvas;
    ctx.drawImage(base,0,0,w,h);
    ctx.save();ctx.translate(w/2,h/2);ctx.scale(w/150,-h/96);
    function stroke(points,color,style){
      ctx.beginPath();ctx.setLineDash(style);
      for(const pt of points)ctx.lineTo(pt.x,pt.y);
      ctx.lineWidth=1.25;ctx.strokeStyle=color;ctx.stroke();
    }
    if(s.hazard)disk(ctx,s.hazard.x,s.hazard.y,s.hazard.r,"#ff7641");
    stroke(s.path,"#f9f3d8",[3,2]);stroke(s.trace,"#70fdd3",[]);
    for(const pt of [course.start,course.target]){
      disk(ctx,pt.x,pt.y,4.4,"#092b32");disk(ctx,pt.x,pt.y,3,pt===course.start?"#ff9e42":"#53ffdc");
    }
    ctx.translate(s.x,s.y);ctx.rotate(s.heading);ctx.lineWidth=1.2;
    ctx.beginPath();ctx.moveTo(6,0);ctx.lineTo(-4,4);ctx.lineTo(-2,0);ctx.lineTo(-4,-4);ctx.closePath();
    ctx.strokeStyle="#101d24";ctx.fillStyle="#fff";ctx.stroke();ctx.fill();ctx.restore();
  };
}
