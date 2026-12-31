// A single removable obstacle shared by the renderer, route planner and physics.
function createCityBarrier(){
  const button=ui("roadblock"),height=6,depth=.55;
  let block=null,model=null,pressed;

  function createModel(){
    const group=new T.Group();
    group.name="City roadblock";
    const map=paintedTexture(512,128,(ctx,w,h)=>{
      ctx.fillStyle="#202832";ctx.fillRect(0,0,w,h);
      ctx.fillStyle="#ffae35";ctx.transform(1,0,-.65,1,0,0);
      for(let x=0;x<w+h;x+=128)ctx.fillRect(x,0,64,h);
    });
    const stripe=mat(0xffffff,{map,emissiveMap:map,emissive:0x433522});
    const beacon=mat(0xff7721,{emissive:0xff4105,emissiveIntensity:1.5});
    function part(material,x,z,w,d,h){
      const mesh=new T.Mesh(cube,material);
      mesh.position.set(x,0,z);mesh.scale.set(w,d,h);
      mesh.castShadow=mesh.receiveShadow=true;
      group.add(mesh);
    }
    // Scale the local X axis to the available street width on placement.
    part(concrete,0,.38,1,2*depth,.76);
    part(metal,0,3.05,.94,.36,4.6);
    for(const side of [-1,1]){
      part(black,.45*side,3.12,.08,.55,5.0);
      part(beacon,.45*side,5.81,.065,.34,.38);
    }
    for(const z of [1.5,4.55])part(stripe,0,z,1,.62,1.18);
    scene.add(group);
    return group;
  }

  function placement(){
    // Follow the actual polyline, including bends. Never place the test
    // obstacle underneath the fly, on a destination or across a traffic lane.
    const {points,goal}=cityPilot.trip;
    const lanes=streetLife.vehicleBounds(elapsed);
    let from=state,travelled=0;
    for(let i=cityPilot.index;i<points.length&&travelled<=20;i++){
      const to=points[i],dx=to.x-from.x,dy=to.y-from.y,length=Math.hypot(dx,dy);
      const vertical=Math.abs(dx)>Math.abs(dy);
      for(let ahead=20;ahead>=12&&ahead>travelled;ahead--){
        if(ahead>travelled+length)continue;
        const t=(ahead-travelled)/length,x=from.x+t*dx,y=from.y+t*dy;
        if(Math.hypot(x-state.x,y-state.y)<11||
           Math.hypot(x-goal.x,y-goal.y)<5||Math.hypot(x-waypoint.x,y-waypoint.y)<5)continue;
        const surface=cityClearance(x,y,0);
        if(surface.wall||surface.water)continue;
        for(const radius of [2.6,1.6]){
          const a=vertical?depth:radius,b=vertical?radius:depth;
          if(Math.abs(x)+a>=world.halfX||Math.abs(y)+b>=world.halfY)continue;
          if(lanes.some(o=>Math.abs(o[1]-y)<o[3]+b+.1))continue;
          if(obstacles.some(o=>Math.abs(x-o[0])<a+o[2]+.1&&Math.abs(y-o[1])<b+o[3]+.1))continue;
          if(cityFloors.some(f=>Math.abs(f.x-x)<f.hx+a&&Math.abs(f.y-y)<f.hy+b&&
            (f.water||f.height>surface.floor)))continue;
          if(![-1,1].every(s=>[-1,1].every(d=>
            cityClearance(x+s*a,y+d*b,0).floor===surface.floor)))continue;
          return [x,y,a,b,surface.floor+height];
        }
      }
      travelled+=length;from=to;
    }
    return null;
  }

  function sync(){
    button.hidden=rescue.enabled||(!piloting&&!block);
    if(pressed!==!!block){
      pressed=!!block;
      button.textContent=pressed?"Remove obstacle":"Add obstacle ahead";
      button.setAttribute("aria-pressed",String(pressed));
    }
  }
  function clear(){
    if(block){
      const index=obstacles.indexOf(block);
      if(index>=0)obstacles.splice(index,1);
      model.visible=false;
      block=null;
    }
    sync();
  }
  function toggle(){
    if(rescue.enabled)return;
    if(block){
      logEvent("city_roadblock_removed",{bounds:block});
      clear();
      if(!piloting&&waypoint)previewTrip();
      showNotice("Obstacle removed");
      return;
    }
    if(!piloting||!cityPilot.trip)return;
    const next=placement();
    if(!next){showNotice("No clear space ahead · Try a longer open stretch");return}
    const [x,y,a,b,top]=next;
    if(!model)model=createModel();
    model.position.set(x,y,top-height);
    model.rotation.z=a<b?Math.PI/2:0;
    model.scale.x=2*Math.max(a,b);
    model.visible=true;
    block=next;
    obstacles.push(block);
    logEvent("city_roadblock_added",{bounds:block});
    showNotice("Obstacle placed ahead");
    sync();
  }
  // The map is already in world coordinates. Keep the marker legible at
  // both minimap and full-city scales, with the exact footprint inside.
  function draw(ctx){
    if(!block)return;
    const [x,y,a,b]=block,scale=Math.abs(ctx.getTransform().a)||1;
    ctx.save();
    ctx.fillStyle="#ff7328";ctx.fillRect(x-a,y-b,2*a,2*b);
    ctx.strokeStyle="#ff8b41";ctx.lineWidth=2/scale;
    ctx.beginPath();ctx.arc(x,y,Math.max(6/scale,Math.max(a,b)+.5),0,2*Math.PI);ctx.stroke();
    ctx.restore();
  }
  // Other workspaces may borrow the streets while a city trip is paused.
  // Put the exact same obstacle back before the pilot's next integration.
  function suspend(){
    if(!block)return ()=>{};
    const index=obstacles.indexOf(block);
    if(index<0)return ()=>{};
    obstacles.splice(index,1);model.visible=false;
    return ()=>{obstacles.splice(index,0,block);model.visible=true};
  }
  return {toggle,clear,sync,draw,suspend};
}
