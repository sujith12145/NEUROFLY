// Short-field, coordinated-turn point mass in the fictional valley's units.
// The plant knows the injected losses. Its observer only gets aggregate
// acceleration and moments, using idealized known mass and lever arms.
function createPlaneFlight(course,brain,options={}){
  const {start,target,ground,water}=course;
  const dt=1/120,g=9.81,radius=1.55,cruiseZ=17,brake=10;
  const clip=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
  const wings=[{power:0,health:1},{power:0,health:1}];
  const obstacles=course.obstacles.slice();
  const eyes=options.vision?createFlightVision(course):null;
  const gps=options.gps||options.gpsBlackout?createFlightGPS(course,options):null;
  const compensate=options.compensate!==false;
  const s={...start,z:ground(start.x,start.y),vx:0,vy:0,vz:0,heading:0,bank:0,pitch:0,
    yaw:0,t:0,phase:"ready",inbound:false,path:[],index:1,distance:0,
    charge:1,air:0,wingCycle:0,reason:"",survey:null,trace:[],events:[],
    signal:null,clearance:0,remaining:dist(start,target),delivery:true,payload:"onboard",
    droppedAt:null,hazard:null,rotors:null,wings,imbalance:0,peakImbalance:0,emergency:"",
    airspeed:0,stallSpeed:0,steeringHealth:1,reserve:0,replans:0,minGap:null,
    recallReason:"",decision:"",decisionTime:0};
  if(gps)s.gps=gps.state;
  if(eyes){s.vision=eyes.summary;eyes.capture(s,obstacles)}
  let ticks=0,accumulator=0,airborne=false,unloadUntil=0,touchdown=null;
  const active=()=>["ascent","cruise","descent","braking","unloading"].includes(s.phase);
  function transition(phase,reason=""){
    s.phase=phase;s.reason=reason;
    s.events.push({time_s:s.t,phase,reason,x:s.x,y:s.y,z:s.z,inbound:s.inbound});
  }
  function decision(text,details={}){
    s.decision=text;s.decisionTime=s.t;
    s.events.push({time_s:s.t,type:"decision",text,...details});
  }
  function route(from,to){
    // Allow overflight only for features below the climb/glide envelope.
    // Remaining disks, including tall obstructions, go through valley A*.
    const high=(eyes?eyes.known:obstacles).filter(o=>{
      const buffer=o.r+radius+2;
      const ceiling=Math.min(cruiseZ,s.z+.8*Math.max(0,dist(o,from)-buffer),
        ground(to.x,to.y)+.72*(dist(o,to)-buffer));
      return ground(o.x,o.y)+o.height+1.2>=ceiling;
    });
    return planRescueRoute({...course,obstacles:high},from,to,true,radius);
  }
  s.path=route(start,target);
  function plan(){
    const goal=s.inbound?start:target;
    const nav=s.gps||s;
    s.path=route({x:nav.x,y:nav.y},goal);
    s.index=1;s.remaining=dist(s,goal);
    // A fixed wing cannot reverse over the pad. Extend a short departure
    // before turning back so the approach has sufficient descent distance.
    if(s.recallReason&&s.remaining<21){
      const d=23-s.remaining;
      const exit={x:nav.x+d*Math.cos(s.heading),y:nav.y+d*Math.sin(s.heading)};
      const leg=route({x:nav.x,y:nav.y},exit),back=route(exit,goal);
      if(leg.length&&back.length)s.path=leg.concat(back.slice(1));
    }
    if(!s.path.length){transition("failed","No clear route");return false}
    s.events.push({type:"plan",time_s:s.t,waypoints:s.path,inbound:s.inbound});
    return true;
  }
  function launch(){
    if(s.phase!=="ready")return;
    if(!plan())return;
    brain.reset();transition("ascent");
  }
  function recall(reason="Operator recall"){
    if(s.inbound||!["ascent","cruise","descent"].includes(s.phase))return false;
    s.inbound=true;s.recallReason=reason;
    decision(reason+" · retaining supplies");
    if(!airborne&&s.distance+s.airspeed**2/(2*brake)<1.5){
      transition("braking");return true;
    }
    if(plan()){s.replans++;transition(airborne?"cruise":"ascent")}
    return true;
  }
  // Lift varies with dynamic pressure. Loss of one wing produces a rolling
  // moment as well as reduced net lift. Steering is a separate roll servo.
  function plant(q,servo,faults){
    const left=q*wings[0].power*clip(1-(faults.LWing||0));
    const right=q*wings[1].power*clip(1-(faults.RWing||0));
    return {lift:(left+right)/2,moment:(left-right)/2,servo:servo*clip(1-(faults.steer||0))};
  }
  const samples=[[],[],[]];
  function observe(measured,q,servo){
    const {lift,moment}=measured;
    const values=[lift+moment,lift-moment,measured.servo];
    const inputs=[q*wings[0].power,q*wings[1].power,servo];
    for(let i=0;i<3;i++){
      if(Math.abs(inputs[i])<.005)continue;
      const h=samples[i];
      h.push(clip(values[i]/inputs[i]));
      if(h.length<12)continue;
      const estimate=Math.round(h.reduce((a,b)=>a+b,0)/h.length*1000)/1000;
      h.length=0;
      if(Math.abs(estimate-(i===2?s.steeringHealth:wings[i].health))<.005)continue;
      if(i===2)s.steeringHealth=estimate;else wings[i].health=estimate;
      const axis=["Left wing","Right wing","Steering"][i];
      decision(axis+" estimated "+Math.round(100*estimate)+"% · "+
        (compensate?"adjusting trim":"monitor only"),{axis,health:estimate});
    }
  }
  function stopped(){
    Object.assign(s,{airspeed:0,air:0,vx:0,vy:0,vz:0,yaw:0,bank:0,pitch:0,signal:null,reserve:0});
    for(const wing of wings)wing.power=0;
    if(s.remaining>1.5){transition("failed","Stopped outside landing pad");return}
    if(s.inbound){transition(s.recallReason?"recalled":"returned");return}
    s.survey=touchdown;
    unloadUntil=s.t+1.5;
    transition("unloading");
  }
  function tick(input){
    s.t=++ticks*dt;
    if(gps)s.gps=gps.step(s,input);
    const nav=s.gps||s;
    const sensed=eyes?.capture(s,obstacles,nav);
    if(sensed){
      s.events.push(sensed);
      if(["cruise","ascent"].includes(s.phase)&&eyes.onRoute(s,nav,sensed.obstacle,radius)){
        if(!plan())return;
        s.replans++;
        decision(s.path.length>2?"Depth obstacle · detour planned":"Depth obstacle · maintain clearance");
      }
    }
    if(s.t>90){transition("failed","Flight time limit");return}
    if(s.phase==="unloading"){
      // Ground crew turns the stationary airframe before relaunch.
      const error=wrap(Math.atan2(start.y-s.y,start.x-s.x)-s.heading);
      s.heading+=clip(error,-2.5*dt,2.5*dt);
      if(s.t>=unloadUntil){
        s.payload="delivered";s.droppedAt={x:s.x,y:s.y,z:s.z,time_s:s.t};
        s.inbound=true;touchdown=null;
        decision("Kit unloaded · returning to base");
        if(plan()){brain.reset();transition("ascent")}
      }
      return;
    }
    const goal=s.inbound?start:target,mass=1+(s.payload==="onboard"?(options.mass??.15):0);
    if(options.rockfall!==false&&!s.hazard&&!s.inbound&&s.x>-44){
      s.hazard={kind:"rock",x:-21,y:-9,r:3.9,height:10.4,time_s:s.t};
      obstacles.push(s.hazard);
      s.events.push({type:"rockfall",time_s:s.t,obstacle:s.hazard});
      if(!eyes){
        if(!plan())return;
        s.replans++;
        decision(s.path.length>2?"Rockfall · detour planned":"Rockfall · climb to clear debris");
      }
    }
    const wind=.18*((input.wind||0)+(input.rain?1.6*Math.sin(s.t*2.3):0));
    const last=s.path.length-1;
    while(s.index<last&&dist(nav,s.path[s.index])<3)s.index++;
    const point=s.path[s.index],aim=Math.atan2(point.y-nav.y,point.x-nav.x);
    const bearing=wrap(aim-s.heading-Math.asin(clip(wind*Math.cos(aim)/Math.max(5,s.airspeed),-.6,.6)));
    const {turn,pace,activity}=brain.step(bearing,dt);
    if(![turn,pace,activity].every(Number.isFinite)){transition("failed","Invalid controller output");return}
    s.signal={bearing,turn,pace,activity};
    if(s.phase==="ascent"&&s.clearance>4)transition("cruise");
    const rangeToGoal=dist(nav,goal);
    if(s.phase==="cruise"&&s.index===last&&rangeToGoal<29&&Math.abs(bearing)<.4)transition("descent");
    const landing=s.phase==="descent",rolling=s.phase==="braking";
    const targetSpeed=landing?5.35:6+2.6*clip(pace);
    const thrust=s.charge?clip(3*(targetSpeed-s.airspeed)+.024*s.airspeed**2,0,8):0;
    const drag=(.024+(input.rain?.004:0))*s.airspeed**2;
    s.airspeed=Math.max(0,s.airspeed+dt*(rolling?-brake:(thrust-drag)/mass));
    const k=.86*(input.rain?.92:1)/mass,q=k*s.airspeed**2;
    const health=Math.min(...wings.map(w=>w.health));
    s.stallSpeed=Math.sqrt(g/Math.max(.001,k*health*Math.cos(s.bank)));
    s.reserve=q*health*Math.cos(s.bank)/g;
    // Descend along a bounded glide slope, then flare for the last few
    // units. Aim short by the braking distance, not at the pad center.
    const range=Math.max(0,rangeToGoal-1.35),slope=.81;
    const profile=range<5?slope*range**2/10:slope*(range-2.5);
    const pad=ground(goal.x,goal.y);
    const desired=landing?Math.min(cruiseZ,pad+profile-.09):cruiseZ;
    const feed=landing&&desired<cruiseZ?-slope*Math.min(1,range/5)*Math.hypot(s.vx,s.vy):0;
    const climb=clip(feed+3*(desired-s.z),-6.5,6.5);
    const flare=landing&&range<5?slope*(s.vx**2+s.vy**2)/5:0;
    const lift=clip((g+6*(climb-s.vz)+flare)/Math.cos(s.bank),0,q);
    for(const w of wings){
      const cmd=compensate?Math.min(lift,q*health):lift;
      w.power=rolling?0:clip(cmd/Math.max(.001,q*(compensate?w.health:1)));
    }
    const servo=clip(-2.25*turn/(compensate?Math.max(.1,s.steeringHealth):1),-.96,.96);
    const measured=plant(q,servo,input.faults||{});
    observe(measured,q,servo);
    s.imbalance=Math.abs(measured.moment)/g;
    s.peakImbalance=Math.max(s.peakImbalance,s.imbalance);
    if(!airborne&&!rolling&&measured.lift>g+.2)airborne=true;
    if(airborne){
      const roll=clip(measured.servo+4.5*measured.moment/g,-.99,.99);
      s.bank+=clip(6*(roll-s.bank),-2.3,2.3)*dt;
      s.yaw=-measured.lift*Math.sin(s.bank)/Math.max(1,s.airspeed);
      s.heading+=s.yaw*dt;
      s.vz+=(measured.lift*Math.cos(s.bank)-g)*dt;
    }
    s.vx=s.airspeed*Math.cos(s.heading);
    s.vy=s.airspeed*Math.sin(s.heading)+(airborne?wind:0);
    const x=s.x+dt*s.vx,y=s.y+dt*s.vy;
    const floor=ground(x,y),z=airborne?s.z+dt*s.vz:floor;
    for(const o of obstacles){
      const lateral=dist({x,y},o)-o.r-radius;
      if(lateral>12)continue;
      const above=z-ground(o.x,o.y)-o.height;
      const gap=Math.hypot(Math.max(0,lateral),Math.max(0,above));
      s.minGap=Math.min(s.minGap??Infinity,gap);
      if(lateral<0&&above<0){transition("failed","Contact with "+o.kind);return}
    }
    if(Math.abs(x)>course.halfX-radius||Math.abs(y)>course.halfY-radius){
      transition("failed","Outside mapped valley");return;
    }
    s.distance+=Math.hypot(x-s.x,y-s.y,z-s.z);
    s.x=x;s.y=y;s.z=Math.max(z,floor,water);
    s.clearance=s.z-Math.max(floor,water);
    s.remaining=dist(s,goal);
    s.air=airborne?1:0;
    s.pitch+=dt*7*(-Math.atan2(s.vz,s.airspeed)-s.pitch);
    s.wingCycle+=s.airspeed*dt;
    s.charge=Math.max(0,s.charge-dt*(.009+.0017*thrust+.0006*s.airspeed));
    if(z<=water&&floor<water){transition("failed","Water contact");return}
    if(airborne&&z<=floor){
      if(!landing||s.remaining>3.5||s.vz< -1.7||s.airspeed>6.4||Math.abs(s.bank)>.45){
        transition("failed",!s.charge?"Power depleted":s.airspeed<s.stallSpeed?"Stall impact":"Missed approach");return;
      }
      touchdown={time_s:s.t,x,y,z:floor,verticalSpeed:s.vz,groundSpeed:Math.hypot(s.vx,s.vy)};
      s.events.push({type:"touchdown",...touchdown});
      airborne=false;s.air=0;s.vz=s.bank=s.yaw=0;
      transition("braking");
    }else if(rolling&&s.airspeed===0)stopped();
    else if(!airborne&&!rolling&&dist(s,s.path[0])>3.7)transition("failed","Insufficient lift");
  }
  function advance(seconds,input){
    if(!active())return;
    accumulator+=seconds;
    while(accumulator+1e-12>=dt&&active()){
      accumulator-=dt;tick(input);
      if(ticks%12===0||!active()){
        const {t,x,y,z,vx,vy,vz,heading,charge,phase,clearance,payload,inbound,replans,
          bank,pitch,airspeed,stallSpeed,imbalance,reserve,steeringHealth}=s;
        s.trace.push({time_s:t,x,y,z,vx,vy,vz,heading,charge,phase,clearance,payload,inbound,replans,
          bank,pitch,airspeed,stallSpeed,imbalance,reserve,steeringHealth,...s.signal,
          ...(gps?{gps:s.gps}:{}),...(eyes?{vision:{...s.vision}}:{}),
          wings:wings.map(w=>({...w})),wind:input.wind,rain:input.rain,faults:{...input.faults}});
      }
    }
    if(!active())accumulator=0;
  }
  return {s,active,launch,advance,recall,eyes};
}
