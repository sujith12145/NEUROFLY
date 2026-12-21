// At a shallow angle the fly may spend longer in one lane than the gap
// between consecutive cars. Move those crossings toward the perpendicular,
// but retain the original polyline if a building blocks the alternative.
function cityTrafficCrossings(from,points,clear){
  if(!points.length)return points;
  const lanes=new Map();
  for(const car of streetLife.vehicleBounds(0))lanes.set(car[1],car[3]+CITY_BODY_RADIUS+1);
  let path=[from,...points];
  for(const [y,half] of lanes){
    const side=p=>Math.abs(p.y-y)<half-.001?0:Math.sign(p.y-y);
    function edge(a,b){
      if(!side(a))return a;
      const level=y+side(a)*half;
      return {x:a.x+(level-a.y)*(b.x-a.x)/(b.y-a.y),y:level};
    }
    const next=[from];
    for(let i=0,j;i<path.length-1;i=j){
      // Include corners that fall inside the lane, so the pilot doesn't
      // have to stop and turn while a car approaches.
      j=i+1;
      while(j<path.length-1&&!side(path[j]))j++;
      const a=path[i],b=path[j];
      if(side(a)===side(b)&&side(a)){
        if(j>i+1&&!clear(a,b))next.push(...path.slice(i+1,j));
      }else if(!side(a)&&!side(b)){
        let replaced=false;
        if(Math.abs(b.x-a.x)>5){
          for(const level of [y+half,y-half]){
            const q={x:a.x,y:level},r={x:b.x,y:level};
            if(clear(a,q)&&clear(q,r)&&clear(r,b)){next.push(q,r);replaced=true;break}
          }
        }
        if(!replaced)next.push(...path.slice(i+1,j));
      }else{
        const entry=edge(a,path[i+1]),exit=edge(b,path[j-1]);
        const span=Math.abs(entry.y-exit.y);
        if(j>i+1||Math.abs(entry.x-exit.x)>span*1.15){
          let replaced=false;
          for(const x of [exit.x,entry.x,(entry.x+exit.x)/2]){
            const q=side(a)?{x,y:entry.y}:a,r=side(b)?{x,y:exit.y}:b;
            if(Math.abs(q.x-r.x)>span*1.15||!clear(a,q)||!clear(q,r)||!clear(r,b))continue;
            if(q!==a&&Math.hypot(a.x-q.x,a.y-q.y)>.01)next.push(q);
            if(r!==b&&Math.hypot(b.x-r.x,b.y-r.y)>.01)next.push(r);
            replaced=true;break;
          }
          if(!replaced)next.push(...path.slice(i+1,j));
        }
      }
      next.push(b);
    }
    path=next;
  }
  return path.slice(1);
}

// Estimate a gap in the moving lanes before entering a crossing. Predict
// the same healthy ground drive and brake response used by cityStep.
function cityTrafficDelay(s,p,speed,time){
  const distance=Math.hypot(p.x-s.x,p.y-s.y);
  if(s.mode==="fly"||speed<=0||distance<.1)return 0;
  const vx=s.v?s.vx:0,vy=s.v?s.vy:0;
  const horizon=Math.min(2.5,distance/speed+.16);
  const maxWait=3,interval=.1,span=2*world.halfX;
  // vehicleBounds reuses its output. Copy future x coordinates first and
  // leave the shared bounds at the current time. Traffic runs along X.
  const future=streetLife.vehicleBounds(time+.25).map(o=>o[0]);
  const now=streetLife.vehicleBounds(time);
  const lanes=[];
  for(let i=0;i<now.length;i++){
    const [x,y,a,b,height]=now[i];
    const hx=a+CITY_BODY_RADIUS+.55,hy=b+CITY_BODY_RADIUS+.2;
    if(s.z>=height||Math.abs(y-s.y)>speed*horizon+Math.abs(vy)/7+hy)continue;
    // Do not ask the fly to stop in a moving lane.
    if(Math.abs(y-s.y-vy/14)<hy)return 0;
    const dx=future[i]-x;
    const velocity=4*(dx-span*Math.round(dx/span));
    const reach=speed*horizon+Math.abs(vx)/7+Math.abs(velocity)*(horizon+maxWait)+hx;
    if(Math.min(Math.abs(s.x-x),span-Math.abs(s.x-x))<=reach)
      lanes.push({x,y,hx,hy,velocity});
  }
  if(!lanes.length)return 0;

  function clear(wait){
    const coast=-Math.expm1(-14*wait)/14,retained=Math.exp(-14*wait);
    const x=s.x+vx*coast,y=s.y+vy*coast;
    const range=Math.hypot(p.x-x,p.y-y)||1;
    const tx=speed*(p.x-x)/range,ty=speed*(p.y-y)/range;
    const duration=Math.min(horizon,range/speed+.14);
    // Check swept bounds between samples, including the braking interval.
    let px=s.x,py=s.y,pt=0;
    for(let t=0;t<duration+interval;t+=interval){
      const dt=Math.min(t,duration),drag=-Math.expm1(-7*dt)/7;
      let age=wait+dt,nx=x+tx*dt+(vx*retained-tx)*drag;
      let ny=y+ty*dt+(vy*retained-ty)*drag;
      // Stop the sweep at this waypoint, even when the fly has momentum.
      const overshoot=dt>0&&(nx-p.x)*tx+(ny-p.y)*ty>=0;
      if(overshoot){
        age=pt+(age-pt)*Math.min(1,Math.hypot(p.x-px,p.y-py)/(Math.hypot(nx-px,ny-py)||1));
        nx=p.x;ny=p.y;
      }
      for(const car of lanes){
        if(Math.min(py,ny)>car.y+car.hy||Math.max(py,ny)<car.y-car.hy)continue;
        const x0=px-car.x-car.velocity*pt,x1=nx-car.x-car.velocity*age;
        const mid=(x0+x1)/2;
        if(Math.abs(mid-span*Math.round(mid/span))<=car.hx+Math.abs(x1-x0)/2)return false;
      }
      if(overshoot)break;
      px=nx;py=ny;pt=age;
    }
    return true;
  }
  for(let i=0;i<=maxWait/interval;i++)if(clear(i*interval))return i*interval;
  // Waiting cannot resolve every geometry (for example a route down a lane).
  // Let the collision solver and replanner handle those instead of deadlocking.
  return 0;
}
