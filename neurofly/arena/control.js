const streetLife=createStreetLife();
const faultSurfaces=new Map();
const targets={LF:"Left front leg",LM:"Left middle leg",LH:"Left hind leg",RF:"Right front leg",RM:"Right middle leg",RH:"Right hind leg",LWing:"Left wing",RWing:"Right wing",grip:"Ground adhesion",steer:"Steering response"};
const clamp=T.MathUtils.clamp,mix=T.MathUtils.lerp;
const initial={mode:"walk",paused:false,x:sites[0].x,y:sites[0].y,z:0,v:0,vz:0,heading:0,
  phase:0,distance:0,desiredHeight:4,air:0,run:0,bank:0,contact:false,collisions:0};
const state={...initial},keys=new Set(),faults={},expiry={},events=[],route=[];
const canvas=renderer.domElement;
let elapsed=0,nextSample=0,orbit=0,tilt=0,zoom=1,drag=null,last=performance.now(),uiTime=0;
let cameraReady=false;
function logEvent(type,details){events.push({time_s:elapsed,type,...details})}
/*MAP*/
for(const [key,label] of Object.entries(targets))ui("target").add(new Option(label,key));
for(const [i,site] of sites.entries())ui("site").add(new Option(site.name,i));
ui("site").onchange=()=>{
  const site=sites[Number(ui("site").value)];
  Object.assign(state,{x:site.x,y:site.y,z:0,v:0,vz:0,air:0,run:0,bank:0,phase:0,heading:0,contact:false});
  clearTrip();setMode("walk");cameraReady=false;logEvent("relocate",{location:site.name});
  ui("drawer").close();instruments();
};
ui("wind").oninput=()=>{
  ui("windValue").value=ui("wind").value+" mm/s";
  logEvent("crosswind",{mm_s:+ui("wind").value});
};
ui("height").oninput=()=>{
  state.desiredHeight=+ui("height").value;
  ui("heightValue").value=state.desiredHeight.toFixed(1)+" mm";
};
ui("log").onclick=()=>{
  const data={model:"City kinematic demo",units:"mm",time_s:elapsed,events,route,
    lighting:ui("light").value,weather:ui("weather").value,collisions:state.collisions};
  download(new Blob([JSON.stringify(data)],{type:"application/json"}),"neurofly-route.json");
};
function setMode(m){
  state.mode=m;
  logEvent("mode",{mode:m});
  document.body.classList.toggle("airborne",m==="fly");
  ui("climbGuide").hidden=m!=="fly";
  for(const b of document.querySelectorAll("[data-mode]"))b.setAttribute("aria-pressed",b.dataset.mode===m);
}
ui("modes").onclick=e=>{
  const button=e.target.closest("[data-mode]");
  if(button)setMode(button.dataset.mode);
};
function showFaults(){
  const active=Object.entries(faults);
  ui("faultCount").hidden=!active.length;
  ui("faultCount").textContent=active.length;
  ui("faultList").classList.toggle("active",active.length>0);
  ui("faultList").textContent=active.map(([k,v])=>{
    const remaining=Number.isFinite(expiry[k])?" · "+Math.max(0,expiry[k]-elapsed).toFixed(1)+" s":"";
    return targets[k]+" "+Math.round(v*100)+"%"+remaining;
  }).join(" / ")||"No active faults";
}
// Share a tinted variant across all segments of the affected limb. Reuse the
// original materials when a timed fault expires or is cleared.
const normalSurfaces=parts.map(mesh=>mesh.material);
function updateFaultTints(){
  parts.forEach((mesh,index)=>{
    const name=ASSETS.anatomy[index].name;
    const impairment=faults[name.endsWith("Wing")?name:name.slice(0,2)];
    const normal=normalSurfaces[index];
    if(!impairment){mesh.material=normal;return}
    if(!faultSurfaces.has(index)){
      const affected=normal.clone();
      affected.emissive.setHex(0xff3a0b);
      faultSurfaces.set(index,affected);
    }
    mesh.material=faultSurfaces.get(index);
    mesh.material.emissiveIntensity=impairment*1.25;
  });
}
ui("apply").onclick=()=>{
  const k=ui("target").value,seconds=+ui("duration").value;
  faults[k]=+ui("severity").value/100;
  expiry[k]=seconds?elapsed+seconds:Infinity;
  if(!faults[k])delete faults[k];
  logEvent("fault",{target:k,impairment:faults[k]||0,duration_s:seconds});
  ui("comparisonResult").textContent="";showFaults();updateFaultTints();
};
ui("clear").onclick=()=>{
  for(const k of Object.keys(faults))delete faults[k];
  logEvent("clear",{});showFaults();updateFaultTints();ui("comparisonResult").textContent="";
};
for(const id of ["pace","severity"])ui(id).oninput=()=>{
  ui(id+"Value").value=Math.round(+ui(id).value)+"%";fillSlider(ui(id));
};
function setPaused(value){
  state.paused=value;
  document.body.classList.toggle("paused",value);
  ui("pause").replaceChildren(icon(value?"play":"pause"));
  const title=value?"Resume":"Pause";
  ui("pause").setAttribute("aria-label",title);
  ui("pause").title=title+" (Space)";
  ui("simState").textContent=value?"Paused":"Live";
}
function pause(){setPaused(!state.paused)}
ui("pause").onclick=pause;
function recenter(){
  orbit=0;tilt=0;zoom=1;ui("zoom").value=100;
  ui("zoomValue").value="100%";fillSlider(ui("zoom"));
}
ui("recenter").onclick=recenter;
ui("reset").onclick=()=>{
  Object.assign(state,initial);clearTrip();keys.clear();setMode("walk");setPaused(false);
  ui("clear").click();
  for(const id of ["pace","wind","height"]){
    ui(id).value=ui(id).defaultValue;ui(id).oninput();fillSlider(ui(id));
  }
  recenter();cameraReady=false;elapsed=0;nextSample=0;events.length=0;route.length=0;
  ui("site").value=0;ui("notice").textContent="";instruments();
};
addEventListener("keydown",e=>{
  if(e.target.matches("input,select")||e.ctrlKey||e.metaKey||e.altKey||ui("drawer").open)return;
  const k=e.key.toLowerCase();
  if(!["a","d","w","s","q","e"," ","1","2","3"].includes(k))return;
  if(k===" "&&e.target.matches("button:focus-visible"))return;
  e.preventDefault();keys.add(k);
  if(!e.repeat){
    if(k===" ")pause();
    if("123".includes(k))setMode(["walk","run","fly"][+k-1]);
  }
});
addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));
addEventListener("blur",()=>keys.clear());
document.addEventListener("visibilitychange",()=>{last=performance.now();keys.clear()});
for(const b of document.querySelectorAll("[data-key]")){
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.key)};
  b.onlostpointercapture=()=>keys.delete(b.dataset.key);
}
canvas.onpointerdown=e=>{
  drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
  if(!drag)return;
  orbit-=(e.clientX-drag.x)*.008;
  tilt=clamp(tilt+(e.clientY-drag.y)*.005,-.2,1.12);
  drag={x:e.clientX,y:e.clientY};
};
canvas.onlostpointercapture=()=>drag=null;
ui("cam").onchange=recenter;
ui("zoom").oninput=()=>{
  zoom=ui("zoom").value/100;ui("zoomValue").value=ui("zoom").value+"%";fillSlider(ui("zoom"));
};
canvas.onwheel=e=>{
  e.preventDefault();ui("zoom").value=100*clamp(zoom*Math.exp(e.deltaY*.001),.65,3);ui("zoom").oninput();
};
function inside(o,x,y){return Math.abs(o[0]-x)<o[2]+.6&&Math.abs(o[1]-y)<o[3]+.6}
function surfaceAt(x,y,z){
  let floor=Math.abs(x)<100&&14<Math.abs(y)&&Math.abs(y)<20?.36:0;
  for(const o of obstacles)if(inside(o,x,y)&&z>=o[4]-.04)floor=Math.max(floor,o[4]);
  return floor;
}
function move(dt){
  elapsed+=dt;
  for(const key of Object.keys(faults)){
    if(expiry[key]<=elapsed){delete faults[key];logEvent("expired",{target:key});showFaults();updateFaultTints()}
  }
  let throttle=+ui("pace").value;
  if(keys.has("w")||keys.has("s")){
    throttle=clamp(throttle+(+keys.has("w")-+keys.has("s"))*60*dt,0,100);
    ui("pace").value=throttle;ui("pace").oninput();
  }
  let turn=+keys.has("a")-+keys.has("d");
  const climb=+keys.has("e")-+keys.has("q");
  if(turn&&piloting){setPilot(false);showNotice("Manual steering")}
  if(piloting){
    const dx=waypoint.x-state.x,dy=waypoint.y-state.y;
    const angle=Math.atan2(dy,dx)-state.heading;
    turn=clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*2,-1,1);
    throttle*=Math.max(0,Math.cos(angle))*clamp(Math.hypot(dx,dy)/4,.15,1);
  }
  const wasTouching=state.contact;
  const travelled=integrate(state,faults,dt,throttle,+ui("wind").value,turn,climb,elapsed);
  if(state.contact&&!wasTouching){
    logEvent("contact",{x:state.x,y:state.y});
    if(!piloting)showNotice("Obstacle ahead · Steer or fly over");
  }
  if(piloting){
    if(state.contact)stopPilot("blocked");
    else if(Math.hypot(waypoint.x-state.x,waypoint.y-state.y)<1.15){
      if(waypoint.name&&state.z>.12){
        if(state.mode==="fly")setMode("walk");
        state.v=0;
      }else stopPilot("arrived");
    }
  }
  if(elapsed>=nextSample){
    route.push({time_s:elapsed,x:state.x,y:state.y,z:state.z,heading:state.heading,mode:state.mode,speed:travelled/dt});
    nextSample=elapsed+.1;
  }
}
function integrate(subject,damage,dt,throttle,wind,turn,climb,time){
  const flying=subject.mode==="fly",ability=k=>1-(damage[k]||0);
  const left=(ability("LF")+ability("LM")+ability("LH"))/3;
  const right=(ability("RF")+ability("RM")+ability("RH"))/3;
  const wl=ability("LWing"),wr=ability("RWing"),lift=(wl+wr)/2;
  const target=flying?18*lift:ASSETS[subject.mode].speed*(left+right)/2*ability("grip");
  subject.v=mix(subject.v,target*throttle/100,1-Math.exp(-4*dt));
  const steering=turn*2.4*ability("steer");
  subject.heading+=(steering+(flying?(wr-wl)*1.4:(right-left)*.9)*throttle/100)*dt;
  subject.bank=mix(subject.bank,flying?-.22*steering:0,1-Math.exp(-7*dt));
  subject.desiredHeight=clamp(subject.desiredHeight+climb*dt*8,.2,75);
  const floor=surfaceAt(subject.x,subject.y,subject.z);
  const altitude=flying?Math.max(floor,subject.desiredHeight*lift**2):floor;
  subject.vz+=((altitude-subject.z)*10-5*subject.vz)*dt;
  subject.z=Math.max(floor,subject.z+dt*subject.vz);
  if(subject.z===floor&&subject.vz<0)subject.vz=0;
  subject.air=mix(subject.air,flying||subject.z-floor>.24?1:0,1-Math.exp(-7*dt));
  subject.run=mix(subject.run,subject.mode==="run"?1:0,1-Math.exp(-9*dt));
  const dx=subject.v*Math.cos(subject.heading)*dt;
  const dy=(subject.v*Math.sin(subject.heading)+wind*subject.air)*dt;
  const x=clamp(subject.x+dx,-world.halfX,world.halfX),y=clamp(subject.y+dy,-world.halfY,world.halfY);
  const blocks=o=>subject.z<o[4]-.04&&inside(o,x,y);
  const contact=obstacles.some(blocks)||streetLife.vehicleBounds(time).some(blocks)||
    (Math.abs(x)===world.halfX&&x*dx>0)||(Math.abs(y)===world.halfY&&y*dy>0);
  if(contact&&!subject.contact)subject.collisions++;
  subject.contact=contact;
  let travelled=0;
  if(contact)subject.v=0;
  else{
    travelled=Math.hypot(x-subject.x,y-subject.y);
    subject.distance+=travelled;subject.x=x;subject.y=y;
  }
  if(flying||subject.air>.25)subject.phase+=dt*11*(.5+.5*throttle/100);
  else subject.phase+=travelled*ASSETS[subject.mode].hz/ASSETS[subject.mode].speed;
  return travelled;
}
function compareCourse(){
  const duration=10,hz=60,throttle=+ui("pace").value,wind=+ui("wind").value;
  function simulate(injuries){
    const subject={...state,distance:0,collisions:0,contact:false};
    for(let tick=0;tick<duration*hz;tick++){
      for(const key of Object.keys(injuries))if(expiry[key]<=elapsed+tick/hz)delete injuries[key];
      integrate(subject,injuries,1/hz,throttle,wind,0,0,elapsed+(tick+1)/hz);
    }
    return {distance_mm:subject.distance,height_mm:subject.z,collisions:subject.collisions,
      forward_mm:(subject.x-state.x)*Math.cos(state.heading)+(subject.y-state.y)*Math.sin(state.heading)};
  }
  const healthy=simulate({}),injured=simulate({...faults});
  ui("comparisonResult").textContent="10 s forward travel · Healthy "+healthy.forward_mm.toFixed(1)+" mm · Current faults "+injured.forward_mm.toFixed(1)+" mm";
  logEvent("paired_trial",{start:{...state},faults:{...faults},remaining_s:Object.fromEntries(Object.keys(faults).map(k=>[k,Number.isFinite(expiry[k])?expiry[k]-elapsed:null])),duration_s:duration,throttle,wind,healthy,injured});
}
ui("compare").onclick=compareCourse;

