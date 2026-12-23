// Reduced city model, in mm and simulated seconds. The drag rates, power
// reserve and collision envelope are demo parameters, not measured fly data.
const CITY_GRAVITY=9810, CITY_AIR_DRAG=18, CITY_BODY_HEIGHT=1.55, CITY_BODY_RADIUS=.6;
function inside(o,x,y){
  return Math.abs(o[0]-x)<o[2]+CITY_BODY_RADIUS&&Math.abs(o[1]-y)<o[3]+CITY_BODY_RADIUS;
}

// Resolve support using the *previous* height, before integrating gravity.
// This also catches a fast fall through a thin rooftop or overhead arm.
function cityClearance(x,y,z,vehicles=[]){
  let floor=0,ceiling=Infinity,water=false,wall=false,car=null;
  for(const patch of cityFloors){
    if(Math.abs(x-patch.x)<=patch.hx&&Math.abs(y-patch.y)<=patch.hy&&patch.height>floor){
      floor=patch.height;
      water=patch.water;
    }
  }
  for(const o of obstacles){
    if(!inside(o,x,y))continue;
    if(z>=o[4]){
      if(o[4]>floor){floor=o[4];water=false}
    }
    else if(o[5]!==undefined&&z<=o[5]-CITY_BODY_HEIGHT)ceiling=Math.min(ceiling,o[5]-CITY_BODY_HEIGHT);
    else wall=true;
  }
  for(const o of vehicles){
    if(!inside(o,x,y))continue;
    if(z>=o[4]){
      if(o[4]>floor){floor=o[4];water=false}
    }
    else car=o;
  }
  return {floor,ceiling,water,wall,car};
}
function citySurfaceAt(x,y,z,time){
  return cityClearance(x,y,z,time===undefined?[]:streetLife.vehicleBounds(time)).floor;
}

// Exact velocity and displacement for dv/dt = rate * (terminal - v).
function cityDrag(v,terminal,rate,dt){
  const change=(terminal-v)*-Math.expm1(-rate*dt);
  return [v+change,terminal*dt-change/rate];
}

// Available command authority, shared by the pilot and the physics step.
// Compensation can change actuator commands, never these physical limits.
function cityAuthority(damage){
  const ability=key=>1-(damage[key]||0);
  const left=(ability("LF")+ability("LM")+ability("LH"))/3;
  const right=(ability("RF")+ability("RM")+ability("RH"))/3;
  const wl=ability("LWing"),wr=ability("RWing");
  const grip=ability("grip");
  return {traction:grip*(left+right)/2,wings:(wl+wr)/2,steer:ability("steer"),
    groundBias:(right-left)*.9*grip,airBias:(wr-wl)*1.4};
}

function integrate(subject,damage,dt,throttle,wind,turn,climb,time,landing=false){
  // Limit relative travel per collision test even in a coarse offline trial.
  const steps=Math.ceil(dt*60);
  let travelled=0;
  for(let i=0;i<steps;i++){
    travelled+=cityStep(subject,damage,dt/steps,throttle,wind,turn,climb,time-(steps-1-i)*dt/steps,landing);
  }
  return travelled;
}

