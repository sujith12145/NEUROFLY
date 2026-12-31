// Simulated local handoff to a moving vehicle. The traffic observation is
// supplied by the city model, not by a live camera or a radio receiver.
function createDispatchRun({site=0,gusts=true,trim=true,scheduledLoss=0}={}){
  const pads=[[-77.5,10.8],[-25.5,10.8],[-90,10.8]];
  const [x,y]=pads[site],base={x,y,z:citySurfaceAt(x,y,0)};
  const hz=120,dt=1/hz,required=3,cruise=3.25,deadline=35;
  const brain=createArenaBrain(ASSETS.brain);
  const s={...initial,...base,mode:"fly",desiredHeight:cruise,heading:-.5};
  // Identify a tall eastbound member of the real fleet by its starting pose.
  const unit=streetLife.vehicleBounds(0).findIndex(o=>o[0]===-51&&o[1]===-6.9&&o[4]===1.75);
  if(unit<0)throw new Error("Dispatch vehicle missing from Old Town");
  const events=[],trace=[],frames=[],damage={};
  let ticks=0,held=0,carry=0,phase="ready",packet=null,reason="",wind=0;
  let measured=null,signal=null,relative=Infinity,gap=Infinity,contactTime=null;
  const now=()=>ticks/hz;
  const done=()=>phase==="complete"||phase==="failed";
  function record(type,extra={}){
    events.push({type,time_s:now(),x:s.x,y:s.y,z:s.z,...extra});
  }
  function transition(next){
    if(next===phase)return;
    phase=next;record(next);
  }
  // One immutable pose per physics tick, even on a slow display. Playback
  // samples history without re-running the controller or moving the live fly.
  function capture(){
    frames[ticks]={time:now(),s:{...s},car:measured,damage:{...damage},wind,
      held:held/hz,gap,relative,phase,packet,signal,reason,done:done(),
      traceCount:trace.length,eventCount:events.length};
  }
  function at(time){
    const f=frames[clamp(Math.floor(time*hz+1e-8),0,ticks)];
    return {...f,unit,required,deadline,base,trace:trace.slice(0,f.traceCount),
      events:events.slice(0,f.eventCount)};
  }
  function sample(){
    trace.push({time_s:now(),x:s.x,y:s.y,z:s.z,vx:s.vx,vy:s.vy,heading:s.heading,
      carX:measured.x,carY:measured.y,carVx:measured.vx,gap,relative,phase,
      link_s:held/hz,wind,wingLoss:damage.LWing||0,turn:signal?.turn??null,pace:signal?.pace??null});
  }
  function observe(){
    const [cx,cy,,,top]=streetLife.vehicleBounds(now())[unit];
    const vx=measured?(cx-measured.x)*hz:0;
    measured={x:cx,y:cy,top,vx};
    gap=Math.hypot(cx-s.x,cy-s.y);
    relative=Math.hypot(s.vx-vx,s.vy);
  }
  observe();capture();
  function launch(){
    if(phase!=="ready")return;
    transition("outbound");sample();capture();
  }
  function damageWing(amount){
    if(phase==="ready"||done()||damage.LWing||!(amount>0&&amount<=1))return false;
    damage.LWing=amount;
    record("left_wing_loss",{fraction:amount});capture();
    return true;
  }
  function stop(why){reason=why;transition("failed")}
  function step(){
    const t=now(),inbound=!!packet;
    const motor=cityAuthority(damage);
    const homeRange=Math.hypot(s.x-x,s.y-y);
    if(inbound&&homeRange<.55&&s.v<1.2)transition("landing");
    const landing=phase==="landing";
    // Servo the gap and add the observed motion of the recipient. Damping
    // offsets the existing drag time constant. No access to future positions.
    const target=inbound?base:measured,lead=inbound?0:measured.vx;
    const dx=target.x-s.x,dy=target.y-s.y;
    wind=gusts?1.35*Math.sin(.96*t)+.45*Math.sin(2.8*t):0;
    const vx=lead+1.55*dx-.23*(s.vx-lead),vy=1.55*dy-.23*s.vy-wind;
    const angle=Math.atan2(vy,vx)-s.heading;
    const bearing=Math.atan2(Math.sin(angle),Math.cos(angle));
    signal=brain.step(bearing,dt);
    // Only the steering command changes between arms. Both experience
    // the same reduced lift, steering authority and asymmetric torque.
    const request=2.35*signal.turn;
    const turn=clamp(trim?(request-motor.airBias/2.4)/motor.wings:request,-1,1);
    const aligned=clamp(1-(bearing/.8)**2,0,1);
    const speed=Math.min(18*motor.wings*clamp(signal.pace+.13,.45,1),Math.hypot(vx,vy));
    const throttle=s.z<2.6&&!landing?0:100*aligned*speed/(18*motor.wings);
    ticks++;
    integrate(s,damage,dt,throttle,wind,turn,0,now(),landing);
    observe();
    if(s.contact)stop("Contact with an obstacle");
    else if(1.5*motor.wings<=1&&s.z<=citySurfaceAt(s.x,s.y,s.z,now())+.001)stop("Insufficient lift");
    else if(!inbound){
      // Require an uninterrupted interval above the roof with low slip.
      const good=gap<=1.8&&relative<=1.1&&s.z-measured.top>=.75&&s.z-measured.top<=2;
      if(good){
        transition("linking");held++;
        if(held===required*hz){
          packet={unit:"07",origin:base,time_s:now(),gap,relative};
          record("alert_transferred",packet);transition("returning");
        }
      }else if(held){
        held=0;record("link_lost",{gap,relative});transition("outbound");
      }
    }else if(landing&&s.z<=base.z+.001){
      if(Math.hypot(s.x-x,s.y-y)>.95||s.v>1.2)stop("Landing outside pad limits");
      else {contactTime=now();transition("complete")}
    }
    if(!done()&&ticks>=deadline*hz)stop("Mission time limit");
    if(ticks%12===0||done())sample();
    capture();
  }
  function advance(seconds){
    if(done()||phase==="ready"||!Number.isFinite(seconds)||seconds<=0)return;
    carry+=seconds*hz;
    while(carry>=1-1e-9&&!done()){
      carry--;step();
      if(scheduledLoss&&ticks===Math.round(2.2*hz))damageWing(scheduledLoss);
    }
  }
  function report(){
    return {schema:"neurofly-city-relay-v1",site,gusts,trim,unit,base,phase,reason,packet,contactTime,
      time_s:now(),collisions:s.collisions,distance_mm:s.distance,events,trace,
      model:{graph:ASSETS.brain.graph_sha256,checkpoint:ASSETS.brain.checkpoint_sha256,
        flight_hz:hz,controller_hz:50,trace_hz:10,link_s:required,range_mm:1.8,
        max_slip_mm_s:1.1,roof_band_mm:[.75,2],deadline_s:deadline},
      scope:"Simulated city coordinates and ideal traffic observations. Handoff uses proximity and speed rules. No physical radio, real aircraft or emergency service."};
  }
  return {s,unit,base,damage,required,events,trace,deadline,launch,advance,damageWing,report,at,
    get time(){return now()},get car(){return measured},get signal(){return signal},
    get held(){return held/hz},get gap(){return gap},get relative(){return relative},
    get wind(){return wind},get phase(){return phase},get packet(){return packet},
    get reason(){return reason},get done(){return done()}};
}

