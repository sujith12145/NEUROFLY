// Stabilized forward-looking depth cameras for the miniature valley. Both
// eyes sample the same terrain and solid envelopes as the contact model.
// Depth is optical-axis distance, not a segmentation mask or an RGB model.
function createFlightVision(course){
  const width=64,height=36,focal=34,horizon=12,far=32,baseline=1.2,hz=8;
  const pixels=width*height;
  const summary={frames:0,time_s:0,detections:0,firstDetection:null,nearest:null,
    points:0,baseline,hz,width,height};
  const known=course.obstacles.map(o=>({...o}));
  const eyes=[-baseline/2,baseline/2].map(offset=>({
    offset,depth:new Float32Array(pixels),reference:new Float32Array(pixels),
    rgba:new Uint8ClampedArray(4*pixels)
  }));
  let previous=null,next=0;

  // One-unit height samples avoid calling the procedural terrain function
  // for every pixel on every frame. Each ray marches from near to far.
  const nx=2*course.halfX+1,ny=2*course.halfY+1;
  const grid=new Float32Array(nx*ny);
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    grid[x+nx*y]=Math.max(course.water,course.ground(x-course.halfX,y-course.halfY));
  }
  function terrain(depth,pose){
    depth.fill(far);
    const {x,y,z,c,s}=pose;
    for(let col=0;col<width;col++){
      const u=(col+.5-width/2)/focal,dx=c+s*u,dy=s-c*u;
      let row=height-1;
      for(let t=.5;t<far&&row>=0;t+=.75){
        const ix=Math.round(x+t*dx)+course.halfX,iy=Math.round(y+t*dy)+course.halfY;
        if(ix<0||iy<0||ix>=nx||iy>=ny)break;
        const top=horizon+(z-grid[ix+nx*iy])*focal/t;
        while(row+.5>=top&&row>=0)depth[col+width*row--]=t;
      }
    }
  }
  // Ray vs vertical cylinders. Intersect the horizontal and altitude
  // intervals, including the top cap, then retain only the nearest surface.
  function solids(depth,pose,obstacles){
    const {x,y,z,c,s}=pose;
    for(const o of obstacles){
      const dx=o.x-x,dy=o.y-y,r=o.r;
      const a=dx*c+dy*s,b=dx*s-dy*c;
      if(a+r<.2||a-r>far||Math.abs(b)>a+2*r)continue;
      const base=course.ground(o.x,o.y)-z,top=base+o.height;
      const rr=a*a+b*b-r*r;
      for(let col=0;col<width;col++){
        const u=(col+.5-width/2)/focal,n=1+u*u,dot=a+b*u;
        const disc=dot*dot-n*rr;
        if(disc<0)continue;
        const root=Math.sqrt(disc),near=Math.max(.2,(dot-root)/n),end=Math.min(far,(dot+root)/n);
        if(end<near)continue;
        for(let row=0,i=col;row<height;row++,i+=width){
          if(depth[i]<=near)continue;
          const slope=(horizon-row-.5)/focal;
          const start=Math.max(near,(slope<0?top:base)/slope);
          if(start<=Math.min(end,(slope<0?base:top)/slope)&&start<depth[i])depth[i]=start;
        }
      }
    }
  }
  function render(eye,pose,expected,world){
    const {depth,reference,rgba}=eye;
    terrain(depth,pose);
    if(expected.x===pose.x&&expected.y===pose.y)reference.set(depth);
    else terrain(reference,expected);
    solids(reference,expected,known);
    solids(depth,pose,world);
    // False colour for the operator. The detector uses the float images.
    for(let i=0;i<pixels;i++){
      const v=1-depth[i]/far;
      rgba[4*i]=12+245*v*v;
      rgba[4*i+1]=25+207*Math.sin(v*2.35);
      rgba[4*i+2]=44+175*Math.sin(v*3.5);
      rgba[4*i+3]=255;
    }
  }

  // Infer a collision disk from the visible front outline. Linear least
  // squares on centered [forward, lateral] points fits x²+y²=2ax+2by+c.
  function fit(points){
    if(points.length<5)return null;
    const mean=k=>points.reduce((total,p)=>total+p[k],0)/points.length;
    const mx=mean("x"),my=mean("y");
    let xx=0,xy=0,yy=0,xz=0,yz=0;
    for(const p of points){
      const x=p.x-mx,y=p.y-my,z=(x*x+y*y)/2;
      xx+=x*x;xy+=x*y;yy+=y*y;xz+=x*z;yz+=y*z;
    }
    const det=xx*yy-xy*xy;
    if(det<.001)return null;
    const x=mx+(xz*yy-yz*xy)/det,y=my+(yz*xx-xz*xy)/det;
    const radii=points.map(p=>Math.hypot(p.x-x,p.y-y));
    const r=radii.reduce((a,b)=>a+b,0)/points.length;
    if(x<mx||r<.4||r>14||radii.some(d=>Math.abs(d-r)>.35))return null;
    return {x,y,r};
  }
  // Only images, camera calibration and estimated pose enter this stage.
  // An unexplained near return must occur at corresponding pixels in
  // both eyes and persist in a second exposure before updating the map.
  function detect(left,right,pose){
    const runs=[];
    let points=[],top=-Infinity,count=0;
    for(let col=0;col<width;col++){
      let front=far,support=0;
      for(let row=0,i=col;row<height;row++,i+=width){
        const d=left.depth[i];
        if(d>23||d+1.2>=left.reference[i])continue;
        const match=Math.round(col-baseline*focal/d);
        if(match<0)continue;
        const k=match+width*row;
        if(Math.abs(right.depth[k]-d)>.8||right.depth[k]+1.2>=right.reference[k])continue;
        support++;count++;
        front=Math.min(front,d);
        top=Math.max(top,pose.z+(horizon-row-.5)*d/focal);
      }
      if(support>=2)points.push({x:front,y:left.offset+(col+.5-width/2)*front/focal});
      if(!support||col===width-1){
        if(points.length>=5)runs.push({points,top});
        points=[];top=-Infinity;
      }
    }
    summary.points=count;
    summary.nearest=null;
    for(const run of runs.sort((a,b)=>b.points.length-a.points.length)){
      const disk=fit(run.points);
      if(!disk)continue;
      const x=pose.x+pose.c*disk.x+pose.s*disk.y,y=pose.y+pose.s*disk.x-pose.c*disk.y;
      const height=run.top-course.ground(x,y)+.6;
      if(height<1||known.some(o=>Math.hypot(x-o.x,y-o.y)<Math.max(.8,.5*o.r)))continue;
      summary.nearest=Math.hypot(disk.x,disk.y)-disk.r;
      return {x,y,r:disk.r+.25,height,kind:"depth return"};
    }
    return null;
  }
  function capture(state,world,nav=state){
    if(state.t+1e-9<next)return null;
    next+=1/hz;
    summary.frames++;summary.time_s=state.t;
    const c=Math.cos(state.heading),s=Math.sin(state.heading),z=state.z+.8;
    for(const eye of eyes){
      const eyePose=p=>({x:p.x+s*eye.offset,y:p.y-c*eye.offset,c,s,z});
      render(eye,eyePose(state),eyePose(nav),world);
    }
    const obstacle=detect(eyes[0],eyes[1],{x:nav.x,y:nav.y,c,s,z});
    const last=previous;
    previous=obstacle;
    if(!obstacle||!last||Math.hypot(obstacle.x-last.x,obstacle.y-last.y)>1)return null;
    known.push(obstacle);
    summary.detections++;
    if(summary.firstDetection===null)summary.firstDetection=state.t;
    previous=null;
    return {type:"vision_detection",time_s:state.t,range:summary.nearest,obstacle};
  }
  function onRoute(state,nav,obstacle,radius){
    let a=nav;
    for(let i=state.index;i<state.path.length;i++){
      const b=state.path[i],x=b.x-a.x,y=b.y-a.y;
      const along=((obstacle.x-a.x)*x+(obstacle.y-a.y)*y)/(x*x+y*y||1);
      const t=Math.max(0,Math.min(1,along));
      if(Math.hypot(a.x+t*x-obstacle.x,a.y+t*y-obstacle.y)<obstacle.r+radius+1)return true;
      a=b;
    }
    return false;
  }
  return {width,height,left:eyes[0].rgba,right:eyes[1].rgba,summary,known,capture,onRoute};
}