const axisX=new T.Vector3(1,0,0),axisZ=new T.Vector3(0,0,1),hinge=new T.Vector3();
const rot=new T.Quaternion(),spread=new T.Quaternion(),nextRotation=new T.Quaternion(),nextPosition=new T.Vector3();
const gaitBlend=new T.Object3D();
const foldedLegs=new Map();
for(const [index,part] of ASSETS.anatomy.entries()){
  if(!part.name.endsWith("Coxa"))continue;
  const limb=part.name.slice(0,2);
  // Rotate the complete leg around its coxa, preserving all segment lengths.
  const pivot=new T.Vector3().fromArray(ASSETS.walk.frames[0][index]);
  const angle={F:-.46,M:.1,H:.48}[limb[1]];
  foldedLegs.set(limb,{pivot,angle,side:limb[0]==="L"?1:-1});
}
function samplePose(object,clip,index,phase){
  const frame=phase*clip.frames.length,first=Math.floor(frame);
  const a=clip.frames[first][index],b=clip.frames[(first+1)%clip.frames.length][index];
  object.position.fromArray(a).lerp(nextPosition.fromArray(b),frame-first);
  object.quaternion.fromArray(a,3).slerp(nextRotation.fromArray(b,3),frame-first);
}
function pose(){
  const phase=state.phase%1;
  parts.forEach((part,index)=>{
    const name=ASSETS.anatomy[index].name,limb=name.slice(0,2);
    samplePose(part,ASSETS.walk,index,phase);
    if(state.run>.001){
      samplePose(gaitBlend,ASSETS.run,index,phase);
      part.position.lerp(gaitBlend.position,state.run);
      part.quaternion.slerp(gaitBlend.quaternion,state.run);
    }
    const stiffness=Math.max(faults[limb]||0,state.air*.96);
    if(stiffness>.001&&targets[limb]){
      const neutral=ASSETS.walk.frames[0][index];
      part.position.lerp(nextPosition.fromArray(neutral),stiffness);
      part.quaternion.slerp(nextRotation.fromArray(neutral,3),stiffness);
      if(state.air>.001){
        const {pivot,angle,side}=foldedLegs.get(limb);
        spread.setFromAxisAngle(axisZ,-side*angle*state.air);
        rot.setFromAxisAngle(axisX,side*.32*state.air).multiply(spread);
        part.position.sub(pivot).applyQuaternion(rot).add(pivot);
        part.quaternion.premultiply(rot);
      }
    }
    if(name.endsWith("Wing")&&state.air>.001){
      const side=name[0]==="L"?1:-1,ability=1-(faults[name]||0);
      const beat=Math.sin(2*Math.PI*phase);
      hinge.set(-.12,side*.22,1.22);
      spread.setFromAxisAngle(axisZ,-side*state.air*(1.23+.13*beat));
      rot.setFromAxisAngle(axisX,side*state.air*(.16+.78*beat)*ability).multiply(spread);
      part.position.sub(hinge).applyQuaternion(rot).add(hinge);part.quaternion.premultiply(rot);
    }
  });
  fly.position.set(state.x,state.y,state.z+state.air*.045*Math.sin(elapsed*9));
  fly.rotation.set(state.bank,-.09*state.air-.018*clamp(state.vz,-5,5),state.heading,"ZYX");
}

