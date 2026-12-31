// Two independent runs of the existing valley model on a shared clock.
// Only the assigned intervention differs. Playback never advances a flight.
function createExpoExperiment(course,payload,options={}){
  const {mode="motor",seed=7,loss=20,motorLoss=55,motor=2,faultAt=6,blackout=4,
    rockfall=true,wind=0,manual=false}=options;
  const settings=Object.freeze({mode,seed,loss,motorLoss,motor,faultAt,blackout,rockfall,wind,manual});
  const percent=n=>Number.isFinite(n)&&n>=0&&n<=100;
  if(!["motor","neural"].includes(mode)||!Number.isInteger(seed)||seed<0||seed>0xffffffff||
     !percent(loss)||!percent(motorLoss)||!Number.isInteger(motor)||motor<1||motor>6||
     !Number.isFinite(faultAt)||faultAt<0||!Number.isFinite(blackout)||blackout<0||
     !Number.isFinite(wind)||typeof rockfall!=="boolean"||typeof manual!=="boolean"){
    throw new RangeError("Invalid paired flight settings");
  }
  const hz=120,dt=1/hz;
  const toTicks=seconds=>Math.ceil(seconds*hz-1e-10);
  const triggerTick=toTicks(faultAt),outageTicks=toTicks(blackout);
  const gpsSeed=17,rotors=6,mass=.15;
  const flights=[];
  const arms=[false,true].map(recovery=>{
    const compensate=mode==="neural"||recovery;
    const adapt=mode==="motor"||recovery;
    const brain=missionBrain(payload,{loss,seed,adapt});
    const flight=createRescueFlight(course,brain,{
      compensate,rotors,mass,rockfall,delivery:true,vision:true,gps:true,gpsSeed
    });
    flights.push(flight);
    return {name:recovery?"Recovery":"Baseline",compensate,brain,info:brain.info,
      s:flight.s,events:flight.s.events,frames:[],maxFixAge:0};
  });
  let started=false,ticks=0,carry=0,faultTick=null;
  const done=()=>started&&!flights.some(f=>f.active());
  const faultTime=()=>faultTick===null?null:faultTick*dt;

  // The plant replaces the route, signal and frozen GPS readings. Rotors,
  // camera buffers and the vision counters are mutated in place each update.
  function capture(i){
    const {frames,s,brain}=arms[i],{eyes}=flights[i];
    const {trace,events,rotors,vision,...pose}=s;
    const last=frames[frames.length-1];
    const reuse=last?.vision.frames===vision.frames;
    const frame={...pose,rotors:rotors.map(r=>({...r})),vision:{...vision},
      left:reuse?last.left:eyes.left.slice(),right:reuse?last.right:eyes.right.slice(),
      ...brain.snapshot()};
    if(last?.t===s.t)frames[frames.length-1]=frame;
    else frames.push(frame);
  }
  arms.forEach((_,i)=>capture(i));
  function at(i,time=ticks*dt){
    const frames=arms[i].frames;
    // Include exact event and terminal samples between normal replay frames.
    let lo=0,hi=frames.length;
    while(lo+1<hi){
      const mid=(lo+hi)>>1;
      if(frames[mid].t<=time+1e-10)lo=mid;
      else hi=mid;
    }
    return frames[lo];
  }

  function inject(){
    if(!started||done()||faultTick!==null||(!motorLoss&&!outageTicks))return false;
    faultTick=ticks;
    const parts=[];
    if(motorLoss)parts.push("M"+motor+" loss "+motorLoss+"%");
    if(outageTicks)parts.push("GPS blackout "+blackout+" s");
    flights.forEach((flight,i)=>{
      if(!flight.active())return;
      flight.s.events.push({type:"fault",time_s:faultTime(),motor,motorLoss,blackout,text:parts.join(" · ")});
      capture(i);
    });
    return true;
  }
  function launch(){
    if(started)return false;
    started=true;
    flights.forEach((flight,i)=>{flight.launch();capture(i)});
    if(!manual&&triggerTick===0)inject();
    return true;
  }
  function advance(seconds){
    if(!Number.isFinite(seconds)||seconds<0)throw new RangeError("Invalid paired flight time step");
    if(!started||done())return;
    carry+=seconds*hz;
    while(carry+1e-10>=1&&!done()){
      carry--;
      // Both plants receive the same fault input on the interval beginning
      // at the trigger. Reacquisition then waits for an actual 5 Hz fix.
      const faults={};
      if(faultTick!==null){
        if(motorLoss)faults["M"+motor]=motorLoss/100;
        if(ticks-faultTick<outageTicks)faults.gps=1;
      }
      const input={wind,rain:false,faults};
      ticks++;
      flights.forEach((flight,i)=>{
        if(!flight.active())return;
        const {s}=flight,before=s.events.length,previous=s.gps.mode;
        flight.advance(dt,input);
        arms[i].maxFixAge=Math.max(arms[i].maxFixAge,s.gps.age_s);
        if(outageTicks&&faultTick!==null&&previous==="dead_reckoning"&&s.gps.mode==="gps"){
          s.events.push({type:"gps_restored",time_s:s.t,text:"GPS fix reacquired"});
        }
        if(ticks%4===0||s.events.length!==before||previous!==s.gps.mode||!flight.active())capture(i);
      });
      if(!manual&&ticks===triggerTick)inject();
    }
  }

  function traceSample(f){
    const {t,x,y,z,vx,vy,vz,heading,charge,phase,clearance,imbalance,reserve,signal,gps}=f;
    return {time_s:t,x,y,z,vx,vy,vz,heading,charge,phase,clearance,imbalance,reserve,
      ...signal,gpsMode:gps.mode,fixAge_s:gps.age_s};
  }
  function outcome({name,compensate,s,info,frames,maxFixAge}){
    const trace=frames.filter(f=>Math.round(f.t*hz)%12===0).map(traceSample);
    if(trace[trace.length-1].time_s!==s.t)trace.push(traceSample(s));
    const detected=s.events.find(e=>e.type==="decision"&&e.motor);
    return {name,compensate,neural:info,result:s.phase,reason:s.reason,recallReason:s.recallReason,
      delivered:!!s.droppedAt,returned:s.phase==="returned",time_s:s.t,droppedAt:s.droppedAt,
      remainingEnergy:s.charge,distance:s.distance,replans:s.replans,minGap:s.minGap,
      peakImbalance:s.peakImbalance,detectedAt_s:detected?.time_s??null,
      estimatedHealth:s.rotors.map(r=>r.health),vision:{...s.vision},
      gps:{fixes:s.gps.fixes,mode:s.gps.mode,maxFixAge_s:maxFixAge},
      events:s.events.slice(),trace};
  }
  function summary(){
    const {dataset,checkpoint,neurons,edges,graph_sha256,checkpoint_sha256}=payload;
    const point=({x,y})=>({x,y,z:course.ground(x,y)});
    return {schema:"neurofly-expo-v1",settings,started,done:done(),time_s:ticks*dt,
      faultTime:faultTime(),course:{start:point(course.start),target:point(course.target)},
      provenance:{dataset,checkpoint,neurons,edges:edges.length,graph_sha256,checkpoint_sha256,
        physicsHz:hz,brainHz:50,visionHz:8,gpsHz:5,traceHz:10,rotors,mass,gpsSeed,rain:false},
      disclaimers:[
        "Fictional valley in local units. This simulated hexacopter uses no physical aircraft or PX4.",
        "The graph controls steering and pace. Depth sensing, route planning and thrust allocation use separate models.",
        "Neural silencing, bypasses and decoder refit are preflight operations. Rotor health is estimated in flight.",
        "One matched pair describes this configuration only."
      ],arms:arms.map(outcome)};
  }
  return {settings,arms,launch,advance,inject,at,summary,
    get time(){return ticks*dt},get duration(){return ticks*dt},
    get done(){return done()},get started(){return started},get faultTime(){return faultTime()}};
}
