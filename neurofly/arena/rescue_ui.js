// The two workspaces share a renderer and camera controls. Keep timers,
// damage, waypoint progress and telemetry separate when switching tabs.
function createRescueInterface(){
  let course,scenery,flight,chart,photo,enabled=false,citySession,missionSession;
  const settings=["cam","zoom","light","weather","rate","wind","target","severity","duration"];
  const status={
    ready:"Ready for launch",ascent:"Climbing",cruise:"Survey in progress",
    descent:"Landing",surveyed:"Outpost reached",returned:"Survey complete",failed:"Flight stopped"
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
    map.title=enabled?"Survey route and model details":"City map and destinations";
    map.setAttribute("aria-label",map.title);
    ui("map").width=enabled?500:320;
    ui("routeStatus").hidden=enabled||!piloting;
    for(const option of ui("target").options){
      option.disabled=option.hidden=enabled&&!["LWing","RWing","steer"].includes(option.value);
    }
    for(const unit of document.querySelectorAll(".unit"))unit.textContent=enabled?"u":"mm";
    ui("speedUnit").textContent=enabled?"u/s":"mm/s";
    ui("altLabel").textContent=enabled?"Clearance":"Altitude";
    ui("distLabel").textContent=enabled?"To goal":"Distance";
    if(enabled){
      if(!scenery){
        course=makeRescueCourse();
        scenery=createRescueScene(course);
        chart=createSurveyMap(course);
      }
      if(missionSession)restore(missionSession);
      else {
        ui("rate").value="1";ui("wind").value=0;ui("target").value="LWing";
        ui("light").value="Golden hour";ui("weather").value="Clear";
        reset();
      }
    }else restore(citySession);
    scenery.group.visible=enabled;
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
    photo=null;ui("viewPhoto").hidden=true;ui("outpostImage").removeAttribute("src");
    flight=createRescueFlight(course,createArenaBrain(ASSETS.brain));
    Object.assign(state,initial,{mode:"fly"});
    clearDamage();showFaults();updateFaultTints();
    ui("comparisonResult").textContent="";
    ui("cam").value="chase";recenter();cameraReady=false;
    elapsed=0;keys.clear();setPaused(false);sync();instruments();
  }
  function move(dt){
    flight.advance(dt,{wind:+ui("wind").value,rain:ui("weather").value==="Rain",faults});
    sync();
    const s=flight.s;
    if(!photo&&!s.inbound&&s.phase==="descent"){
      const position={x:s.x,y:s.y,z:s.z+.95};
      photo={time_s:s.t,...position,view:"nadir, north up",image:surveyImage(course,position)};
      ui("outpostImage").src=photo.image;
      ui("photoPosition").textContent="Descent at "+s.t.toFixed(2)+" s · North up · "+
        (s.clearance+.95).toFixed(1)+" u above ground";
      ui("viewPhoto").hidden=false;
    }
  }
  function log(type,details){
    if(flight)flight.s.events.push({time_s:flight.s.t,type,...details});
  }
  function report(){
    const s=flight.s;
    const {dataset,neurons,edges,graph_sha256,checkpoint_sha256,checkpoint}=ASSETS.brain;
    return {model:"NEUROFLY offline valley drill v1",units:"model units (u), seconds, radians",
      guidance:"A* from stored map, mirrored graph steering and pace, bounded thrust servo",
      controller:{dataset,neurons,edges:edges.length,graph_sha256,checkpoint,checkpoint_sha256},
      result:s.phase,reason:s.reason,elapsed_s:s.t,remaining_energy:s.charge,travelled:s.distance,
      course:{start:course.start,target:course.target,water:course.water,obstacles:course.obstacles},
      survey:s.survey,photo,events:s.events,trace:s.trace};
  }
  function drawMap(full){
    const canvas=ui(full?"routeMap":"map"),ctx=canvas.getContext("2d");
    chart(ctx,flight.s);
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
    ui("neuralText").textContent=s.signal?
      "Mean activity "+s.signal.activity.toFixed(3)+" · Turn "+s.signal.turn.toFixed(2):
      ASSETS.brain.neurons+" neurons · "+ASSETS.brain.edges.length+" connections";
    const done=s.phase==="returned"||s.phase==="failed";
    ui("objective").textContent=done?status[s.phase]:s.phase==="surveyed"?"Survey logged":s.inbound?"Return to base":"Reach Hill Outpost";
    ui("brief").textContent=s.reason||(s.phase==="returned"?"Landed at base. Save your flight report.":
      s.phase==="surveyed"?"Carry the flight log back to base.":
      s.inbound?"Follow the route to the orange pad.":"Cross the flood and bypass the rockfall.");
    ui("launchText").textContent=done?"New survey":s.phase==="surveyed"?"Return to base":
      flight.active()?"View route":"Launch survey";
    ui("report").disabled=!s.trace.length;
    const message=state.paused?"Paused":s.phase==="cruise"&&s.inbound?"Returning":status[s.phase];
    if(ui("missionPhase").textContent!==message)ui("missionPhase").textContent=message;
    if(Object.keys(faults).length)showFaults();
    drawMap(false);
    if(ui("drawer").open&&!ui("routePlan").hidden)drawMap(true);
  }
  function init(){
    ui("exportImage").onclick=()=>{
      if(!photo)return;
      const link=document.createElement("a");
      link.href=photo.image;link.download="neurofly-outpost.jpg";link.click();
    };
    ui("resumeMap").onclick=()=>ui("drawer").close();
    ui("graphInfo").textContent=ASSETS.brain.neurons+" FlyWire neurons and "+ASSETS.brain.edges.length+
      " directed connections. Activity is the mean absolute state across two mirrored evaluations of the healthy model.";
    ui("launch").onclick=()=>{
      if(flight.active()){ui("map").parentElement.click();return}
      if(["failed","returned"].includes(flight.s.phase)){reset();return}
      setPaused(false);
      flight.launch();
      log("plan",{waypoints:flight.s.path});
      instruments();
    };
    ui("report").onclick=()=>download(new Blob([JSON.stringify(report(),null,2)],{type:"application/json"}),"neurofly-survey.json");
    addEventListener("hashchange",switchWorkspace);switchWorkspace();
  }
  return {init,reset,move,log,report,instruments,drawMap,floor,
    flightTime:()=>flight.s.t,
    legTuck:()=>T.MathUtils.smoothstep(flight.s.clearance,.15,1.7),
    update:()=>scenery.update(elapsed),get enabled(){return enabled}};
}

