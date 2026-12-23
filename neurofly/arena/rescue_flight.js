// A scaled rigid-body proxy, deliberately independent of the MuJoCo walker.
// Positions are feet/contact heights in simulation units. One physics step
// lasts 1/120 s, regardless of display refresh or playback rate.
function createRescueFlight(course,brain,options={}){
  if(options.plane)return createPlaneFlight(course,brain,options);
  const {start,target,ground,water}=course;
  const delivery=!!options.delivery;
  const mixer=delivery&&options.rotors?createRotorModel(options.rotors,options.compensate!==false):null;
  const flapper=delivery&&options.flapping?createWingModel(options.compensate!==false):null;
  const terrain={...course,obstacles:course.obstacles.slice()};
  const eyes=options.vision?createFlightVision(course):null;
  const gps=options.gps||options.gpsBlackout?createFlightGPS(course,options):null;
  const map=eyes?{...course,obstacles:eyes.known}:terrain;
  const payloadRatio=delivery?(options.mass??.15):0;
  const limit=(x,a,b)=>Math.max(a,Math.min(b,x));
  const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
  const stepSize=1/120,gravity=9.81,bodyRadius=mixer?1.55:.8;
  const path=planRescueRoute(course,start,target);
  const s={...start,z:ground(start.x,start.y),vx:0,vy:0,vz:0,heading:0,bank:0,
    yaw:0,t:0,phase:"ready",inbound:false,path,index:1,distance:0,
    charge:1,air:0,wingCycle:0,reason:"",survey:null,trace:[],events:[],
    signal:null,clearance:0,remaining:distance(start,target),
    delivery,payload:delivery?"onboard":null,droppedAt:null,hazard:null,
    rotors:mixer?.rotors||null,wings:flapper?.wings||null,imbalance:0,peakImbalance:0,pitch:0,emergency:"",
    replans:0,minGap:null,recallReason:"",decision:"",decisionTime:0};
  if(gps)s.gps=gps.state;
  if(eyes){s.vision=eyes.summary;eyes.capture(s,terrain.obstacles)}
  let ticks=0,accumulator=0,unloadUntil=0,noticed=false,best=Infinity,lastProgress=0;
  let steerLost=null,brakes=0;
  const active=()=>["ascent","cruise","descent","braking","unloading","diverting","holding"].includes(s.phase);
  function decision(text,details={}){
    s.decision=text;s.decisionTime=s.t;
    s.events.push({time_s:s.t,type:"decision",text,...details});
  }
  function transition(phase,reason=""){
    s.phase=phase;s.reason=reason;
    s.events.push({time_s:s.t,phase,reason,x:s.x,y:s.y,z:s.z,inbound:s.inbound});
  }
  function planTo(goal){
    const nav=s.gps||s;
    const points=planRescueRoute(map,{x:nav.x,y:nav.y},goal,delivery,bodyRadius);
    if(!points.length)return false;
    s.path=points;
    s.index=1;s.remaining=distance(s,goal);best=Infinity;lastProgress=s.t;
    if(s.path.length)s.events.push({time_s:s.t,type:"plan",waypoints:s.path,inbound:s.inbound});
    return !!s.path.length;
  }
  function launch(){
    if(!["ready","surveyed","unloading"].includes(s.phase)||(s.phase==="unloading"&&s.t<unloadUntil))return;
    if(s.phase!=="ready"){
      s.inbound=true;
      if(!planTo(start)){transition("failed","No clear route home");return}
    }else s.events.push({time_s:s.t,type:"plan",waypoints:s.path,inbound:false});
    if(!s.path.length){transition("failed","No clear route");return}
    brain.reset();s.signal=null;
    transition("ascent");
  }
  function recall(reason="Operator recall"){
    if(s.phase==="holding"&&!s.inbound){
      s.recallReason=reason;transition("recalled");return true;
    }
    if(!delivery||s.inbound||!["cruise","braking","ascent","descent"].includes(s.phase))return false;
    s.inbound=true;s.recallReason=reason;
    decision(reason+" · retaining supplies");
    transition("braking");
    return true;
  }
  function record(input){
    const {t,x,y,z,vx,vy,vz,heading,charge,phase,signal,clearance}=s;
    s.trace.push({time_s:t,x,y,z,vx,vy,vz,heading,charge,phase,clearance,
      ...signal,wind:input.wind,rain:input.rain,faults:{...input.faults},
      payload:s.payload,inbound:s.inbound,replans:s.replans,
      ...(gps?{gps:s.gps}:{}),...(eyes?{vision:{...s.vision}}:{}),
      ...(mixer?{imbalance:s.imbalance,reserve:s.reserve,motors:s.rotors.map(({power,health})=>({power,health}))}:{}),
      ...(flapper?{imbalance:s.imbalance,reserve:s.reserve,wings:s.wings.map(w=>({...w}))}:{})});
  }
  function tick(input){
    ticks++;s.t=ticks*stepSize;
    if(gps)s.gps=gps.step(s,input);
    const nav=s.gps||s;
    const sensed=eyes?.capture(s,terrain.obstacles,nav);
    if(sensed){
      s.events.push(sensed);
      if(["ascent","cruise"].includes(s.phase)&&eyes.onRoute(s,nav,sensed.obstacle,bodyRadius)){
        decision("Depth obstacle · braking",{gap:sensed.range});
        transition("braking");
      }
    }
    if(s.phase==="unloading"){
      if(s.t>=unloadUntil){
        s.payload="delivered";s.droppedAt={x:s.x,y:s.y,z:s.z,time_s:s.t};
        decision("Kit unloaded · returning to base");
        launch();
      }
      return;
    }
    const mass=1+(s.payload==="onboard"?payloadRatio:0);
    const speed=Math.hypot(s.vx,s.vy);
    const ability=k=>1-(input.faults[k]||0);
    const left=mixer||flapper?1:ability("LWing"),right=mixer||flapper?1:ability("RWing");
    const lift=s.charge>0?(left+right)/2:0;
    const nominalForce=(mixer||flapper?27:22)*lift*(input.rain?.91:1)/mass;
    const maxForce=nominalForce*(mixer?.capacity()??flapper?.capacity()??1);
    if(delivery&&s.clearance===0&&(s.phase==="ascent"||s.phase==="holding")){
      const hold=ability("steer")===0?"No steering":maxForce>gravity&&maxForce<gravity+1.4?"Low thrust margin":"";
      if(hold){
        if(s.phase!=="holding"){transition("holding");decision(hold+" · waiting on pad")}
        if(s.t-s.decisionTime>10.1)transition("failed",hold+" · launch cancelled");
        return;
      }
      if(s.phase==="holding"){decision("Controls restored · launching");transition("ascent")}
    }
    // The horizontal force available while holding altitude limits how
    // quickly we can stop with cargo and a weakened wing.
    const brakingForce=Math.sqrt(Math.max(0,maxForce**2-gravity**2));
    if(delivery&&ability("steer")===0&&["cruise","braking"].includes(s.phase)){
      if(steerLost===null){
        steerLost=s.t;decision("Steering lost · holding position");
        transition("braking");
      }
      if(s.t-steerLost>10.1){
        if(!s.inbound&&distance(s,start)<1.5)recall("Steering unavailable");
        else {transition("failed","Steering unavailable");return}
        steerLost=null;
      }
    }else if(steerLost!==null){
      decision("Steering restored · checking route");steerLost=null;
    }
    // A new slide appears only after departure. Keep the initial plan
    // unchanged until the forward range check detects the new geometry.
    if(delivery&&options.rockfall!==false&&!s.hazard&&!s.inbound&&s.x>-44){
      s.hazard={kind:"rock",x:-21,y:-9,r:3.9,height:10.4,time_s:s.t};
      terrain.obstacles.push(s.hazard);
      s.events.push({type:"rockfall",time_s:s.t,obstacle:s.hazard});
    }
    if(!eyes&&s.hazard&&!noticed&&s.phase==="cruise"&&!s.inbound){
      const o=s.hazard,gap=distance(s,o)-o.r-bodyRadius;
      const forward=(o.x-s.x)*Math.cos(s.heading)+(o.y-s.y)*Math.sin(s.heading);
      if((gap<=16&&forward>0)||gap<=8){
        noticed=true;
        decision("Rockfall ahead · braking",{gap});
        transition("braking");
      }
    }
    if(s.phase==="braking"&&steerLost===null&&speed<.55){
      const valid=planTo(s.inbound?start:target);
      if(!valid){
        if(s.inbound||!recall("Outpost route blocked"))transition("failed","No clear route");
        return;
      }
      s.replans++;
      decision(s.inbound?"Return path ready":"Detour planned · resuming flight");
      transition("cruise");
    }
    const goal=s.inbound?start:target;
    const final=s.path.length-1;
    // Slow at corners, give the graph the signed bearing of the next
    // visible route point and trim for crosswind. No waypoint snapping.
    if(s.phase==="ascent"&&s.clearance>4)transition("cruise");
    while(s.index<final&&distance(nav,s.path[s.index])<2.5)s.index++;
    const p=s.path[s.index],range=distance(nav,p);
    if(delivery&&s.phase==="cruise"){
      const cost=range+s.path.slice(s.index+1).reduce((d,q,i)=>d+distance(q,s.path[s.index+i]),0);
      if(cost<best-.3){best=cost;lastProgress=s.t}
      if(s.t-lastProgress>6){
        if(!s.inbound){recall("No progress");return}
        transition("failed","Unable to steer home");return;
      }
      if(!s.inbound&&s.charge<.12+.0028*(cost+distance(target,start))){
        recall("Low energy reserve");return;
      }
      // Check actual momentum, including drift or damaged steering. Brake if
      // the projected stopping corridor intersects a solid before a turn.
      if(speed>1&&ticks%6===0){
        const horizon=.21+speed/(2*limit(brakingForce,3,13));
        const threat=map.obstacles.some(o=>{
          const dx=o.x-s.x,dy=o.y-s.y;
          if(Math.abs(dx)>o.r+speed*horizon+1.4||Math.abs(dy)>o.r+speed*horizon+1.4)return false;
          const t=limit((dx*s.vx+dy*s.vy)/(speed*speed),0,horizon);
          return t>0&&Math.hypot(dx-t*s.vx,dy-t*s.vy)<o.r+bodyRadius+.5&&
            s.z+t*s.vz<ground(o.x,o.y)+o.height+.3;
        });
        if(threat){
          // Repeated unsafe approaches indicate degraded control even
          // when each fresh plan briefly reports forward progress.
          if(++brakes>3){
            if(s.inbound)transition("failed","Unable to avoid obstacle on return");
            else {recall("Repeated near contact");brakes=0}
            return;
          }
          decision("Predicted contact · braking");
          transition("braking");
        }
      }
    }
    if(s.phase==="cruise"&&s.index===final&&range<1.15&&speed<1.65)transition("descent");
    if(s.phase==="descent"&&range>2)transition("cruise");
    const emergency=s.phase==="diverting",landing=s.phase==="descent"||emergency;
    const wind=input.wind+(input.rain?1.6*Math.sin(s.t*2.3)+.7*Math.sin(s.t*4):0);
    const aim=Math.atan2(p.y-nav.y,p.x-nav.x);
    const headingError=aim-s.heading-Math.asin(limit(.009*wind*Math.cos(aim),-.68,.68));
    const bearing=Math.atan2(Math.sin(headingError),Math.cos(headingError));
    const {turn,activity,pace}=brain.step(bearing,stepSize);
    if(![turn,activity,pace].every(Number.isFinite)){
      transition("failed","Invalid controller output");return;
    }
    s.signal={bearing,turn,pace,activity};
    const torque=(right-left)*1.6;
    const authority=4.5*ability("steer")*lift;
    const steer=delivery?limit((landing?0:turn*4.5)-torque,-authority,authority):landing?0:turn*authority;
    if(!mixer&&!flapper){
      s.yaw+=(steer+torque-s.yaw)*8*stepSize;
      s.heading+=s.yaw*stepSize;
    }
    const cruising=s.phase==="cruise";
    const speedLimit=delivery?Math.sqrt(2*brakingForce*4):Infinity;
    const desiredSpeed=cruising?Math.min(15*pace/mass,speedLimit,Math.max(0,range*(s.index===final?1.55:2.5)))*
      Math.max(0,Math.cos(bearing))**2:0;
    const desiredZ=emergency?Math.max(ground(s.x,s.y),water)-.16:landing?ground(goal.x,goal.y)-.16:
      Math.max(8.5,ground(s.x,s.y)+5,ground(s.x+1.1*s.vx,s.y+1.1*s.vy)+5);
    const sinkLimit=delivery?limit((maxForce-gravity)*.88,1,3.4):3.4;
    const targetVz=limit((desiredZ-s.z)*1.85,landing?-sinkLimit:-4,5);
    const drag=input.rain?.91:.62;
    // Thrust and drag are per unit mass. Vertical thrust consumes part of
    // the same bounded force budget used for braking and lateral motion.
    let up=limit(gravity+5*(targetVz-s.vz),0,maxForce);
    const thrustXY=Math.sqrt(Math.max(0,maxForce*maxForce-up*up));
    const trim=delivery&&landing&&!emergency?1.4:0;
    const ax=4.6*(desiredSpeed*Math.cos(s.heading)-s.vx+trim*(goal.x-nav.x))+drag*s.vx;
    const ay=4.6*(desiredSpeed*Math.sin(s.heading)-s.vy+trim*(goal.y-nav.y))+drag*(s.vy-(delivery?.9:.6)*wind);
    const share=Math.min(1,thrustXY/(Math.hypot(ax,ay)||1));
    let fx=share*ax,fy=share*ay;
    if(flapper){
      const wanted=Math.hypot(fx,fy,up);
      const response=flapper.step(wanted/(nominalForce||1),input.faults);
      const scale=nominalForce*response.lift/(wanted||1);
      fx*=scale;fy*=scale;up*=scale;
      s.yaw+=(steer*flapper.capacity()+response.moment*9-s.yaw)*8*stepSize;
      s.heading+=s.yaw*stepSize;
      s.imbalance+=(Math.abs(response.moment)-s.imbalance)*stepSize*8;
      s.peakImbalance=Math.max(s.peakImbalance,s.imbalance);
      s.reserve=nominalForce*Math.min(...s.wings.map(w=>w.health))/gravity;
      for(const change of response.changes)decision(change.wing+" wing at "+Math.round(change.health*100)+
        "% · "+(options.compensate===false?"monitor only":"adjusting wing power"),change);
      if(!emergency&&s.reserve<1.08){
        s.emergency="Insufficient balanced lift";decision(s.emergency+" · attempting local descent");
        transition("diverting");
      }else if(!emergency&&!s.inbound&&s.reserve<1.31)recall("Low wing reserve");
      s.effort=response.effort;
    }
    if(mixer){
      const wanted=Math.hypot(fx,fy,up);
      const motor=mixer.step(wanted/(nominalForce||1),steer,stepSize,input.faults);
      s.imbalance=Math.hypot(motor.roll,motor.pitch);
      s.peakImbalance=Math.max(s.peakImbalance,s.imbalance);
      s.yaw+=(motor.yaw-s.yaw)*8*stepSize;
      s.heading+=s.yaw*stepSize;
      // Rotate the force vector by the imbalance angles and keep the
      // delivered resultant bounded by measured thrust.
      const cs=Math.cos(s.heading),sn=Math.sin(s.heading);
      const forward=fx*cs+fy*sn,side=-fx*sn+fy*cs;
      const y=side*Math.cos(motor.roll)-up*Math.sin(motor.roll);
      const z=up*Math.cos(motor.roll)+side*Math.sin(motor.roll);
      const x=forward*Math.cos(motor.pitch)+z*Math.sin(motor.pitch);
      const scale=nominalForce*motor.output/(wanted||1);
      fx=(x*cs-y*sn)*scale;fy=(x*sn+y*cs)*scale;
      up=(z*Math.cos(motor.pitch)-forward*Math.sin(motor.pitch))*scale;
      s.pitch+=stepSize*6*(limit(Math.atan2(x,Math.max(1,z)),-.6,.6)-s.pitch);
      if(motor.change){
        const {motor:index,health}=motor.change;
        decision("M"+index+" estimated "+Math.round(health*100)+"% · "+
          (options.compensate===false?"monitor only":"redistributing thrust"),motor.change);
      }
      const available=nominalForce*mixer.capacity(true);
      s.reserve=available/gravity;
      const unsafe=motor.ambiguous?"Unresolved motor imbalance":
        s.imbalance>.38?"Attitude limit":available<gravity*1.08?"Insufficient balanced lift":
        s.rotors.some(r=>r.health<.08)?"Yaw reserve lost":"";
      if(!emergency&&unsafe){
        s.emergency=unsafe;decision(unsafe+" · attempting local descent");transition("diverting");
      }else if(!emergency&&!s.inbound&&available<gravity*1.36)recall("Low motor reserve");
      s.effort=motor.effort;
    }
    const lateral=-fx*Math.sin(s.heading)+fy*Math.cos(s.heading);
    s.bank+=(limit(-Math.atan2(lateral,gravity),-.65,.65)-s.bank)*6*stepSize;
    s.vx+=(fx-drag*s.vx)*stepSize;
    s.vy+=(fy-drag*(s.vy-wind))*stepSize;
    s.vz+=(up-gravity-.44*s.vz)*stepSize;
    const x=s.x+s.vx*stepSize,y=s.y+s.vy*stepSize,z=s.z+s.vz*stepSize;
    const floor=ground(x,y);
    let obstacle;
    for(const o of terrain.obstacles){
      const dx=x-o.x,dy=y-o.y,r=o.r+bodyRadius;
      if(Math.abs(dx)>r+12||Math.abs(dy)>r+12)continue;
      const lateralGap=Math.hypot(dx,dy)-r,above=z-ground(o.x,o.y)-o.height;
      const gap=Math.hypot(Math.max(0,lateralGap),Math.max(0,above));
      if(s.minGap===null||gap<s.minGap)s.minGap=gap;
      if(lateralGap<0&&above<0){obstacle=o;break}
    }
    if(obstacle||Math.abs(x)>course.halfX-bodyRadius||Math.abs(y)>course.halfY-bodyRadius){
      transition("failed",obstacle?"Contact with "+obstacle.kind:"Outside mapped valley");return;
    }
    const energy=mixer||flapper ? .026*s.effort : .006*(mass*up/gravity)**2;
    s.charge=Math.max(0,s.charge-stepSize*(.011+energy+.00045*speed*mass));
    s.distance+=Math.hypot(x-s.x,y-s.y,z-s.z);
    s.x=x;s.y=y;s.z=Math.max(z,floor,water);
    s.remaining=distance(s,goal);
    s.clearance=s.z-Math.max(floor,water);
    s.wingCycle+=stepSize*(8+5*lift)*Math.sqrt(lift);
    s.air+=((lift>0?1:0)-s.air)*stepSize*8;
    if(z<=water&&floor<water)transition("failed","Water contact");
    else if(z<=floor){
      mixer?.stop();flapper?.stop();
      if(s.emergency){
        const soft=Math.abs(s.vz)<=1.15&&Math.hypot(s.vx,s.vy)<=1.2&&s.imbalance<.2;
        transition("failed",s.emergency+(soft?" · Landed locally":" · Hard impact"));
        return;
      }
      const soft=landing&&s.remaining<=1.5&&Math.abs(s.vz)<=1.15&&Math.hypot(s.vx,s.vy)<=1.2;
      if(!soft)transition("failed",!s.charge?"Power depleted":s.phase==="ascent"?"Insufficient lift":"Hard landing");
      else {
        const touchdown={time_s:s.t,x,y,z:floor,verticalSpeed:s.vz,groundSpeed:Math.hypot(s.vx,s.vy)};
        if(!s.inbound)s.survey=touchdown;
        if(s.inbound)transition(s.recallReason?"recalled":"returned");
        else if(delivery){unloadUntil=s.t+1.5;transition("unloading")}
        else transition("surveyed");
        Object.assign(s,{air:0,bank:0,yaw:0,vx:0,vy:0,vz:0});
      }
    }
    if(s.t>90&&active())transition("failed","Flight time limit");
  }
  function advance(dt,input){
    if(!active())return;
    accumulator+=dt;
    while(accumulator+1e-12>=stepSize&&active()){
      accumulator-=stepSize;
      tick(input);
      if(ticks%12===0||!active())record(input);
    }
    if(!active())accumulator=0;
  }
  return {s,active,launch,advance,recall,eyes};
}
