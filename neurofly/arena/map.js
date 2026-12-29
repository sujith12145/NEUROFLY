const cityPlanner=createCityPlanner(),cityPilot=createCityPilot(cityPlanner,createArenaBrain(ASSETS.brain));
let waypoint=null,piloting=false,preview=null;
const barrier=createCityBarrier();
ui("roadblock").onclick=barrier.toggle;
function previewTrip(){
  const origin={...state,mode:ui("tripMode").value||state.mode};
  preview=waypoint?cityPlanner.plan(origin,waypoint):null;
  ui("pilot").disabled=!preview;
}
function setPilot(active){
  piloting=active;
  ui("routeStatus").textContent=(waypoint?.name||"Waypoint")+" · Stop";
  ui("pilot").textContent=active?"Stop pilot":"Go to waypoint";
  ui("pilot").disabled=!waypoint;
  ui("cancelTrip").disabled=!waypoint;
  ui("routeStatus").hidden=!active;
  barrier.sync();
  ui("tripMode").disabled=active;
  if(!active)previewTrip();
}
function clearTrip(){
  waypoint=null;
  ui("food").value="";
  setPilot(false);
  ui("mapHint").textContent="";
}
function stopPilot(outcome){
  const adjusted=cityPilot.trip?.adjusted;
  const goal=cityPilot.trip?.goal;
  setPilot(false);
  logEvent("waypoint_"+outcome,{waypoint,goal,adjusted});
  state.v=state.vx=state.vy=0;
  ui("pace").value=0;
  ui("pace").oninput();
  if(outcome==="cancelled"){showNotice("Pilot stopped");return}
  showNotice(outcome==="arrived"?(adjusted?"Reached nearby open ground":(waypoint.name||"Waypoint")+" reached"):
    cityPilot.issue||"No progress · Check faults, change mode or select another point");
  if(outcome==="arrived")clearTrip();
}
ui("routeStatus").onclick=()=>ui("pilot").click();
ui("tripMode").onchange=()=>{previewTrip();drawMap(true)};
for(const [index,stop] of foodStops.entries())ui("food").add(new Option(stop.name+" · "+sites[index].name,index));
ui("food").onchange=()=>{
  if(piloting)stopPilot("cancelled");
  waypoint=ui("food").value===""?null:foodStops[Number(ui("food").value)];
  setPilot(false);
  drawMap(true);
};
ui("pilot").onclick=()=>{
  if(piloting){stopPilot("cancelled");return}
  if(!waypoint)return;
  const mode=ui("tripMode").value||state.mode;
  if(!cityPilot.start({...state,mode},waypoint,elapsed)){
    previewTrip();drawMap(true);return;
  }
  if(mode!==state.mode)setMode(mode);
  if(+ui("pace").value===0){ui("pace").value=70;ui("pace").oninput()}
  if(state.paused)pause();
  setPilot(true);
  logEvent("waypoint_start",{waypoint});
  if(cityPilot.trip.adjusted)showNotice("Target obstructed · Heading to nearby open ground");
  if(ui("drawer").open)ui("drawer").close();
};
ui("cancelTrip").onclick=()=>{
  if(piloting)stopPilot("cancelled");
  clearTrip();drawMap(true);
};
ui("atlas").onclick=e=>{
  if(piloting)stopPilot("cancelled");
  const bounds=ui("atlas").getBoundingClientRect();
  waypoint={x:(2*(e.clientX-bounds.left)/bounds.width-1)*world.halfX,
            y:(1-2*(e.clientY-bounds.top)/bounds.height)*world.halfY};
  const snapRadius=Math.min(12,9*world.halfX*2/bounds.width);
  const index=foodStops.findIndex(stop=>Math.hypot(stop.x-waypoint.x,stop.y-waypoint.y)<snapRadius);
  if(index>=0)waypoint=foodStops[index];
  const landmark=landmarks.find(s=>Math.hypot(s.x-waypoint.x,s.y-waypoint.y)<snapRadius);
  if(index<0&&landmark)waypoint=landmarkArrival(landmark);
  ui("food").value=index>=0?String(index):"";
  setPilot(false);
  drawMap(true);
};
function drawMap(full){
  const surface=ui(full?"atlas":"map");
  const ctx=surface.getContext("2d"), w=surface.width,h=surface.height;
  const scale=full?w/(world.halfX*2):3.9;
  const cx=full?0:state.x,cy=full?0:state.y;
  ctx.fillStyle="#112329";ctx.fillRect(0,0,w,h);
  ctx.save();ctx.translate(w/2,h/2);ctx.scale(scale,-scale);ctx.translate(-cx,-cy);
  ctx.fillStyle="#1b3f37";ctx.fillRect(-410,14,375,260);
  ctx.fillStyle="#133747";ctx.fillRect(-410,-277,375,260);
  for(const f of cityFloors){
    if(f.water||f.height===.28){
      ctx.fillStyle=f.water?"#275d77":"#8b7759";
      ctx.fillRect(f.x-f.hx,f.y-f.hy,f.hx*2,f.hy*2);
    }
  }
  ctx.fillStyle="#365057";
  for(let y=-252;y<=252;y+=84)ctx.fillRect(-420,y-7,840,14);
  for(let x=-384;x<=384;x+=96)ctx.fillRect(x-5,-280,10,560);
  ctx.fillStyle="#658087";
  for(const [x,y,a,b] of obstacles)ctx.fillRect(x-a,y-b,a*2,b*2);
  barrier.draw(ctx);
  if(!full){
    ctx.fillStyle="#f4c381";
    for(const [x,y,a,b] of streetLife.vehicleBounds(elapsed))ctx.fillRect(x-a,y-b,a*2,b*2);
  }
  ctx.lineWidth=full?3:1;ctx.strokeStyle="#5ce4c1";ctx.beginPath();
  for(let i=Math.max(0,route.length-(full?4000:420));i<route.length;i++){
    const pt=route[i];
    if(i&&Math.hypot(pt.x-route[i-1].x,pt.y-route[i-1].y)<9)ctx.lineTo(pt.x,pt.y);
    else ctx.moveTo(pt.x,pt.y);
  }
  ctx.stroke();
  for(const stop of foodStops){
    ctx.fillStyle="#ffc06d";ctx.strokeStyle="#412813";ctx.lineWidth=2/scale;
    ctx.beginPath();ctx.arc(stop.x,stop.y,11/scale,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
  const plan=piloting?cityPilot.trip:preview;
  const index=piloting?cityPilot.index:0;
  let length=0;
  if(waypoint&&plan){
    ctx.beginPath();ctx.moveTo(state.x,state.y);
    let a=state;
    for(let i=index;i<plan.points.length;i++){
      const p=plan.points[i];
      ctx.lineTo(p.x,p.y);length+=Math.hypot(p.x-a.x,p.y-a.y);a=p;
    }
    ctx.lineJoin="round";ctx.lineCap="round";ctx.strokeStyle="#101917cd";ctx.lineWidth=6/scale;ctx.stroke();
    ctx.strokeStyle="#ffca72";ctx.lineWidth=(full?4:3)/scale;ctx.stroke();
    for(let i=index;i<plan.points.length;i++){
      const p=plan.points[i];
      ctx.fillStyle=i===index?"#fff6cd":"#ffbc66";
      ctx.beginPath();ctx.arc(p.x,p.y,(i===plan.points.length-1?8:4)/scale,0,Math.PI*2);ctx.fill();
    }
  }
  if(waypoint&&(!plan||plan.adjusted)){
    ctx.strokeStyle="#ff9f84";ctx.lineWidth=2/scale;const d=5/scale;
    ctx.beginPath();ctx.moveTo(waypoint.x-d,waypoint.y-d);ctx.lineTo(waypoint.x+d,waypoint.y+d);
    ctx.moveTo(waypoint.x+d,waypoint.y-d);ctx.lineTo(waypoint.x-d,waypoint.y+d);ctx.stroke();
  }
  ctx.translate(state.x,state.y);ctx.rotate(state.heading);
  const r=(full?16:27)/scale;
  ctx.fillStyle="#69f1cb";ctx.strokeStyle="#092828";ctx.lineWidth=3/scale;
  ctx.beginPath();ctx.moveTo(r,0);ctx.lineTo(-r*.72,r*.68);ctx.lineTo(-r*.38,0);ctx.lineTo(-r*.72,-r*.68);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.restore();
  if(full){
    ctx.textAlign="center";ctx.font="bold 17px Segoe UI";
    for(const [i,site] of landmarks.entries()){
      const x=w/2+site.x*scale,y=h/2-site.y*scale;
      ctx.fillStyle=waypoint?.landmark===site.type?"#ffca72":"#8ae8db";
      ctx.beginPath();ctx.arc(x,y,14,0,2*Math.PI);ctx.fill();
      ctx.fillStyle="#0a252b";ctx.fillText(i+1,x,y+6);
    }
    ctx.font="bold 24px Segoe UI";ctx.textAlign="center";ctx.lineWidth=6;ctx.lineJoin="round";
    ctx.fillStyle="white";ctx.strokeStyle="#0b1b20";
    for(const site of sites){
      const x=w/2+site.x*scale,y=h/2-site.y*scale-28;
      ctx.strokeText(site.name,x,y);ctx.fillText(site.name,x,y);
    }
    const bends=plan?.points.length-index-1;
    const via=plan?.mode==="fly"?"Cruise at "+Math.max(state.desiredHeight,plan.height).toFixed(1)+" mm":
      bends>0?"Detour · "+bends+(bends===1?" turn":" turns"):"Direct path";
    ui("mapHint").textContent=!waypoint?"":!plan?"No clear path here. Try a nearby point or switch to Fly.":
      (waypoint.landmark?waypoint.name+" · ":"")+(plan.adjusted?"Blocked point × · Stopping on nearby open ground. ":"")+via+" · "+length.toFixed(1)+" mm";
  }
}
