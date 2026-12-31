// Isolated mission clock. The regular arena's pilot, pose, and damage stay
// intact while the dispatch fly borrows the city meshes and renderer.
function createDispatchDesk(){
  const group=new T.Group(),anchor=new T.Vector3(),eye=new T.Vector3();
  group.name="Night relay";scene.add(group);
  const plane=new T.PlaneGeometry(4.5,4.5);
  const decal=paintedTexture(512,512,(ctx,w,h)=>{
    ctx.translate(w/2,h/2);ctx.fillStyle="#172c44";ctx.beginPath();ctx.arc(0,0,250,0,Math.PI*2);ctx.fill();
    ctx.lineWidth=12;ctx.strokeStyle="#c5aeff";ctx.stroke();
    ctx.setLineDash([17,15]);ctx.lineWidth=6;ctx.beginPath();ctx.arc(0,0,210,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle="#b7fff9";ctx.fillRect(-95,-23,190,46);ctx.fillRect(-23,-95,46,190);
    ctx.font="bold 34px Arial";ctx.textAlign="center";ctx.fillText("BASE",0,158);
  });
  const pad=new T.Mesh(plane,new T.MeshBasicMaterial({map:decal,transparent:true,depthWrite:false}));
  group.add(pad);
  const dot=new T.SphereGeometry(.067,8,6);
  const glow=new T.MeshBasicMaterial({color:0x4dfada,toneMapped:false});
  const pulses=Array.from({length:5},()=>{
    const p=new T.Mesh(dot,glow);group.add(p);return p;
  });
  const trail=new T.BufferGeometry();
  const points=new T.BufferAttribute(new Float32Array(35*3),3);
  trail.setAttribute("position",points);
  const track=new T.Line(trail,new T.LineBasicMaterial({color:0x79ffe8,transparent:true,opacity:.5,depthWrite:false}));
  track.frustumCulled=false;group.add(track);
  const map=ui("drMap"),ctx=map.getContext("2d");
  const launch=ui("drLaunch"),cameraChoice=ui("drCam"),ribbon=ui("drRibbon");
  const settings=ui("drSetupPanel"),review=createDispatchReview(t=>startReplay(t,live.time,"Flight replay"));
  const prefs={site:"0",climate:"rain",trigger:"manual"};
  const label=(id,value)=>{const e=ui(id);if(e.textContent!==value)e.textContent=value};
  let run,live,replay=null,restoreBarrier;
  let active=false,playing=false,prev=0,saved,shot="",lastLabel="",lastUI=0;
  function sceneSetup(){
    const gusts=prefs.climate==="rain";
    pad.position.set(run.base.x,run.base.y,run.base.z+.045);
    updateFaultTints(run.damage);
    ui("light").value=gusts?"Blue hour":"Golden hour";
    ui("weather").value=gusts?"Rain":"Clear";
    ui("wind").value=0;weather();
    shot="";lastUI=0;
    label("drPlan",["West station","Market","Far west"][prefs.site]+" · "+(gusts?"Rain and gusts":"Calm sunset")+
      (prefs.trigger==="auto"?" · "+ui("drLoss").value+"% loss at 2.20 s":" · Manual fault"));
    indicators();
  }
  function reset(){
    review.reset();
    live=run=createDispatchRun({site:+prefs.site,gusts:prefs.climate==="rain",
      scheduledLoss:prefs.trigger==="auto"?+ui("drLoss").value/100:0});
    replay=null;playing=false;sceneSetup();
  }
  function toggle(){
    if(run.done)reset();
    if(run.phase==="ready")run.launch();
    playing=!playing;prev=performance.now();indicators();
  }
  launch.onclick=toggle;
  function startReplay(t,end,title){
    if(!live.done)return;
    replay={t,end,title};run=live.at(t);
    shot="";prev=performance.now();lastUI=0;playing=true;
    updateFaultTints(run.damage);indicators();
  }
  function finishReplay(){
    replay=null;playing=false;run=live;shot="";lastUI=0;
    updateFaultTints(live.damage);indicators();
  }
  ui("drReplay").onclick=()=>{
    if(replay){finishReplay();return}
    if(!live.done||!live.packet)return;
    const transfer=live.packet.time_s;
    startReplay(Math.max(0,transfer-live.required-1.3),Math.min(live.time,transfer+1),"Handoff replay");
  };
  ui("drReview").onclick=()=>review.open(live);
  ui("drReset").onclick=reset;
  function preview(){
    const p=ui("drSite").value;
    const desc=["Chase Unit 07 from behind.","Meet the approaching car near the market.","Start farther behind and fly the longest return route."];
    const loss=+ui("drSeverity").value;
    label("drRouteNote",desc[p]+" "+(loss===90?"90% loss exceeds the model’s lift reserve.":ui("drTrigger").value==="auto"?
      "The fly loses "+loss+"% left-wing authority at 2.20 s.":"Press Damage wing after takeoff to activate the fault."));
  }
  ui("drSettings").onclick=()=>{
    ui("drSite").value=prefs.site;ui("drClimate").value=prefs.climate;
    ui("drTrigger").value=prefs.trigger;ui("drSeverity").value=ui("drLoss").value;
    label("drApply",live.done?"Apply & reset":"Apply setup");
    label("drSetupDesc",live.done?"Applying a new setup replaces your recording. Save the JSON first if you want to keep it.":
      "Get a distress location to Unit 07 and return within 35 simulated seconds. Choose when to introduce wing damage.");
    preview();settings.showModal();
  };
  ui("drCancel").onclick=()=>settings.close();
  ui("drApply").onclick=()=>{
    prefs.site=ui("drSite").value;prefs.climate=ui("drClimate").value;prefs.trigger=ui("drTrigger").value;
    ui("drLoss").value=ui("drSeverity").value;settings.close();reset();
  };
  ui("drDemo").onclick=()=>{
    ui("drSite").value="0";ui("drClimate").value="rain";
    ui("drTrigger").value="auto";ui("drSeverity").value="50";preview();
  };
  ui("drTrigger").onchange=ui("drSeverity").onchange=preview;
  ui("drSite").onchange=ui("drClimate").onchange=()=>{
    if(settings.open){preview();return}
    if(run.phase==="ready"){prefs.site=ui("drSite").value;prefs.climate=ui("drClimate").value;reset()}
  };
  ui("drFault").onclick=()=>{
    if(!replay&&prefs.trigger==="manual"&&run.damageWing(+ui("drLoss").value/100)){
      updateFaultTints(run.damage);indicators();
    }
  };
  ui("drExport").onclick=()=>{
    const data=JSON.stringify(live.report(),null,2);
    download(new Blob([data],{type:"application/json"}),"NEUROFLY-relay-"+live.time.toFixed(2)+"s.json");
  };
  function present(value){
    document.body.classList.toggle("dr-present",value);
    ui("drPresenter").setAttribute("aria-pressed",value);
    ui("drReturnHUD").hidden=!value;
  }
  ui("drPresenter").onclick=()=>present(!document.body.classList.contains("dr-present"));
  ui("drReturnHUD").onclick=()=>present(false);
  addEventListener("keydown",e=>{
    if(!active||e.repeat||e.ctrlKey||e.altKey||e.metaKey||settings.open||ui("drDebrief").open)return;
    if(e.key==="Escape")present(false);
    if(e.target.matches("input,select"))return;
    if(e.key.toLowerCase()==="h")ui("drPresenter").click();
    if(e.key===" "&&!e.target.matches("button:focus-visible")){e.preventDefault();toggle()}
  });
  function drawMap(){
    const {s,base,car,trace}=run,w=map.width,h=map.height;
    const min=Math.min(base.x,s.x,car.x)-9,max=Math.max(base.x,s.x,car.x)+9;
    const scale=Math.min(w/(max-min),h/39);
    const X=x=>(x-(min+max)/2)*scale+w/2,Y=y=>h/2-y*scale;
    ctx.fillStyle="#081726";ctx.fillRect(0,0,w,h);
    ctx.fillStyle="#132d3b";ctx.fillRect(0,Y(13.6),w,27.2*scale);
    ctx.fillStyle="#2a4353";
    for(const [x,y,a,b] of obstacles){
      if(x+a<min-40||x-a>max+40||Math.abs(y)>h/scale)continue;
      ctx.fillRect(X(x-a),Y(y+b),2*a*scale,2*b*scale);
    }
    path([{x:min-60,y:0},{x:max+60,y:0}],"#314858",[9,12]);
    ctx.fillStyle="#3b5362";
    for(const [x,y,a,b] of streetLife.vehicleBounds(run.time)){
      if(Math.abs(y)<12)ctx.fillRect(X(x-a),Y(y+b),2*a*scale,2*b*scale);
    }
    function path(list,c,dash){
      ctx.setLineDash(dash);ctx.strokeStyle=c;ctx.lineWidth=3;
      ctx.beginPath();for(const p of list)ctx.lineTo(X(p.x),Y(p.y));ctx.stroke();ctx.setLineDash([]);
    }
    path([s,run.packet?base:car],"#c4f0ff91",[6,7]);path(trace,"#61e5ce",[]);
    function marker(p,c,r,disk){
      ctx.fillStyle=c;ctx.strokeStyle=c;ctx.lineWidth=4;
      ctx.beginPath();ctx.arc(X(p.x),Y(p.y),r,0,Math.PI*2);if(disk)ctx.fill();else ctx.stroke();
    }
    marker(base,"#c6b8ff",14,false);
    ctx.save();ctx.translate(X(car.x),Y(car.y));ctx.rotate(Math.PI/4);
    ctx.fillStyle="#ffbd6b";ctx.fillRect(-12,-12,24,24);ctx.restore();
    ctx.save();ctx.translate(X(s.x),Y(s.y));ctx.rotate(-s.heading);
    ctx.beginPath();ctx.moveTo(14,0);ctx.lineTo(-9,-9);ctx.lineTo(-6,0);ctx.lineTo(-9,9);ctx.closePath();
    ctx.strokeStyle="#051b24";ctx.lineWidth=4;ctx.stroke();ctx.fillStyle="#68efd5";ctx.fill();ctx.restore();
  }
  const unitReadout=(id,value,units)=>{
    const el=ui(id);
    if(el.dataset.value===value)return;
    el.dataset.value=value;
    const suffix=document.createElement("em");suffix.textContent=units;el.replaceChildren(value,suffix);
  };
  function indicators(){
    const {s,phase,damage,gap,relative,held,packet,base}=run;
    const ready=phase==="ready",done=run.done,failed=phase==="failed";
    const title={ready:"Night relay",outbound:"Intercept Unit 07",linking:"Transmitting alert",
      returning:"Return to base",landing:"Final approach",complete:"Relay complete",failed:"Relay stopped"};
    const homeGap=Math.hypot(s.x-base.x,s.y-base.y);
    const prompt={
      ready:"Catch the medic car, transmit the distress location for three seconds and fly back to base.",
      outbound:"The fly is closing the gap and matching the car’s speed.",
      linking:"The fly must stay in formation for three uninterrupted seconds.",
      returning:"Unit 07 has the distress location. The fly is heading back to the pad.",
      landing:"The fly is slowing down for touchdown.",
      complete:"Unit 07 received the alert at "+packet?.time_s.toFixed(2)+" s. The fly landed at "+run.time.toFixed(2)+" s.",
      failed:run.reason+". "+(packet?"Unit 07 received the alert, but the fly did not make it home.":"The alert did not reach Unit 07.")};
    const status=replay?(playing?"Replay":"Replay paused"):ready?"Ready":done?(failed?"Stopped":"Complete"):playing?"Live":"Paused";
    label("drState",status);ui("drState").classList.toggle("warn",failed||(!playing&&!done&&!ready));
    label("drTitle",replay?replay.title:title[phase]);label("drBrief",prompt[phase]);
    const step=failed?(packet?2:0):["outbound","linking","returning","landing","complete"].indexOf(phase);
    Array.from(ui("drSteps").children).forEach((e,i)=>e.className=i<step?"passed":i===step&&!failed?"current":"");
    label("drTimer",run.time.toFixed(1)+" / "+run.deadline+" s");
    label("drLinkLabel",packet?"Alert received":failed?"Transfer incomplete":"Alert transfer");
    label("drLinkTime",held.toFixed(2)+" / "+run.required+".00 s");
    ui("drFill").style.width=(held/run.required)*100+"%";
    label("drGap",packet?"Pad "+homeGap.toFixed(2)+" mm":"Gap "+gap.toFixed(1)+" mm");
    label("drSlip",packet?"Travel "+s.distance.toFixed(1)+" mm":"Speed Δ "+(ready?"—":relative.toFixed(1)+" mm/s"));
    ui("drGap").classList.toggle("good",packet?homeGap<=.95:gap<=1.8);
    ui("drSlip").classList.toggle("good",!ready&&!packet&&relative<=1.1);
    const band=s.z-run.car.top;
    const condition=failed?"Flight stopped · "+s.collisions+" contacts":done?"Landed inside pad · "+s.collisions+" contacts":
      packet?"Landing radius ≤ 0.95 mm":ready?"Awaiting takeoff":gap>1.8?"Closing to within 1.8 mm":
      relative>1.1?"Matching speed to within 1.1 mm/s":band<.75||band>2?"Adjusting height above roof":"In formation · Link active";
    label("drCondition",condition);
    unitReadout("drSpeed",s.v.toFixed(1),"mm/s");unitReadout("drZ",s.z.toFixed(1),"mm");
    unitReadout("drWind",run.wind.toFixed(1),"mm/s");label("drTurn",run.signal?run.signal.turn.toFixed(3):"—");
    label("drHealth",100-Math.round((damage.LWing||0)*100)+"%");
    ui("drHealth").classList.toggle("weak",!!damage.LWing);
    const scheduled=prefs.trigger==="auto";
    label("drFault",damage.LWing?"Wing damaged":scheduled?"Fault at 2.2 s":"Damage wing");
    ui("drLoss").disabled=scheduled||!!damage.LWing||done;
    ui("drFault").disabled=scheduled||ready||done||!!replay||!!damage.LWing;
    ui("drReplay").hidden=!replay&&!(live.done&&live.packet);
    ui("drReview").hidden=!live.done||!!replay;
    ui("drDamage").hidden=live.done;
    label("drReplay",replay?"End replay":"Replay handoff");
    ui("drReplay").dataset.end=String(!!replay);
    ui("drSettings").disabled=!ready&&!done;
    ui("drExport").disabled=ready;
    const action=done?"Run again":playing?"Pause":ready?"Launch relay":"Resume";
    if(lastLabel!==action){launch.replaceChildren(icon(playing?"pause":"play"),action);lastLabel=action}
    const event=run.events.find(e=>e.type==="left_wing_loss");
    ribbon.hidden=done||!event||run.time-event.time_s>2.2;
    if(!ribbon.hidden)label("drRibbon","Left wing −"+Math.round(100*event.fraction)+"% · "+(event.fraction>=2/3?"Insufficient lift":"Steering trim active"));
    drawMap();
  }
  function director(dt){
    const {s,car,packet,time,phase}=run;
    const near=Math.hypot(s.x-run.base.x,s.y-run.base.y)<7;
    const auto=phase==="failed"?"fly":time<1.1?"unit":!packet&&run.gap<6?"match":packet&&near?"pad":"fly";
    const mode=cameraChoice.value==="auto"?auto:cameraChoice.value;
    const fit=clamp(1.5/camera.aspect,1,1.95);
    if(mode==="unit"||mode==="match"){
      const match=mode==="match",yaw=match?(replay&&live.packet?1.6+.23*(time-live.packet.time_s+1.5):1.09):.87;
      anchor.set(car.x,car.y,match?2.12:.83);
      const d=(match?10.4:6.5)*fit;
      eye.set(Math.cos(yaw)*d,Math.sin(yaw)*d,(match?1.14:.95)*fit).add(anchor);
    }else if(mode==="air"){
      const goal=packet?run.base:car,dist=Math.hypot(goal.x-s.x,goal.y-s.y);
      anchor.set((goal.x+s.x)/2,(goal.y+s.y)/2,1);
      eye.set(0,-10,Math.max(24,dist*.92*fit)).add(anchor);
    }else if(mode==="pad"){
      anchor.set(run.base.x,run.base.y,1.45);
      eye.set(-5.6*fit,-5.1*fit,2.55*fit).add(anchor);
    }else{
      const a=s.heading+Math.PI+.24;
      anchor.set(s.x,s.y,s.z+1.06);
      eye.set(6.55*fit*Math.cos(a),6.55*fit*Math.sin(a),2.15*fit).add(anchor);
      eye.y=clamp(eye.y,-13.2,13.2);
    }
    const snap=mode!==shot||!dt||run.done;
    const k=snap?1:1-Math.exp(-18*dt);
    camera.position.lerp(eye,k);focus.lerp(anchor,k);shot=mode;
    camera.lookAt(focus);
    camera.setViewOffset(innerWidth,innerHeight,0,innerHeight*(innerHeight<510?.02:.025),innerWidth,innerHeight);
    sun.position.copy(focus).add(nextPosition.set(12,-16,22));sun.target.position.copy(focus);
    const marker=ui("drTarget"),target=packet?run.base:car;
    marker.hidden=mode!=="fly"||run.done||(!packet&&run.gap<4)||(packet&&near);
    if(!marker.hidden){
      camera.updateMatrixWorld();
      anchor.set(target.x,target.y,packet?1:car.top+.9).project(camera);
      marker.hidden=anchor.z<0||anchor.z>1||Math.abs(anchor.x)>.88||Math.abs(anchor.y)>.52;
      marker.style.transform="translate("+((1+anchor.x)*innerWidth/2)+"px,"+((1-anchor.y)*innerHeight/2-ui("dispatch").offsetTop)+"px)";
      label("drMarker",packet?"BASE":"UNIT 07");
    }
  }
  function draw(){
    const {s,car,time,trace}=run;
    const count=Math.min(35,trace.length);
    for(let i=0;i<count;i++){
      const p=trace[trace.length-count+i];points.setXYZ(i,p.x,p.y,p.z+.28);
    }
    points.needsUpdate=true;trail.setDrawRange(0,count);
    track.visible=count>1&&!run.done;
    pulses.forEach((p,i)=>{
      p.visible=run.phase==="linking";
      const a=(i/5+time*.9)%1;
      p.position.set(mix(s.x,car.x,a),mix(s.y,car.y,a),mix(s.z+.3,car.top,a));
    });
    pose(s,time,run.damage);
    renderFrame(s,time,run.unit);
  }
  function frame(now){
    const dt=clamp((now-prev)/1000,0,.2);prev=now;
    if(playing&&!document.hidden){
      const step=dt*Number(ui("drRate").value);
      if(replay){
        replay.t+=step;
        if(replay.t>=replay.end)finishReplay();
        else{
          const damaged=run.damage.LWing;
          run=live.at(replay.t);
          if(damaged!==run.damage.LWing)updateFaultTints(run.damage);
        }
      }else{
        const previous=live.damage.LWing;
        live.advance(step);
        if(previous!==live.damage.LWing)updateFaultTints(live.damage);
        if(live.done){playing=false;lastUI=0}
      }
    }
    director(dt);draw();
    if(now>=lastUI){indicators();lastUI=now+75}
  }
  function enter(){
    if(active)return;
    active=true;keys.clear();drag=null;group.visible=true;
    if(ui("drawer").open)ui("drawer").close();
    saved={weather:ui("weather").value,light:ui("light").value,wind:ui("wind").value};
    restoreBarrier=barrier.suspend();
    document.title="NEUROFLY · Night relay";
    document.body.classList.remove("clean");document.body.classList.add("showDispatch");
    ui("dispatch").hidden=false;
    ui("cityLink").removeAttribute("aria-current");ui("dispatchLink").setAttribute("aria-current","page");
    ui("viewport").setAttribute("aria-label","Night relay in Old Town");
    if(live)sceneSetup();else reset();
    prev=performance.now();frame(prev);
  }
  function exit(){
    if(!active)return;
    active=false;playing=false;group.visible=false;restoreBarrier();
    settings.close();review.close();present(false);
    for(const [id,value] of Object.entries(saved))ui(id).value=value;
    ui("dispatch").hidden=true;document.body.classList.remove("showDispatch");
    document.title="NEUROFLY · City arena";
    ui("dispatchLink").removeAttribute("aria-current");ui("cityLink").setAttribute("aria-current","page");
    ui("viewport").setAttribute("aria-label","Interactive 3D city");
    updateFaultTints();weather();cameraReady=false;last=performance.now();
  }
  return {enter,exit,frame,get active(){return active}};
}
function switchDispatch(){
  if(location.hash!=="#dispatch"&&(location.hash||document.body.dataset?.dispatchEntry===undefined))return;
  dispatchDesk??=createDispatchDesk();
  dispatchDesk.enter();
}
// Restore city controls before Rescue takes its own session snapshot.
addEventListener("hashchange",()=>{if(location.hash!=="#dispatch")dispatchDesk?.exit()},true);
addEventListener("hashchange",switchDispatch);
switchDispatch();
