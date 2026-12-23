// Plan in the same millimetres as dynamics.js. Test the entire swept
// footprint along each shortcut, including narrow posts and corner grazes.
function citySegmentHits(a,b,box,pad){
  let lo=0,hi=1;
  for(let i=0;i<2;i++){
    const start=(i?a.y:a.x)-box[i],delta=i?b.y-a.y:b.x-a.x;
    const r=box[i+2]+pad;
    if(!delta){
      if(Math.abs(start)>=r)return false;
    }else{
      const entry=(-r-start)/delta,exit=(r-start)/delta;
      lo=Math.max(lo,Math.min(entry,exit));
      hi=Math.min(hi,Math.max(entry,exit));
      if(lo>hi)return false;
    }
  }
  return true;
}

function createCityPlanner(){
  const spacing=2,margin=CITY_BODY_RADIUS+1.1;
  const w=2*world.halfX/spacing+1,h=2*world.halfY/spacing+1;
  const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
  // Overhangs high enough to walk underneath are not walls. A second,
  // stricter projection is only needed for vertical takeoff.
  const shorelines=[];
  // Cut raised dry docks out of the water before padding each shoreline.
  for(const lake of cityFloors.filter(f=>f.water)){
    let pieces=[[lake.x-lake.hx,lake.y-lake.hy,lake.x+lake.hx,lake.y+lake.hy]];
    for(const dock of cityFloors.filter(f=>!f.water&&f.height>lake.height)){
      const next=[];
      for(const [l,b,r,t] of pieces){
        const x0=Math.max(l,dock.x-dock.hx),x1=Math.min(r,dock.x+dock.hx);
        const y0=Math.max(b,dock.y-dock.hy),y1=Math.min(t,dock.y+dock.hy);
        if(x0>=x1||y0>=y1){next.push([l,b,r,t]);continue}
        if(x0>l)next.push([l,b,x0,t]);
        if(x1<r)next.push([x1,b,r,t]);
        if(y0>b)next.push([x0,b,x1,y0]);
        if(y1<t)next.push([x0,y1,x1,t]);
      }
      pieces=next;
    }
    for(const [l,b,r,t] of pieces)shorelines.push([(l+r)/2,(b+t)/2,(r-l)/2,(t-b)/2]);
  }
  // A route may outlive an obstruction's insertion, removal or motion.
  // Snapshot the numeric bounds, since the renderer can edit them in place.
  let snapshot=null,groundBlocks=[],blocked,revision=0;
  function refresh(){
    if(snapshot&&snapshot.length===obstacles.length&&obstacles.every((box,i)=>{
      const copy=snapshot[i];
      for(let j=0;j<6;j++)if(box[j]!==copy[j])return false;
      return true;
    }))return;
    snapshot=obstacles.map(box=>box.slice());
    groundBlocks=shorelines.concat(snapshot.filter(o=>o[5]===undefined||o[5]<CITY_BODY_HEIGHT+.4));
    blocked=null;
    revision++;
  }
  refresh();
  const clear=(a,b,pad=margin)=>!groundBlocks.some(o=>citySegmentHits(a,b,o,pad));
  const point=id=>({x:id%w*spacing-world.halfX,y:Math.floor(id/w)*spacing-world.halfY});
  function prepare(){
    if(blocked)return;
    blocked=new Uint8Array(w*h);
    for(const [x,y,rx,ry] of groundBlocks){
      const left=Math.max(0,Math.ceil((x-rx-margin+world.halfX)/spacing));
      const right=Math.min(w-1,Math.floor((x+rx+margin+world.halfX)/spacing));
      const low=Math.max(0,Math.ceil((y-ry-margin+world.halfY)/spacing));
      const high=Math.min(h-1,Math.floor((y+ry+margin+world.halfY)/spacing));
      for(let j=low;j<=high;j++)blocked.fill(1,j*w+left,j*w+right+1);
    }
  }

  // Connect an off-grid endpoint directly to a visible cell. A fly already
  // against a wall must be allowed to leave the extra planning margin.
  function nearest(p,canUse){
    const ix=Math.round((p.x+world.halfX)/spacing),iy=Math.round((p.y+world.halfY)/spacing);
    let best=-1,range=Infinity;
    for(let radius=0;radius<=22&&radius*spacing<range+spacing;radius++){
      for(let j=Math.max(0,iy-radius);j<=Math.min(h-1,iy+radius);j++){
        for(let i=Math.max(0,ix-radius);i<=Math.min(w-1,ix+radius);i++){
          if(Math.max(Math.abs(i-ix),Math.abs(j-iy))!==radius)continue;
          const id=j*w+i;
          if(blocked[id])continue;
          const q=point(id),d=distance(p,q);
          if(d<range&&canUse(q)){best=id;range=d}
        }
      }
    }
    return best;
  }

  function search(first,last){
    const parent=new Int32Array(w*h),cost=new Float64Array(w*h).fill(Infinity);
    const goal=point(last),heap=[];
    function push(id,g){
      cost[id]=g;
      const f=g+distance(point(id),goal);
      let pos=heap.length;
      while(pos>0){
        const up=(pos-1)>>1;
        if(heap[up].f<=f)break;
        heap[pos]=heap[up];pos=up;
      }
      heap[pos]={id,g,f};
    }
    function pop(){
      const head=heap[0],end=heap.pop();
      if(heap.length){
        let i=0;
        while(2*i+1<heap.length){
          let j=2*i+1;
          if(j+1<heap.length&&heap[j+1].f<heap[j].f)j++;
          if(heap[j].f>=end.f)break;
          heap[i]=heap[j];i=j;
        }
        heap[i]=end;
      }
      return head;
    }
    push(first,0);
    while(heap.length){
      const {id,g}=pop();
      if(g!==cost[id])continue;
      if(id===last){
        const path=[];
        for(let k=id;;k=parent[k]){
          path.push(point(k));
          if(k===first)return path.reverse();
        }
      }
      const col=id%w;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const next=id+dy*w+dx;
        if(col+dx<0||col+dx>=w||next<0||next>=w*h||blocked[next])continue;
        if(dx&&dy&&(blocked[id+dx]||blocked[id+dy*w]))continue;
        const total=g+spacing*(dx&&dy?Math.SQRT2:1);
        if(total>=cost[next])continue;
        parent[next]=id;push(next,total);
      }
    }
    return [];
  }

  function groundRoute(from,to){
    if(clear(from,to))return [to];
    prepare();
    const first=nearest(from,q=>clear(from,q,CITY_BODY_RADIUS));
    const occupied=!clear(to,to,CITY_BODY_RADIUS+.18);
    const last=nearest(to,q=>occupied||clear(q,to,CITY_BODY_RADIUS+.12));
    if(first<0||last<0)return [];
    const path=search(first,last);
    if(!path.length)return [];
    if(!occupied&&distance(path.at(-1),to)>.001)path.push(to);
    // The grid is conservative. Keep only bends that protect the footprint.
    let a=from,i=0;
    const result=[];
    while(i<path.length){
      let j=path.length-1;
      while(j>i&&!clear(a,path[j]))j--;
      if(!clear(a,path[j],CITY_BODY_RADIUS))return [];
      if(distance(a,path[j])>.02||j===path.length-1)result.push(path[j]);
      a=path[j];i=j+1;
    }
    return result;
  }

  function plan(s,destination){
    refresh();
    const from={x:s.x,y:s.y},to={x:destination.x,y:destination.y};
    const flying=s.mode==="fly";
    let points=[],height=0,exitHeight=null;
    if(flying){
      const {ceiling}=cityClearance(from.x,from.y,s.z);
      if(Number.isFinite(ceiling)){
        // Leave an awning horizontally before climbing above the roofs.
        prepare();
        const exit=nearest(from,q=>clear(from,q,CITY_BODY_RADIUS)&&
          !obstacles.some(o=>citySegmentHits(q,q,o,margin)));
        if(exit<0)return null;
        points.push(point(exit));
        exitHeight=Math.max(.2,Math.min(s.z+.35,ceiling-.1));
      }
      const takeoff=points.at(-1)||from;
      height=2.8; // above traffic, even at the lowest manual setpoint
      for(const o of obstacles){
        if(citySegmentHits(takeoff,to,o,margin+2))height=Math.max(height,o[4]+1.8);
      }
      points.push(to);
    }else points=cityTrafficCrossings(from,groundRoute(from,to),clear);
    if(!points.length)return null;
    const goal=points.at(-1);
    return {points,height,exitHeight,goal,mode:s.mode,adjusted:distance(goal,to)>.03,
      revision,objectCount:obstacles.length};
  }
  function needsPlan(s,trip,index){
    refresh();
    if(trip.revision===revision)return false;
    const removed=trip.objectCount>obstacles.length;
    trip.revision=revision;
    trip.objectCount=obstacles.length;
    if(trip.adjusted||removed)return true;
    let a=s;
    for(let i=index;i<trip.points.length;i++){
      const b=trip.points[i];
      if(trip.mode==="fly"){
        const z=i===0&&trip.exitHeight!==null?trip.exitHeight:trip.height;
        if(snapshot.some(o=>o[4]+1>z&&(o[5]===undefined||o[5]<z+CITY_BODY_HEIGHT)&&
           citySegmentHits(a,b,o,margin)))return true;
      }else if(!clear(a,b,CITY_BODY_RADIUS+.25))return true;
      a=b;
    }
    return false;
  }
  return {plan,clear,needsPlan};
}
