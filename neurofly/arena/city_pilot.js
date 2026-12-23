// Navigation gives the graph a bearing to the next safe corner. The
// controller only commands steering, power and a temporary height target.
// All actual translation and contact resolution still go through cityStep.
function createCityPilot(planner,brain){
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  let trip=null,requested=null,phase="",index=0,attempts=0;
  let best=Infinity,lastProgress=0,nextTraffic=0,waitUntil=0,nextPlan=0,nextScan=0;
  let previousMotor=null,issue="",disabledSince=null;
  let escape=null,started=0,landing=false;

  function start(s,destination,time,reason="start"){
    requested=destination;
    issue="";
    trip=planner.plan(s,destination);
    if(!trip)return false;
    if(reason==="start"||reason==="mode"){attempts=0;started=time;previousMotor=null;disabledSince=null}
    escape=null;landing=false;
    index=0;best=Infinity;lastProgress=time;
    nextTraffic=waitUntil=time;nextPlan=time+.5;nextScan=time+.1;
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

  function command(s,time,dt,power,wind,damage={}){
    const stopped={turn:0,throttle:0,height:s.desiredHeight};
    if(!trip)return {...stopped,stop:"blocked"};
    if(trip.mode!==s.mode&&!start(s,requested,time,"mode"))return {...stopped,stop:"blocked"};
    if(power<=0){
      phase="Throttle off";lastProgress=time;
      return stopped;
    }
    const flying=s.mode==="fly";
    if(time>=nextScan||trip.objectCount!==obstacles.length){
      nextScan=time+.1;
      if(planner.needsPlan(s,trip,index)){
        if(!start(s,requested,time,"obstacle"))return {...stopped,stop:"blocked"};
        // Cut drive for the first new sample; use the same drag/traction as
        // a normal braking command rather than zeroing the body's velocity.
        return {...stopped,height:trip.exitHeight??Math.max(trip.height,s.desiredHeight)};
      }
    }
    const motor=cityAuthority(damage);
    const authority=flying?motor.wings:motor.traction;
    const bias=flying?motor.airBias:motor.groundBias;
    if(previousMotor!==null||authority!==1||bias!==0||motor.steer!==1){
      if(!previousMotor||previousMotor.authority!==authority||previousMotor.bias!==bias||
         previousMotor.steer!==motor.steer){
        previousMotor={authority,bias,steer:motor.steer};
        logEvent("city_compensation",{mode:s.mode,...previousMotor});
      }
    }
    // Replanning cannot fix a disabled drive. Keep integrating gravity,
    // braking and drift during the longest supported timed fault (10 s).
    // An expired fault resumes from the actual position, not a saved pose.
    const noLift=flying&&1.5*authority<=1;
    const noGrip=!flying&&authority===0;
    const aim=trip.points[index];
    const noTurn=motor.steer===0&&distance(s,aim)>.78&&
      Math.cos(Math.atan2(aim.y-s.y,aim.x-s.x)-s.heading)<.85;
    if(noLift||noGrip||noTurn){
      phase=noLift?"Insufficient lift":noGrip?"No traction":"No steering";
      if(disabledSince===null){
        disabledSince=time;
        logEvent("city_drive_loss",{reason:phase});
      }
      if(time-disabledSince>10.1){
        issue=phase+" · Clear faults or choose another travel mode";
        return {...stopped,stop:"blocked"};
      }
      return stopped;
    }
    if(disabledSince!==null){
      disabledSince=null;
      if(!start(s,requested,time,"drive_restored"))return {...stopped,stop:"blocked"};
    }
    // Invert the known drive asymmetry before command saturation. The
    // learned graph still supplies the turn; a disabled actuator stays off.
    function steer(signal,throttle){
      const gain=authority*motor.steer;
      const torque=bias*(flying?1:throttle/100);
      return gain?clamp((2.35*signal.turn-torque/2.4)/gain,-1,1):0;
    }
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
        const throttle=power*Math.max(0,Math.cos(angle));
        return {turn:steer(signal,throttle),throttle,height:s.desiredHeight};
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
    if(time-started>300){issue="Route timed out · Check power, wind and faults";return {...stopped,stop:"blocked"}}
    if(time>nextPlan&&(s.contact||time-lastProgress>4.5)){
      if(++attempts>4){
        if(flying&&Math.abs(wind)>=18*authority*power/100)issue="Wind exceeds available thrust · Increase power or reduce wind";
        return {...stopped,stop:"blocked"};
      }
      if(!start(s,requested,time,s.contact?"contact":"stalled"))
        return {...stopped,stop:"blocked"};
      return {...stopped,height};
    }

    const drive=(flying?18:ASSETS[s.mode].speed)*authority;
    const maxSpeed=drive*power/100;
    // Slow before turns. Account for the body's momentum and the wind's
    // contribution to terminal velocity instead of aiming downwind.
    const dx=(p.x-s.x)/(range||1),dy=(p.y-s.y)/(range||1);
    const crosswind=flying?wind:0;
    // Reserve enough airspeed to cancel the wind perpendicular to the
    // route. Scaling a too-large velocity vector changes its ground track.
    const available=crosswind*dy+Math.sqrt(Math.max(0,maxSpeed**2-(crosswind*dx)**2));
    const speed=climbing?0:Math.min(maxSpeed,Math.max(0,available),range*(flying?1.55:2.1));
    const vx=dx*speed,vy=dy*speed-crosswind;
    const angle=(speed||crosswind?Math.atan2(vy,vx):Math.atan2(dy,dx))-s.heading;
    const bearing=Math.atan2(Math.sin(angle),Math.cos(angle));
    const signal=brain.step(bearing,dt);
    const aligned=clamp(1-(bearing/.56)**2,0,1);
    const throttle=drive?Math.min(power,100*Math.hypot(vx,vy)/drive)*aligned:0;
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
      return {turn:steer(signal,0),throttle:0,height};
    }
    phase=landing?"Landing":climbing?"Climbing":exiting?"Clearing awning":Math.abs(bearing)>.52?"Turning":
      flying?"Flying":s.mode==="run"?"Running":"Walking";
    return {turn:steer(signal,throttle),throttle,height,land:landing};
  }
  return {start,command,remaining,get trip(){return trip},get index(){return index},
    get phase(){return phase},get issue(){return issue}};
}
