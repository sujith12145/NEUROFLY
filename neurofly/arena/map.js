let waypoint=null,piloting=false;
function setPilot(active){
  piloting=active;
  ui("routeStatus").textContent=(waypoint?.name||"Waypoint")+" · Stop";
  ui("pilot").textContent=active?"Stop pilot":"Go to waypoint";
  ui("pilot").disabled=!waypoint;
  ui("cancelTrip").disabled=!waypoint;
  ui("routeStatus").hidden=!active;
}
function clearTrip(){
  waypoint=null;
  ui("food").value="";
  setPilot(false);
  ui("mapHint").textContent="";
}
function stopPilot(outcome){
  setPilot(false);
  logEvent("waypoint_"+outcome,{waypoint});
  state.v=0;
  ui("pace").value=0;
  ui("pace").oninput();
  if(outcome==="cancelled"){showNotice("Pilot stopped");return}
  showNotice(outcome==="arrived"?(waypoint.name||"Waypoint")+" reached":"Route blocked · Steer or change altitude");
  if(outcome==="arrived")clearTrip();
}
ui("routeStatus").onclick=()=>ui("pilot").click();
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
  if(+ui("pace").value===0){ui("pace").value=70;ui("pace").oninput()}
  if(state.paused)pause();
  setPilot(true);
  logEvent("waypoint_start",{waypoint});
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
  const index=foodStops.findIndex(stop=>Math.hypot(stop.x-waypoint.x,stop.y-waypoint.y)<18);
  if(index>=0)waypoint=foodStops[index];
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
  ctx.fillStyle="#365057";
  for(let y=-252;y<=252;y+=84)ctx.fillRect(-420,y-7,840,14);
  for(let x=-384;x<=384;x+=96)ctx.fillRect(x-5,-280,10,560);
  ctx.fillStyle="#658087";
  for(const [x,y,a,b] of obstacles)ctx.fillRect(x-a,y-b,a*2,b*2);
  if(!full){
    ctx.fillStyle="#f4c381";
    for(const [x,y,a,b] of streetLife.vehicleBounds(elapsed))ctx.fillRect(x-a,y-b,a*2,b*2);
  }
  ctx.lineWidth=full?2:1;ctx.strokeStyle="#5ce4c1";ctx.beginPath();
  for(let i=Math.max(0,route.length-(full?4000:420));i<route.length;i++){
    const pt=route[i];
    if(i&&Math.hypot(pt.x-route[i-1].x,pt.y-route[i-1].y)<9)ctx.lineTo(pt.x,pt.y);
    else ctx.moveTo(pt.x,pt.y);
  }
  ctx.stroke();
  for(const stop of foodStops){
    ctx.fillStyle="#ffc06d";ctx.strokeStyle="#412813";ctx.lineWidth=2/scale;
    ctx.beginPath();ctx.arc(stop.x,stop.y,(full?8:11)/scale,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
  if(waypoint){
    ctx.strokeStyle="#ffbc66";ctx.lineWidth=2/scale;ctx.setLineDash([7/scale,5/scale]);
    ctx.beginPath();ctx.moveTo(state.x,state.y);ctx.lineTo(waypoint.x,waypoint.y);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle="#ffbc66";ctx.beginPath();ctx.arc(waypoint.x,waypoint.y,8/scale,0,Math.PI*2);ctx.fill();
  }
  ctx.translate(state.x,state.y);ctx.rotate(state.heading);
  const r=(full?16:27)/scale;
  ctx.fillStyle="#69f1cb";ctx.strokeStyle="#092828";ctx.lineWidth=3/scale;
  ctx.beginPath();ctx.moveTo(r,0);ctx.lineTo(-r*.72,r*.68);ctx.lineTo(-r*.38,0);ctx.lineTo(-r*.72,-r*.68);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.restore();
  if(full){
    ctx.font="bold 20px Segoe UI";ctx.textAlign="center";ctx.lineWidth=5;ctx.lineJoin="round";
    ctx.fillStyle="white";ctx.strokeStyle="#0b1b20";
    for(const site of sites){
      const x=w/2+site.x*scale,y=h/2-site.y*scale-20;
      ctx.strokeText(site.name,x,y);ctx.fillText(site.name,x,y);
    }
    ui("mapHint").textContent=waypoint?"Waypoint · "+Math.hypot(waypoint.x-state.x,waypoint.y-state.y).toFixed(1)+" mm away":"";
  }
}
