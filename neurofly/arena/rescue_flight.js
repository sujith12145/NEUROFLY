// A scaled rigid-body proxy, deliberately independent of the MuJoCo walker.
// Positions are feet/contact heights in simulation units. One physics step
// lasts 1/120 s, regardless of display refresh or playback rate.
function createRescueFlight(course,brain){
  const {start,target,ground,water}=course;
  const limit=(x,a,b)=>Math.max(a,Math.min(b,x));
  const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
  const stepSize=1/120,gravity=9.81,bodyRadius=.8;
  const path=planRescueRoute(course,start,target);
  const s={...start,z:ground(start.x,start.y),vx:0,vy:0,vz:0,heading:0,bank:0,
    yaw:0,t:0,phase:"ready",inbound:false,path,index:1,distance:0,
    charge:1,air:0,wingCycle:0,reason:"",survey:null,trace:[],events:[],
    signal:null,clearance:0,remaining:distance(start,target)};
  let ticks=0,accumulator=0;
  const active=()=>["ascent","cruise","descent"].includes(s.phase);
  function transition(phase,reason=""){
    s.phase=phase;s.reason=reason;
    s.events.push({time_s:s.t,phase,reason,x:s.x,y:s.y,z:s.z,inbound:s.inbound});
  }
  function launch(){
    if(s.phase!=="ready"&&s.phase!=="surveyed")return;
    if(s.phase==="surveyed"){
      s.inbound=true;
      s.path=planRescueRoute(course,{x:s.x,y:s.y},start);
      s.index=1;
      s.remaining=distance(s,start);
    }
    if(!s.path.length){transition("failed","No clear route");return}
    brain.reset();s.signal=null;
    transition("ascent");
  }
  function record(input){
    const {t,x,y,z,vx,vy,vz,heading,charge,phase,signal,clearance}=s;
    s.trace.push({time_s:t,x,y,z,vx,vy,vz,heading,charge,phase,clearance,
      ...signal,wind:input.wind,rain:input.rain,faults:{...input.faults}});
  }
  function tick(input){
    ticks++;s.t=ticks*stepSize;
    const goal=s.inbound?start:target;
    const final=s.path.length-1;
    // Slow at corners, give the graph the signed bearing of the next
    // visible route point and trim for crosswind. No waypoint snapping.
    if(s.phase==="ascent"&&s.clearance>4)transition("cruise");
    while(s.index<final&&distance(s,s.path[s.index])<2.5)s.index++;
    const p=s.path[s.index],range=distance(s,p);
    const speed=Math.hypot(s.vx,s.vy);
    if(s.phase==="cruise"&&s.index===final&&range<1.15&&speed<1.65)transition("descent");
    if(s.phase==="descent"&&range>2)transition("cruise");
    const landing=s.phase==="descent";
    const wind=input.wind+(input.rain?1.6*Math.sin(s.t*2.3)+.7*Math.sin(s.t*4):0);
    const aim=Math.atan2(p.y-s.y,p.x-s.x);
    const headingError=aim-s.heading-Math.asin(limit(.009*wind*Math.cos(aim),-.68,.68));
    const bearing=Math.atan2(Math.sin(headingError),Math.cos(headingError));
    const {turn,activity,pace}=brain.step(bearing,stepSize);
    if(![turn,activity,pace].every(Number.isFinite)){
      transition("failed","Invalid controller output");return;
    }
    s.signal={bearing,turn,pace,activity};
    const ability=k=>1-(input.faults[k]||0);
    const left=ability("LWing"),right=ability("RWing");
    const lift=s.charge>0?(left+right)/2:0;
    const steer=landing?0:turn*4.5*ability("steer")*lift;
    s.yaw+=(steer+(right-left)*1.6-s.yaw)*8*stepSize;
    s.heading+=s.yaw*stepSize;
    const cruising=s.phase==="cruise";
    const desiredSpeed=cruising?Math.min(15*pace,Math.max(0,range*(s.index===final?1.55:2.5)))*
      Math.max(0,Math.cos(bearing))**2:0;
    const desiredZ=landing?ground(goal.x,goal.y)-.16:
      Math.max(8.5,ground(s.x,s.y)+5,ground(s.x+1.1*s.vx,s.y+1.1*s.vy)+5);
    const targetVz=limit((desiredZ-s.z)*1.85,landing?-3.4:-4,5);
    const drag=input.rain?.91:.62;
    // Thrust and drag are per unit mass. Vertical thrust consumes part of
    // the same bounded force budget used for braking and lateral motion.
    const maxForce=22*lift*(input.rain?.91:1);
    const up=limit(gravity+5*(targetVz-s.vz),0,maxForce);
    const thrustXY=Math.sqrt(Math.max(0,maxForce*maxForce-up*up));
    const ax=4.6*(desiredSpeed*Math.cos(s.heading)-s.vx)+drag*s.vx;
    const ay=4.6*(desiredSpeed*Math.sin(s.heading)-s.vy)+drag*(s.vy-.6*wind);
    const share=Math.min(1,thrustXY/(Math.hypot(ax,ay)||1));
    const lateral=share*(-ax*Math.sin(s.heading)+ay*Math.cos(s.heading));
    s.bank+=(limit(-Math.atan2(lateral,gravity),-.65,.65)-s.bank)*6*stepSize;
    s.vx+=(share*ax-drag*s.vx)*stepSize;
    s.vy+=(share*ay-drag*(s.vy-wind))*stepSize;
    s.vz+=(up-gravity-.44*s.vz)*stepSize;
    const x=s.x+s.vx*stepSize,y=s.y+s.vy*stepSize,z=s.z+s.vz*stepSize;
    const floor=ground(x,y);
    const obstacle=course.obstacles.find(o=>Math.abs(x-o.x)<o.r+bodyRadius&&
      (x-o.x)**2+(y-o.y)**2<(o.r+bodyRadius)**2&&z<ground(o.x,o.y)+o.height);
    if(obstacle||Math.abs(x)>course.halfX-bodyRadius||Math.abs(y)>course.halfY-bodyRadius){
      transition("failed",obstacle?"Contact with "+obstacle.kind:"Outside mapped valley");return;
    }
    s.charge=Math.max(0,s.charge-stepSize*(.011+.006*(up/gravity)**2+.00045*speed));
    s.distance+=Math.hypot(x-s.x,y-s.y,z-s.z);
    s.x=x;s.y=y;s.z=Math.max(z,floor,water);
    s.remaining=distance(s,goal);
    s.clearance=s.z-Math.max(floor,water);
    s.wingCycle+=stepSize*(8+5*lift)*Math.sqrt(lift);
    s.air+=((lift>0?1:0)-s.air)*stepSize*8;
    if(z<=water&&floor<water)transition("failed","Water contact");
    else if(z<=floor){
      const soft=landing&&s.remaining<=1.5&&Math.abs(s.vz)<=1.15&&Math.hypot(s.vx,s.vy)<=1.2;
      if(!soft)transition("failed",!s.charge?"Power depleted":s.phase==="ascent"?"Insufficient lift":"Hard landing");
      else {
        const touchdown={time_s:s.t,x,y,z:floor,verticalSpeed:s.vz,groundSpeed:Math.hypot(s.vx,s.vy)};
        if(!s.inbound)s.survey=touchdown;
        transition(s.inbound?"returned":"surveyed");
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
  return {s,active,launch,advance};
}
