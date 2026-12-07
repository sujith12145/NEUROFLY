const targets={LF:"Left front leg",LM:"Left middle leg",LH:"Left hind leg",RF:"Right front leg",RM:"Right middle leg",RH:"Right hind leg",LWing:"Left wing",RWing:"Right wing",grip:"Ground adhesion",steer:"Steering response"};

for(const [key,label] of Object.entries(targets))ui("target").add(new Option(label,key));

const faults={},keys=new Set(),quatA=new T.Quaternion(),quatB=new T.Quaternion(),posB=new T.Vector3();

const state={mode:"walk",paused:false,x:-8,y:-3,z:0,v:0,vz:0,heading:0,phase:0,distance:0,desiredHeight:4,air:0};

const expiry={},events=[],route=[];

let elapsed=0,nextSample=0;

function logEvent(type,details){events.push({time_s:elapsed,type,...details})}

for(const [i,site] of sites.entries())ui("site").add(new Option(site.name,i));

ui("site").onchange=()=>{

 const site=sites[Number(ui("site").value)];

 Object.assign(state,{x:site.x,y:site.y,z:0,v:0,vz:0,air:0,phase:0,heading:0});

 setMode("walk");cameraReady=false;logEvent("relocate",{location:site.name});

};

ui("wind").oninput=()=>{ui("windValue").value=ui("wind").value+" mm/s";logEvent("crosswind",{mm_s:Number(ui("wind").value)})};

ui("log").onclick=()=>{

 const data={model:"City kinematic demo",units:"mm",time_s:elapsed,events,route};

 const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));

 const link=document.createElement("a");link.href=url;link.download="neurofly-route.json";link.click();

 setTimeout(()=>URL.revokeObjectURL(url),1000);

};

let orbit=.25,zoom=1,drag=null,last=performance.now(),uiTime=0;

const clamp=T.MathUtils.clamp, mix=T.MathUtils.lerp;

function setMode(m){

 logEvent("mode",{mode:m});state.mode=m;if(m==="fly")state.desiredHeight=Math.max(4,state.z);

 document.querySelectorAll("[data-mode]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.mode===m));

}

ui("modes").onclick=e=>{if(e.target.dataset.mode)setMode(e.target.dataset.mode)};

function showFaults(){ui("faultList").textContent=Object.entries(faults).map(([k,v])=>targets[k]+" "+Math.round(v*100)+"%").join(" Â· ")||"No active faults"}

ui("apply").onclick=()=>{const k=ui("target").value;faults[k]=+ui("severity").value/100;const seconds=Number(ui("duration").value);expiry[k]=seconds?elapsed+seconds:Infinity;if(!faults[k])delete faults[k];logEvent("fault",{target:k,impairment:faults[k]||0,duration_s:seconds});showFaults()};

ui("clear").onclick=()=>{Object.keys(faults).forEach(k=>delete faults[k]);logEvent("clear",{});showFaults()};

for(const id of ["pace","severity"])ui(id).oninput=()=>ui(id+"Value").value=ui(id).value+"%";

function pause(){state.paused=!state.paused;ui("pause").textContent=state.paused?"Resume":"Pause"}

ui("pause").onclick=pause;

ui("reset").onclick=()=>{Object.assign(state,{x:-8,y:-3,z:0,v:0,vz:0,heading:0,phase:0,distance:0,desiredHeight:4,air:0,paused:false});setMode("walk");ui("pause").textContent="Pause";ui("clear").click();ui("pace").value=70;ui("pace").oninput();zoom=1;orbit=.25;cameraReady=false;elapsed=0;nextSample=0;events.length=0;route.length=0;ui("site").value=0;ui("comparisonResult").textContent="";ui("wind").value=0;ui("windValue").value="0 mm/s"};

addEventListener("keydown",e=>{

 if(e.target.matches("input,select")||e.ctrlKey||e.metaKey||e.altKey)return;

 const k=e.key.toLowerCase();if(!["a","d","w","s","q","e"," ","1","2","3"].includes(k))return;e.preventDefault();keys.add(k);

 if(!e.repeat){if(k===" ")pause();if("123".includes(k))setMode(["walk","run","fly"][+k-1])}

});

addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));addEventListener("blur",()=>keys.clear());

for(const b of document.querySelectorAll("[data-key]")){b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.key)};b.onlostpointercapture=()=>keys.delete(b.dataset.key)}

const canvas=renderer.domElement;

canvas.onpointerdown=e=>{drag=e.clientX;canvas.setPointerCapture(e.pointerId)};

