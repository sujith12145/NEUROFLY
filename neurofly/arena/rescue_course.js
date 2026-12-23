// Deterministic, fictional miniature valley. The mesh, plan and contacts use
// the same height field and obstacle records, in local simulation units.
function makeRescueCourse(){
  const start={x:-52,y:-9},target={x:52,y:11},water=.25;
  const obstacles=[];
  let seed=1937;
  function random(){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/4294967296;
  }
  const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  function ground(x,y){
    const channel=Math.abs(x-3.3*Math.sin(.14*y)-1.7*Math.cos(.23*y));
    const banks=smooth((channel-6)/11);
    const hills=1.65+.5*Math.sin(x*.19+y*.09)+.45*Math.cos(y*.3-x*.05)
      +.12*Math.sin(.8*x)*Math.cos(.57*y)+.043*Math.max(0,Math.abs(y)-17)**1.43;
    let z=-.84+banks*(hills+.84)+.39*smooth((x-12)/22);
    z=1.6+(z-1.6)*smooth((Math.hypot(x-start.x,y-start.y)-3.7)/5);
    z=2.2+(z-2.2)*smooth((Math.hypot(x-target.x,y-target.y)-4.8)/5);
    return z;
  }
  function add(kind,x,y,r,height){
    obstacles.push({kind,x,y,r,height});
  }
  // A rock fall cuts the road on the east bank.
  for(const [x,y,r,h] of [[16,5,4,9],[23,3,4.8,10],[29,8,3.9,8],
                         [25,14,3.6,7],[19,12,3,6],[27,-2,2.5,5]]){
    add("rock",x,y,r,h);
  }
  for(let i=0;i<62;i++){
    const y=-5+random()*35,x=15+random()*13+.31*y,r=.4+random()*1.35;
    add("rock",x,y,r,r*(.9+random()*1.4));
  }
  for(const [x,y] of [[44,20],[55,22],[63,13],[61,3],[49,0],[-57,2],[-42,-19]]){
    add("hut",x,y,3.5,5.3);
  }
  for(let i=0;i<470;i++){
    const x=144*random()-72,y=92*random()-46,r=1+1.35*random();
    if(ground(x,y)<water+.6||Math.abs(y-(1+20*x/104))<7||
       Math.hypot(x+52,y+9)<12||Math.hypot(x-52,y-11)<11||
       (x>8&&x<43&&y>-16&&y<18))continue;
    if(obstacles.some(o=>Math.hypot(x-o.x,y-o.y)<o.r+r+.55))continue;
    add("pine",x,y,r,r*(4.3+random()*1.7));
  }
  return {originX:700,halfX:75,halfY:48,ground,water,start,target,obstacles};
}

// Plan on a 2-unit grid. Reject entire segments against expanded footprint
// disks, including diagonals. Water is flyable but cannot support a landing.
function planRescueRoute(course,from,to,allowExit=false,radius=.8){
  const margin=3.4,h=2;
  const length=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const blocked=(a,b)=>{
    const dx=b.x-a.x,dy=b.y-a.y,dd=dx*dx+dy*dy||1;
    return course.obstacles.some(o=>{
      if(allowExit){
        // A stopped fly can be inside the planner's extra margin while
        // still physically clear. Permit only outward motion until clear.
        const x=a.x-o.x,y=a.y-o.y,dist2=x*x+y*y;
        if(dist2<(o.r+margin)**2&&dist2>(o.r+radius)**2&&
           x*dx+y*dy>=0&&(dx||dy))return false;
      }
      const t=Math.min(1,Math.max(0,((o.x-a.x)*dx+(o.y-a.y)*dy)/dd));
      return (o.x-a.x-t*dx)**2+(o.y-a.y-t*dy)**2<(o.r+margin)**2;
    });
  };
  const inside=course.obstacles.some(o=>length(o,from)<=o.r+radius);
  if(inside||(!allowExit&&blocked(from,from))||blocked(to,to))return [];
  const first={x:from.x,y:from.y,g:0,f:length(from,to),parent:null};
  const open=[first],best=new Map([[from.x+","+from.y,0]]);
  while(open.length){
    let idx=0;
    for(let i=1;i<open.length;i++)if(open[i].f<open[idx].f)idx=i;
    const p=open.splice(idx,1)[0];
    if(p.g>best.get(p.x+","+p.y))continue;
    if(length(p,to)<=h*1.5&&!blocked(p,to)){
      const path=[{...to}];
      for(let v=p;v;v=v.parent)path.push({x:v.x,y:v.y});
      path.reverse();
      const short=[path[0]];
      for(let i=0;i<path.length-1;){
        let j=path.length-1;
        while(j>i+1&&blocked(path[i],path[j]))j--;
        short.push(path[j]);i=j;
      }
      return short;
    }
    for(let dx=-h;dx<=h;dx+=h)for(let dy=-h;dy<=h;dy+=h){
      // Anchor the grid to the actual start. Repeated float additions near
      // zero can otherwise generate duplicate keys for the same cell.
      const x=from.x+h*Math.round((p.x+dx-from.x)/h),y=from.y+h*Math.round((p.y+dy-from.y)/h);
      const key=x+","+y,g=p.g+Math.hypot(dx,dy);
      if(Math.abs(x)>course.halfX-margin||Math.abs(y)>course.halfY-margin||
         g>=(best.get(key)??Infinity))continue;
      const v={x,y,g,parent:p};
      if(blocked(p,v))continue;
      best.set(key,g);
      v.f=g+length(v,to);
      open.push(v);
    }
  }
  return [];
}