// Simulate the other steering treatment from the launch conditions. The
// fault event retains the exact physics tick even between 10 Hz samples.
function dispatchComparisonStep(report){
  if(report.schema!=="neurofly-city-relay-v1"||!["complete","failed"].includes(report.phase))
    throw new Error("Finish the relay before comparing flights");
  if(report.model.graph!==ASSETS.brain.graph_sha256||report.model.checkpoint!==ASSETS.brain.checkpoint_sha256||
     report.model.flight_hz!==120)throw new Error("Relay controller or simulation rate differs");
  const fault=report.events.find(e=>e.type==="left_wing_loss");
  const hz=report.model.flight_hz;
  let faultTick=fault?Math.round(fault.time_s*hz):null;
  if(fault&&(faultTick<0||faultTick/hz!==fault.time_s||fault.time_s>=report.time_s))
    throw new Error("Invalid relay fault time");
  // Older recordings always used trim.
  const run=createDispatchRun({site:report.site,gusts:report.gusts,trim:report.trim===false});
  run.launch();
  let tick=0;
  return function step(){
    if(tick===faultTick){
      if(!run.damageWing(fault.fraction))
        throw new Error("Cannot reproduce the recorded wing fault");
      faultTick=null;
    }
    // Keep slices on the integer physics grid even when the display stalls.
    const n=faultTick===null?24:Math.min(24,faultTick-tick);
    run.advance(n/hz);
    tick+=n;
    if(!run.done)return null;
    if(faultTick!==null)throw new Error("Flight stopped before the recorded fault");
    return run.report();
  };
}

function compareDispatch(report){
  const step=dispatchComparisonStep(report);
  try{
    let result;
    do{result=step()}while(!result);
    return result;
  }finally{
    // Both flights share the traffic sampler's scratch array.
    streetLife.vehicleBounds(report.time_s);
  }
}

async function compareDispatchAsync(report,signal){
  signal?.throwIfAborted();
  const step=dispatchComparisonStep(report);
  for(;;){
    const until=performance.now()+8;
    try{
      do{
        const result=step();
        if(result)return result;
      }while(performance.now()<until);
    }finally{
      // Restore the live sampler before every yield, including cancellation.
      streetLife.vehicleBounds(report.time_s);
    }
    await new Promise(resolve=>globalThis.setTimeout(resolve,0));
    signal?.throwIfAborted();
  }
}