canvas.onpointermove=e=>{if(drag!==null){orbit-=(e.clientX-drag)*.008;drag=e.clientX}};

canvas.onlostpointercapture=()=>drag=null;

canvas.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(e.deltaY*.001),.65,3.5)};

function inside(o,x,y){return Math.abs(o[0]-x)<o[2]+.6 && Math.abs(o[1]-y)<o[3]+.6}

function floorAt(x,y){return Math.abs(x)<100 && 14<Math.abs(y)&&Math.abs(y)<20?.36:0}

function move(dt){

 elapsed+=dt;

 for(const key of Object.keys(faults)){

  if(expiry[key]<=elapsed){delete faults[key];logEvent("expired",{target:key});showFaults()}

 }

 let throttle=+ui("pace").value;if(keys.has("w")||keys.has("s")){throttle=clamp(throttle+((keys.has("w")?1:0)-(keys.has("s")?1:0))*60*dt,0,100);ui("pace").value=throttle;ui("pace").oninput()}

 const travelled=integrate(state,faults,dt,throttle,Number(ui("wind").value),

  +keys.has("a")-+keys.has("d"),+keys.has("e")-+keys.has("q"));

 if(elapsed>=nextSample){

  route.push({time_s:elapsed,x:state.x,y:state.y,z:state.z,heading:state.heading,mode:state.mode,speed:travelled/dt});

  nextSample=elapsed+.1;

 }

}

function integrate(state,faults,dt,throttle,wind,turn,climb){

 const f=state.mode==="fly",leg=k=>1-(faults[k]||0),left=(leg("LF")+leg("LM")+leg("LH"))/3,right=(leg("RF")+leg("RM")+leg("RH"))/3;

 const wl=leg("LWing"),wr=leg("RWing"),lift=(wl+wr)/2;

 const target=f?18*lift:ASSETS[state.mode].speed*(left+right)/2*leg("grip");

 state.v=mix(state.v,target*throttle/100,1-Math.exp(-4*dt));

 const steering=turn*2.4*leg("steer");

 state.heading+=(steering+(f?(wr-wl)*1.4:(right-left)*.9)*throttle/100)*dt;

 state.desiredHeight=clamp(state.desiredHeight+climb*dt*8,.2,75);

 let floor=floorAt(state.x,state.y);

 for(const o of obstacles)if(inside(o,state.x,state.y)&&state.z>=o[4]-.04)floor=Math.max(floor,o[4]);

 const altitude=f?Math.max(floor,state.desiredHeight*lift**2):floor;

 state.vz+=((altitude-state.z)*10-5*state.vz)*dt;state.z=Math.max(floor,state.z+dt*state.vz);

 state.air=mix(state.air,f?1:0,1-Math.exp(-4*dt));

 const dx=state.v*Math.cos(state.heading)*dt,dy=(state.v*Math.sin(state.heading)+wind*state.air)*dt;

 const x=clamp(state.x+dx,-world.halfX,world.halfX),y=clamp(state.y+dy,-world.halfY,world.halfY);

 let travelled=0;

 if(!obstacles.some(o=>inside(o,x,y)&&state.z<o[4]-.04)){

  travelled=Math.hypot(x-state.x,y-state.y);state.distance+=travelled;state.x=x;state.y=y

 }else{state.v=0}

 // Advance the ground pose by actual stride distance, including during braking.

 if(f)state.phase+=dt*11*(.5+.5*throttle/100);

 else state.phase+=travelled*ASSETS[state.mode].hz/ASSETS[state.mode].speed;

 return travelled;

}

function compareCourse(){

 const duration=10, hz=60, throttle=Number(ui("pace").value), wind=Number(ui("wind").value);

 function simulate(injuries){

  const subject={...state,distance:0};

  for(let tick=0;tick<duration*hz;tick++){

   for(const key of Object.keys(injuries))if(expiry[key]<=elapsed+tick/hz)delete injuries[key];

   integrate(subject,injuries,1/hz,throttle,wind,0,0);

  }

  return {distance_mm:subject.distance,height_mm:subject.z,

   forward_mm:(subject.x-state.x)*Math.cos(state.heading)+(subject.y-state.y)*Math.sin(state.heading)};

 }

 const healthy=simulate({}), injured=simulate({...faults});

 ui("comparisonResult").textContent="10 s forward travel · Healthy "+healthy.forward_mm.toFixed(1)+" mm · Current faults "+injured.forward_mm.toFixed(1)+" mm";

 logEvent("paired_trial",{start:{...state},faults:{...faults},remaining_s:Object.fromEntries(Object.keys(faults).map(k=>[k,Number.isFinite(expiry[k])?expiry[k]-elapsed:null])),duration_s:duration,throttle,wind,healthy,injured});

}

