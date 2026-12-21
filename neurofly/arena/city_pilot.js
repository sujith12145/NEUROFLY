// Navigation gives the graph a bearing to the next safe corner. The
// controller only commands steering, power and a temporary height target.
// All actual translation and contact resolution still go through cityStep.
function createCityPilot(planner,brain){
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  let trip=null,requested=null,phase="",index=0,attempts=0;
  let best=Infinity,lastProgress=0,nextTraffic=0,waitUntil=0,nextPlan=0;
  let escape=null,started=0,landing=false;

  function start(s,destination,time,reason="start"){
    requested=destination;
    trip=planner.plan(s,destination);
    if(!trip)return false;
    if(reason==="start"||reason==="mode"){attempts=0;started=time}
    escape=null;landing=false;
    index=0;best=Infinity;lastProgress=time;
    nextTraffic=waitUntil=time;nextPlan=time+.5;
    phase=reason==="start"?"Navigating":"Rerouting";
    brain.reset();
    logEvent("city_plan",{reason,mode:s.mode,requested,goal:trip.goal,adjusted:trip.adjusted,
      points:trip.points,fly_height_mm:trip.height});
    return true;
  }
  function remaining(s){
    if(!trip)return 0;
    let total=distance(s,trip.points[index]);
    for(let i=index+1;i<trip.points.length;i++)total+=distance(trip.points[i-1],trip.points[i]);
    return total;
  }

  function command(s,time,dt,power,wind){
    const stopped={turn:0,throttle:0,height:s.desiredHeight};
    if(!trip)return {...stopped,stop:"blocked"};
    if(trip.mode!==s.mode&&!start(s,requested,time,"mode"))return {...stopped,stop:"blocked"};
    if(power<=0){
      phase="Throttle off";lastProgress=time;
      return stopped;
    }
    const flying=s.mode==="fly";
    if(!flying&&s.carLane!=null&&!escape){
      const dir=Math.sign(s.y-s.carLane)||1;
      escape={dir,y:s.carLane+dir*2.8,until:time+2.7};
      logEvent("city_escape",{lane:s.carLane});
    }
    if(escape){
      if(time<escape.until&&escape.dir*(escape.y-s.y)>.25){
        const angle=escape.dir*Math.PI/2-s.heading;
        const signal=brain.step(Math.atan2(Math.sin(angle),Math.cos(angle)),dt);
        phase="Leaving traffic";
        return {turn:clamp(signal.turn*2.35,-1,1),throttle:power*Math.max(0,Math.cos(angle)),height:s.desiredHeight};
      }
      if(++attempts>4||!start(s,requested,time,"traffic"))return {...stopped,stop:"blocked"};
      return stopped;
    }
    let p=trip.points[index],range=distance(s,p);
    if(index<trip.points.length-1&&range<.54){
      index++;p=trip.points[index];range=distance(s,p);
      best=Infinity;nextTraffic=waitUntil=lastProgress=time;
    }
    const exiting=flying&&index===0&&trip.exitHeight!==null;
    const height=flying?(exiting?trip.exitHeight:Math.max(s.desiredHeight,trip.height)):s.desiredHeight;
    // Latch the descent once the fly is above fruit. A lower altitude
    // during a landing must not trigger the roof-clearance climb again.
    const climbing=flying&&!exiting&&!landing&&s.z<height-.45;
    const final=index===trip.points.length-1;
    if(final&&!climbing&&range<.78){
      if(!requested.name||!flying||s.z<=citySurfaceAt(s.x,s.y,s.z)+.01)return {...stopped,stop:"arrived"};
      landing=true;
    }
    const progress=range+(climbing?height-s.z:landing?s.z:0);
    if(progress<best-.25){
      if(Number.isFinite(best)&&!s.contact)attempts=0;
      best=progress;lastProgress=time;
    }
    if(time-started>300)return {...stopped,stop:"blocked"};
    if(time>nextPlan&&(s.contact||time-lastProgress>4.5)){
      if(++attempts>4||!start(s,requested,time,s.contact?"contact":"stalled"))
        return {...stopped,stop:"blocked"};
      return {...stopped,height};
    }

    const maxSpeed=(flying?18:ASSETS[s.mode].speed)*power/100;
    // Slow before turns. Account for the body's momentum and the wind's
    // contribution to terminal velocity instead of aiming downwind.
    const speed=climbing?0:Math.min(maxSpeed,range*(flying?1.55:2.1));
    const dx=(p.x-s.x)/(range||1),dy=(p.y-s.y)/(range||1);
    const crosswind=flying?wind:0;
    const vx=dx*speed,vy=dy*speed-crosswind;
    const angle=(speed||crosswind?Math.atan2(vy,vx):Math.atan2(dy,dx))-s.heading;
    const bearing=Math.atan2(Math.sin(angle),Math.cos(angle));
    const signal=brain.step(bearing,dt);
    const turn=clamp(2.35*signal.turn,-1,1);
    const aligned=clamp(1-(bearing/.56)**2,0,1);
    const throttle=Math.min(power,100*Math.hypot(vx,vy)/(flying?18:ASSETS[s.mode].speed))*aligned;
    if(!flying&&time>=nextTraffic&&time>=waitUntil&&Math.abs(bearing)<.42){
      const wait=cityTrafficDelay(s,p,maxSpeed,time);
      nextTraffic=time+.1;
      if(wait>0){
        waitUntil=time+wait;
        logEvent("city_yield",{duration_s:wait});
      }
    }
    if(time<waitUntil){
      phase="Yielding to traffic";lastProgress=time;
      return {turn,throttle:0,height};
    }
    phase=landing?"Landing":climbing?"Climbing":exiting?"Clearing awning":Math.abs(bearing)>.52?"Turning":
      flying?"Flying":s.mode==="run"?"Running":"Walking";
    return {turn,throttle,height,land:landing};
  }
  return {start,command,remaining,get trip(){return trip},get index(){return index},get phase(){return phase}};
}