const focus=new T.Vector3(),destination=new T.Vector3(),offset=new T.Vector3();
function view(dt){
  const mode=ui("cam").value;
  const autoOrbit=mode==="orbit"?elapsed*.6:0;
  const angle=mode==="chase"?Math.PI*1.06:mode==="side"?-Math.PI*.5:-1.03;
  const theta=state.heading+orbit+angle+autoOrbit;
  const elevation=clamp((mode==="top"?1.53:mode==="chase"?.38:.235)+tilt,.025,1.55);
  const aspect=Math.max(1,.98/camera.aspect);
  const range=(mode==="top"?11:mode==="chase"?6.5:5.65)*zoom*aspect*(1+.15*state.air);
  const radius=range*Math.cos(elevation);
  destination.set(Math.cos(theta)*radius,Math.sin(theta)*radius,range*Math.sin(elevation));
  offset.lerp(destination,cameraReady?1-Math.exp(-9*dt):1);
  cameraReady=true;
  focus.set(state.x-.26*Math.cos(state.heading),state.y-.26*Math.sin(state.heading),state.z+.86);
  camera.position.copy(focus).add(offset);
  camera.position.z=Math.max(.25,camera.position.z);
  camera.lookAt(focus);
  const raise=innerWidth>=950&&innerHeight<=760?.045:.074;
  camera.setViewOffset(innerWidth,innerHeight,0,document.body.classList.contains("clean")?0:innerHeight*raise,innerWidth,innerHeight);
  sun.position.copy(focus).add(nextPosition.set(12,-16,22));sun.target.position.copy(focus);
}
function instruments(){
  const nearest=sites.reduce((best,s)=>Math.hypot(s.x-state.x,s.y-state.y)<Math.hypot(best.x-state.x,best.y-state.y)?s:best);
  ui("district").textContent=nearest.name;
  ui("speed").textContent=state.v.toFixed(1);
  ui("alt").textContent=state.z.toFixed(1);
  ui("dist").textContent=state.distance.toFixed(0);
  ui("clock").textContent=[Math.floor(elapsed/60),Math.floor(elapsed%60)].map(n=>String(n).padStart(2,"0")).join(":");
  if(piloting)ui("routeStatus").textContent=(waypoint.name||"Waypoint")+" · "+Math.hypot(waypoint.x-state.x,waypoint.y-state.y).toFixed(1)+" mm · Stop";
  ui("height").value=state.desiredHeight;
  ui("heightValue").value=state.desiredHeight.toFixed(1)+" mm";fillSlider(ui("height"));
  if(Object.keys(faults).length)showFaults();
  drawMap(false);
  if(ui("drawer").open&&!ui("world").hidden)drawMap(true);
}
initInterface();
function frame(now){
  const dt=clamp((now-last)/1000,0,.2);last=now;
  if(!state.paused&&dt>0){
    const duration=dt*Number(ui("rate").value),steps=Math.ceil(duration*90);
    for(let n=0;n<steps;n++)move(duration/steps);
  }
  pose();view(dt);renderFrame();
  if(now-uiTime>90){instruments();uiTime=now}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