ui("compare").onclick=compareCourse;

const axisX=new T.Vector3(1,0,0),axisZ=new T.Vector3(0,0,1),hinge=new T.Vector3(),rot=new T.Quaternion(),spread=new T.Quaternion();

function pose(){

 const clip=ASSETS[state.mode==="run"?"run":"walk"],u=(state.phase%1)*clip.frames.length,i=Math.floor(u),j=(i+1)%clip.frames.length;

 parts.forEach((part,index)=>{

  const a=clip.frames[i][index],b=clip.frames[j][index],neutral=clip.frames[0][index],name=ASSETS.anatomy[index].name;

  part.position.fromArray(a).lerp(posB.fromArray(b),u-i);part.quaternion.fromArray(a,3).slerp(quatB.fromArray(b,3),u-i);

  const limb=name.slice(0,2),failure=faults[limb]||0;

  if(failure||state.air>.01 && targets[limb]){

   const stiff=Math.max(failure,state.air*.85);part.position.lerp(posB.fromArray(neutral),stiff);part.quaternion.slerp(quatA.fromArray(neutral,3),stiff);

  }

  if(name.endsWith("Wing")&&state.air>.001){

   const side=name[0]==="L"?1:-1,ability=1-(faults[name]||0);

   hinge.set(-.12,side*.22,.95);

   spread.setFromAxisAngle(axisZ,-side*state.air*1.05);

   rot.setFromAxisAngle(axisX,side*state.air*(.2+.85*Math.sin(2*Math.PI*state.phase))*ability).multiply(spread);

   part.position.sub(hinge).applyQuaternion(rot).add(hinge);part.quaternion.premultiply(rot)

  }

 });

 fly.position.set(state.x,state.y,state.z);fly.rotation.z=state.heading;

}

let cameraReady=false;

const focus=new T.Vector3(),destination=new T.Vector3();

function view(dt){

 focus.set(state.x,state.y,state.z+.85);const mode=ui("cam").value;

 const theta=state.heading+orbit+(mode==="side"?Math.PI*.50:Math.PI*.84);

 const range=(mode==="top"?2:5.1)*zoom;

 destination.set(focus.x+Math.cos(theta)*range,focus.y+Math.sin(theta)*range,focus.z+(mode==="top"?9:2.15)*zoom);

 camera.position.lerp(destination,cameraReady?1-Math.exp(-8*dt):1);cameraReady=true;camera.lookAt(focus);

 sun.position.copy(focus).add(new T.Vector3(-20,-18,29));sun.target.position.copy(focus);

}

function instruments(){

 const nearest=sites.reduce((best,s)=>Math.hypot(s.x-state.x,s.y-state.y)<Math.hypot(best.x-state.x,best.y-state.y)?s:best);ui("district").textContent=nearest.name;

 ui("motion").textContent=state.mode==="fly"?"Flight":state.mode==="run"?"Run":"Walk";

 ui("speed").textContent=state.v.toFixed(1)+" mm/s";ui("alt").textContent=state.z.toFixed(1)+" mm";ui("dist").textContent=state.distance.toFixed(0)+" mm";

 const c=ui("map").getContext("2d");c.fillStyle="#243438";c.fillRect(0,0,160,160);c.save();c.translate(80,80);c.scale(1.9,-1.9);c.translate(-state.x,-state.y);

 c.fillStyle="#606965";for(let roadY=-252;roadY<=252;roadY+=84)c.fillRect(-420,roadY-6,840,12);for(let roadX=-384;roadX<=384;roadX+=96)c.fillRect(roadX-5,-280,10,560);c.fillStyle="#a89a78";for(let x=-96;x<100;x+=9)c.fillRect(x,0,3,.4);

 c.fillStyle="#828f86";for(const [x,y,w,h] of obstacles)c.fillRect(x-w,y-h,2*w,2*h);

 c.translate(state.x,state.y);c.rotate(state.heading);c.fillStyle="#abf7d0";c.beginPath();c.moveTo(4,0);c.lineTo(-2,2.1);c.lineTo(-2,-2.1);c.fill();c.restore()

}

function frame(now){const dt=clamp((now-last)/1000,0,.25);last=now;if(!state.paused && dt>0){const steps=Math.ceil(dt*90);for(let n=0;n<steps;n++)move(dt/steps)}pose();view(dt);renderer.render(scene,camera);if(now-uiTime>90){instruments();uiTime=now}requestAnimationFrame(frame)}

requestAnimationFrame(frame);