// Render once from the descending fly. The image is an observation for the
// operator, independent of the external orbit camera and steering inputs.
function surveyImage(course,position){
  const w=800,h=600;
  const eye=new T.PerspectiveCamera(99,w/h,.05,150);
  eye.position.set(position.x+course.originX,position.y,position.z);
  eye.up.set(0,1,0);eye.lookAt(eye.position.x,eye.position.y,position.z-1);
  const target=new T.WebGLRenderTarget(w,h,{colorSpace:T.SRGBColorSpace});
  const previous=renderer.getRenderTarget(),pixels=new Uint8Array(w*h*4);
  const visible=[fly,contact,rain].map(obj=>obj.visible);
  try{
    fly.visible=contact.visible=rain.visible=false;
    renderer.setRenderTarget(target);
    renderer.render(scene,eye);
    renderer.readRenderTargetPixels(target,0,0,w,h,pixels);
  }finally{
    renderer.setRenderTarget(previous);
    [fly.visible,contact.visible,rain.visible]=visible;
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
    stroke(s.path,"#f9f3d8",[3,2]);stroke(s.trace,"#70fdd3",[]);
    for(const pt of [course.start,course.target]){
      disk(ctx,pt.x,pt.y,4.4,"#092b32");disk(ctx,pt.x,pt.y,3,pt===course.start?"#ff9e42":"#53ffdc");
    }
    ctx.translate(s.x,s.y);ctx.rotate(s.heading);ctx.lineWidth=1.2;
    ctx.beginPath();ctx.moveTo(6,0);ctx.lineTo(-4,4);ctx.lineTo(-2,0);ctx.lineTo(-4,-4);ctx.closePath();
    ctx.strokeStyle="#101d24";ctx.fillStyle="#fff";ctx.stroke();ctx.fill();ctx.restore();
  };
}