function cityStep(s,damage,dt,throttle,wind,turn,climb,time,landing){
  const vehicles=streetLife.vehicleBounds(time);
  const start=cityClearance(s.x,s.y,s.z,vehicles);
  const grounded=s.z<=start.floor;
  const flying=s.mode==="fly",power=clamp(throttle/100,0,1);
  const motor=cityAuthority(damage),wings=motor.wings;
  const traction=start.water?0:motor.traction;
  const yaw=turn*2.4*motor.steer;
  const steering=grounded?(flying||start.water?0:yaw*traction+motor.groundBias*power):
    yaw*wings+motor.airBias;
  s.heading+=steering*dt;
  s.bank=mix(s.bank,grounded?0:clamp(-.19*steering,-.55,.55),1-Math.exp(-7*dt));

  // Ground drive and braking need adhesion. While aloft, steering rotates
  // thrust instead of rotating existing momentum. Wind couples through drag.
  const drive=grounded?(flying?0:ASSETS[s.mode].speed*traction):(flying?18*wings:0);
  const rate=grounded?2+(power?5:12)*traction:5;
  const [vx,dx]=cityDrag(s.v?s.vx:0,drive*power*Math.cos(s.heading),rate,dt);
  const [vy,dy]=cityDrag(s.v?s.vy:0,drive*power*Math.sin(s.heading)+(grounded?0:wind),rate,dt);
  let x=s.x+dx,y=s.y+dy;
  let contact=false,sliding=false;
  s.carLane=null;
  function supportAt(px,py){
    if(Math.abs(px)>world.halfX||Math.abs(py)>world.halfY)return null;
    const surface=cityClearance(px,py,s.z,vehicles);
    if(surface.wall||surface.car||(grounded&&surface.water)||surface.floor>surface.ceiling)return null;
    return surface;
  }
  // A car can enter the old footprint between samples. Choose the nearest
  // open face, allowing lateral deflection at the limits of the city.
  if(start.car){
    const [cx,cy,a,b]=start.car;
    const edgeX=cx+Math.sign(s.x-cx||1)*(a+CITY_BODY_RADIUS+.0001);
    const edgeY=cy+Math.sign(s.y-cy||1)*(b+CITY_BODY_RADIUS+.0001);
    const preferX=Math.abs(edgeX-s.x)<Math.abs(edgeY-s.y);
    const useX=preferX?supportAt(edgeX,s.y):!supportAt(s.x,edgeY);
    x=useX?edgeX:s.x;
    // Keep tangential motion along the bumper. Discarding both components
    // pins the subject in front of a moving vehicle until the road ends.
    sliding=useX&&!!supportAt(edgeX,s.y+dy);
    y=useX?s.y+(sliding?dy:0):edgeY;
    if(useX)s.carLane=cy;
    contact=true;
  }
  let next=supportAt(x,y);
  if(!next){
    contact=true;
    x=s.x;y=s.y;next=start;
    // Stop at first impact instead of bouncing between the last safe sample
    // and the wall, which would register multiple hits for a single approach.
    if(!s.contact&&!start.car){
      let lo=0,hi=1;
      for(let i=0;i<16;i++){
        const t=(lo+hi)/2,surface=supportAt(s.x+t*dx,s.y+t*dy);
        if(surface){lo=t;next=surface}
        else hi=t;
      }
      x+=lo*dx;y+=lo*dy;
    }
  }
  const travelled=Math.hypot(x-s.x,y-s.y);
  s.x=x;s.y=y;s.distance+=travelled;

  // A height command requests lift, never a direct position change. In
  // landing mode the wings brake the descent until touchdown. If insufficient
  // thrust remains, gravity wins even with maximum control effort.
  s.desiredHeight=clamp(s.desiredHeight+climb*dt*8,.2,75);
  if(grounded&&Math.abs(next.floor-start.floor)<=.4)s.z=next.floor;
  // A roof may sit above the slider's setpoint. Keep takeoff possible there.
  const cruise=flying&&!landing;
  const target=cruise?Math.max(next.floor+.2,s.desiredHeight):next.floor;
  const climbRate=cruise?clamp(4*(target-s.z),-22,22):-clamp(4*(s.z-target),.6,22);
  const capacity=1.5*CITY_GRAVITY*wings*Math.cos(s.bank);
  const lift=flying||(!grounded&&s.air>.05)?Math.min(capacity,CITY_GRAVITY+CITY_AIR_DRAG*climbRate):0;
  const [vz,dz]=cityDrag(s.vz,(lift-CITY_GRAVITY)/CITY_AIR_DRAG,CITY_AIR_DRAG,dt);
  s.z=clamp(s.z+dz,next.floor,next.ceiling);
  const landed=s.z===next.floor;
  if(s.z===next.ceiling||(landed&&next.water))contact=true;
  s.vz=landed||s.z===next.ceiling?0:vz;
  s.air=mix(s.air,landed?0:1,1-Math.exp(-9*dt));
  s.run=mix(s.run,s.mode==="run"&&landed?1:0,1-Math.exp(-9*dt));
  if(contact&&!s.contact)s.collisions++;
  s.contact=contact;
  // Bound the friction impulse on touchdown by the normal impact speed.
  const speed=Math.hypot(vx,vy);
  const retained=landed&&!grounded&&speed?Math.max(0,1-.6*traction*Math.abs(vz)/speed):1;
  s.vx=contact?0:retained*vx;s.vy=contact&&!sliding?0:retained*vy;
  s.v=Math.hypot(s.vx,s.vy);
  if(!landed)s.phase+=dt*11*(.5+.5*power);
  else if(!flying&&!contact)s.phase+=travelled*ASSETS[s.mode].hz/ASSETS[s.mode].speed;
  return travelled;
}
