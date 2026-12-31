// Keep Three's geometry, map generation, traffic, controller and dynamics intact.
// Only replace the browser's display surfaces. scripts/verify_city.py tests WebGL.
const assert=require("node:assert/strict"),THREE=require("./three.min.js");
const noop=()=>{},addEventListener=noop,requestAnimationFrame=noop,setTimeout=noop;
const innerWidth=1200,innerHeight=800,devicePixelRatio=1,location={hash:""};
const Path2D=class {},Option=class {};
const widgets=new Map(),defaults={pace:70,wind:0,height:4,zoom:100,severity:50,duration:0,weather:"Clear"};
const mockCanvas=new Proxy({}, {get:()=>()=>({addColorStop:noop})});
function widget(id){
  const value=String(defaults[id]??"");
  return {id,value,defaultValue:value,selectedIndex:0,width:660,height:440,style:{setProperty:noop},
    append:noop,add:noop,addEventListener:noop,close:noop,setAttribute:noop,replaceChildren:noop,classList:{toggle:noop},
    click(){this.onclick()},getContext:()=>mockCanvas,getBoundingClientRect:()=>({left:0,top:0,width:660,height:440})};
}
const document={
  addEventListener:noop,createElement:widget,createElementNS:widget,querySelectorAll:()=>[],
  body:{classList:{toggle:noop,contains:()=>false}},
  getElementById(id){if(!widgets.has(id))widgets.set(id,widget(id));return widgets.get(id)}
};
THREE.WebGLRenderer=class {
  domElement=widget("canvas");shadowMap={};capabilities={getMaxAnisotropy:()=>1};
  setSize(){} setPixelRatio(){}
};
THREE.TextureLoader=class {load(){return new THREE.Texture()}};

/*ARENA_APPLICATION*/

// Inspect the real instanced meshes. A wheel turned onto the vertical axis
// can look correct from above but leave a visible gap below the car.
{
  const fleet=scene.getObjectByName("Street life");
  const body=fleet.getObjectByName("Enamel bodies");
  const batches=["Road wheels","Distant road wheels"].map(name=>fleet.getObjectByName(name));
  const at=(mesh,i)=>{const m=new THREE.Matrix4();mesh.getMatrixAt(i,m);return m.elements};
  function capture(time){
    streetLife.update(time,{x:0,y:0});
    const tires=[];
    for(const mesh of batches){
      const vertices=mesh.geometry.attributes.position;
      for(let i=0;i<mesh.count;i++){
        const m=at(mesh,i);
        let bottom=Infinity;
        for(let k=0;k<vertices.count;k++){
          bottom=Math.min(bottom,m[14]+m[2]*vertices.getX(k)+m[6]*vertices.getY(k)+m[10]*vertices.getZ(k));
        }
        assert.ok(bottom>=-1e-6&&bottom<.0051,"tread must contact the street at each LOD");
        assert.ok(Math.abs(m[5])>.999,"wheel axle must run across the car");
        tires.push(m);
      }
    }
    assert.equal(tires.length,4*body.count);
    assert.equal(fleet.getObjectByName("Wheel arches").count,tires.length);
    for(const mesh of fleet.children.filter(o=>o.isInstancedMesh))
      assert.ok(mesh.count<=mesh.instanceMatrix.count,"capacity exceeded for "+mesh.name);
    return tires;
  }
  for(const quality of ["low","balanced","high"]){
    streetLife.setQuality(quality);
    const first=capture(0),later=capture(.021);
    assert.deepEqual(later,capture(.021),"paused wheel positions changed");
    const directions=new Set();
    for(const m of first){
      const next=later.find(p=>Math.abs(m[13]-p[13])<1e-5&&Math.abs(m[12]-p[12])<.25);
      if(!next)continue; // A vehicle may leave the draw radius.
      const travel=next[12]-m[12];
      directions.add(Math.sign(travel));
      const spin=Math.atan2(-next[2],next[0]);
      assert.ok(Math.abs(spin*next[14]-travel)<.00004,"incorrect rolling direction or radius");
    }
    assert.deepEqual(directions,new Set([-1,0,1]),"both lanes and parked cars should be visible");
    assert.deepEqual(capture(0),first,"reset must restore the wheel pose");
  }
  streetLife.setQuality("balanced");
  const unit=streetLife.vehicleBounds(0).findIndex(o=>o[0]===-51&&o[1]===-6.9);
  assert.ok(unit>=0);
  const [x,y]=streetLife.vehicleBounds(1)[unit];
  streetLife.update(1,{x,y},unit);
  const van=fleet.getObjectByName("Rescue 07");
  assert.ok(van.visible&&van.position.x===x&&van.position.y===y);
  assert.equal(fleet.getObjectByName("Tinted glass").count,body.count-1);
  streetLife.update(1,{x:x+200,y},unit);
  assert.ok(!van.visible,"out-of-range van remained on the street without its wheels");
  streetLife.update(1,{x,y});
  assert.equal(fleet.getObjectByName("Tinted glass").count,body.count);
  assert.ok(!van.visible);
}

function clickPoint(x,y,mode){
  const bounds=ui("atlas").getBoundingClientRect();
  ui("atlas").onclick({
    clientX:bounds.left+(1+x/world.halfX)*bounds.width/2,
    clientY:bounds.top+(1-y/world.halfY)*bounds.height/2
  });
  if(mode){
    const previous=state.mode;
    ui("tripMode").value=mode;
    ui("tripMode").onchange();
    assert.equal(state.mode,previous,"a route preview changed locomotion");
  }
  assert.ok(!ui("pilot").disabled,"valid map selection should enable Go");
  ui("pilot").click();
  assert.ok(piloting,"pilot did not start");
  if(mode)assert.equal(state.mode,mode);
}

function follow(x,y,{seconds=20,adjusted=false,hz=60,mode,contacts=0,marker=null}={}){
  clickPoint(marker?.x??x,marker?.y??y,mode);
  if(marker)assert.equal(waypoint.landmark,marker.type);
  const hits=state.collisions;
  let peak=0;
  for(let tick=0;tick<seconds*hz&&piloting;tick++){
    const from={x:state.x,y:state.y};
    move(1/hz);
    assert.ok(Math.hypot(state.x-from.x,state.y-from.y)<1,
      `unexpected position jump heading to ${x},${y} after ${elapsed}s near ${from.x},${from.y}`);
    const surface=cityClearance(state.x,state.y,state.z);
    assert.ok(!surface.wall&&state.z>=surface.floor,"body passed through city geometry");
    peak=Math.max(peak,state.z);
  }
  const context=JSON.stringify({x,y,mode:state.mode,time:elapsed,last:events.at(-1)});
  const arrival=events.find(e=>e.type==="waypoint_arrived");
  assert.ok(arrival&&!piloting,context);
  assert.equal(arrival.adjusted,adjusted,context);
  const goal=adjusted?arrival.goal:{x,y};
  assert.ok(Math.hypot(state.x-goal.x,state.y-goal.y)<1,context);
  // Arrival releases the pilot. During the final integration interval a
  // hovering fly starts to drift with the wind just like manual flight.
  const drift=state.mode==="fly"?Math.abs(+ui("wind").value)*(1-Math.exp(-5/hz)):0;
  assert.ok(Math.abs(state.v-drift)<1e-8,context);
  assert.equal(state.collisions,hits+contacts,context);
  return peak;
}

// The direct segment crosses a Financial District tower. A straight-line
// pilot stops at x=123.83 here even without a single other road user.
function atTower(){
  ui("reset").click();
  Object.assign(state,{x:113,y:114});
}
assert.ok(cityClearance(130,114,0).wall);
for(const mode of ["walk","run","fly"]){
  atTower();
  const peak=follow(144,114,{mode});
  if(mode==="fly"){
    assert.ok(peak>26,"failed to climb above rooftop equipment");
    assert.equal(state.desiredHeight,4,"pilot replaced manual altitude");
  }else{
    assert.equal(peak,0);
    assert.ok(state.distance>31,"expected a ground detour");
  }
}
// Approach the same obstacle under manual drive, then ask for help.
atTower();
for(let i=0;i<120;i++)move(1/60);
assert.ok(state.contact&&state.collisions===1);
follow(144,114);

atTower();
follow(130,114,{adjusted:true});
const miss=Math.hypot(state.x-130,state.y-114);
assert.ok(miss>4&&miss<10,"building click should resolve to nearby open ground");

// Real lanes, parked cars and a shop row between start and destination.
ui("reset").click();
follow(-8,44,{seconds:70});

// With the actual city traffic clock at zero, reach every other district
// in all three modes without contact. Include the waterfront and park.
for(const mode of ["walk","run","fly"])for(const site of sites.slice(1)){
  ui("reset").click();setMode(mode);
  follow(site.x,site.y,{seconds:90,hz:90});
}

// Start just outside a moving bumper. It reaches the fly in one frame,
// forcing contact, lateral recovery and another plan to the same goal.
ui("reset").click();
const vehicle=streetLife.vehicleBounds(0).find(o=>o[1]===6.9&&o[0]<-25&&o[0]>-85);
Object.assign(state,{x:vehicle[0]-vehicle[2]-CITY_BODY_RADIUS-.01,y:vehicle[1]-.3});
follow(state.x,0,{contacts:1,hz:90});
assert.ok(events.some(e=>e.type==="city_plan"&&e.reason==="traffic"));

// Changing locomotion during a trip should keep its destination and
// recompute the route instead of following obsolete ground corners.
atTower();
clickPoint(144,114);
for(let i=0;i<30;i++)move(1/60);
setMode("fly");
for(let i=0;i<1200&&piloting;i++)move(1/60);
assert.ok(events.some(e=>e.type==="city_plan"&&e.reason==="mode"&&e.mode==="fly"));
assert.ok(events.some(e=>e.type==="waypoint_arrived")&&state.collisions===0);

atTower();
clickPoint(144,114);
move(1/60);
keys.add("a");move(1/60);keys.clear();
assert.ok(!piloting,"manual steering did not take control");

// A fruit destination needs touchdown. Descending from the obstacle clearance
// altitude must not put the pilot back into a climb, even with a crosswind.
for(let i=0;i<foodStops.length;i++){
  ui("reset").click();
  ui("tripMode").value="fly";ui("tripMode").onchange();
  ui("wind").value=i%2?5:0;
  ui("food").value=String(i);ui("food").onchange();
  ui("pilot").click();
  for(let tick=0;tick<60*55&&piloting;tick++)move(1/60);
  assert.ok(!piloting&&events.some(e=>e.type==="waypoint_arrived"));
  assert.equal(state.mode,"walk");
  assert.ok(Math.hypot(state.x-foodStops[i].x,state.y-foodStops[i].y)<1);
  assert.ok(state.z<=citySurfaceAt(state.x,state.y,state.z)+.01);
}

// Inject a roadblock through the same button as the live demo. It should
// enter all three representations and remain removable after arrival.
const originalCount=obstacles.length;
for(const mode of ["walk","run","fly"]){
  ui("reset").click();
  clickPoint(62,-3,mode);
  for(let i=0;i<60;i++)move(1/60);
  assert.ok(!ui("roadblock").hidden);
  ui("roadblock").click();
  assert.equal(events.at(-1).type,"city_roadblock_added");
  const block=events.at(-1).bounds;
  const gap=Math.hypot(block[0]-state.x,block[1]-state.y);
  assert.ok(gap>=12&&gap<=20.001);
  assert.ok(cityClearance(block[0],block[1],0).wall);
  const model=scene.getObjectByName("City roadblock");
  assert.ok(model.visible&&model.position.x===block[0]&&model.position.y===block[1]);
  drawMap(true);drawMap(false);
  for(let i=0;i<60*25&&piloting;i++)move(1/60);
  assert.ok(events.some(e=>e.type==="city_plan"&&e.reason==="obstacle"));
  assert.ok(events.some(e=>e.type==="waypoint_arrived"&&!e.adjusted));
  assert.equal(state.collisions,0);
  assert.ok(!ui("roadblock").hidden);
  // A subsequent, unrelated scenario prop must survive removal.
  const other=[28,-48,4,4,22];
  obstacles.push(other);
  ui("roadblock").click();
  assert.equal(events.at(-1).type,"city_roadblock_removed");
  assert.ok(!model.visible&&ui("roadblock").hidden);
  assert.equal(obstacles.pop(),other);
  assert.equal(obstacles.length,originalCount);
}
ui("reset").click();
clickPoint(10,1,"walk");
ui("roadblock").click();
assert.equal(obstacles.length,originalCount+1);
ui("reset").click();
assert.equal(obstacles.length,originalCount);
clickPoint(-6,-3,"walk");
ui("roadblock").click();
assert.equal(obstacles.length,originalCount,"a short trip must keep its destination clear");
ui("reset").click();

// Add an unmapped block to the road one second after departure. Previously
// the cached grid chose the same blocked segment on all five attempts.
for(const mode of ["walk","run","fly"]){
  ui("reset").click();
  clickPoint(62,-3,mode);
  for(let i=0;i<60;i++)move(1/60);
  const block=[28,-3,4,4,22];
  obstacles.push(block);
  let high=0;
  for(let i=0;i<60*25&&piloting;i++){
    move(1/60);
    high=Math.max(high,state.z);
    assert.ok(state.z>=block[4]||!inside(block,state.x,state.y));
  }
  assert.ok(events.some(e=>e.type==="city_plan"&&e.reason==="obstacle"));
  assert.ok(events.some(e=>e.type==="waypoint_arrived"&&!e.adjusted));
  assert.equal(state.collisions,0);
  if(mode==="fly")assert.ok(high>22);
  obstacles.pop();
}
// Editing an existing bound in place and then clearing the road should
// invalidate the appropriate plan in both directions.
ui("reset").click();
const debris=[28,-48,4,4,22];
obstacles.push(debris);
clickPoint(62,-3);
debris[1]=-3;
for(let i=0;i<12;i++)move(1/60);
assert.ok(cityPilot.trip.points.length>1);
obstacles.pop();
move(1/60);
assert.equal(cityPilot.trip.points.length,1);

// The same learned steering must account for reduced thrust in wind. Keep
// the loss active, check the terminal approach, then require a timed recovery.
for(const wind of [-4,4]){
  ui("reset").click();
  ui("target").value="LWing";ui("severity").value=45;ui("duration").value=0;ui("apply").click();
  ui("wind").value=wind;
  follow(193,84,{mode:"fly",seconds:45});
  assert.equal(faults.LWing,.45);
  assert.ok(events.some(e=>e.type==="city_compensation"&&e.authority===.775));
}
ui("reset").click();
ui("target").value="grip";ui("severity").value=100;ui("duration").value=10;ui("apply").click();
follow(30,-3,{seconds:25});
assert.ok(events.some(e=>e.type==="city_drive_loss"));
assert.ok(events.some(e=>e.type==="city_plan"&&e.reason==="drive_restored"&&e.time_s>=10));

// Permanent actuator loss must stop instead of repeating an identical plan.
ui("reset").click();
ui("target").value="grip";ui("severity").value=100;ui("duration").value=0;ui("apply").click();
clickPoint(30,-3);
for(let i=0;i<45*60&&piloting;i++)move(1/60);
assert.equal(state.distance,0);
assert.ok(!piloting&&events.some(e=>e.type==="waypoint_blocked"),"disabled drive kept retrying");
assert.equal(events.filter(e=>e.type==="city_plan").length,1);
assert.ok(cityPilot.issue.includes("traction"));
// Test paths against the actual contact map and the overhead clearances,
// including the two low approaches where a solid footprint would be incorrect.
ui("reset").click();
assert.equal(new Set(landmarks.map(s=>s.type)).size,10);
for(const site of landmarks){
  const goal=landmarkArrival(site);
  const place=cityClearance(goal.x,goal.y,0);
  assert.ok(!place.wall&&!place.water,site.name+" approach blocked");
  for(const mode of ["walk","run","fly"]){
    ui("reset").click();
    follow(goal.x,goal.y,{seconds:120,mode,marker:site});
  }
}
for(const type of ["courtyard","bridge"]){
  const {x,y}=landmarks.find(l=>l.type===type);
  ui("reset").click();
  Object.assign(state,{x,y:y-29,heading:Math.PI/2});
  // Walk beyond the bridge, clear of its clickable approach marker.
  follow(x,y+(type==="bridge"?15:0),{mode:"walk",seconds:16});
  const gate=y-(type==="courtyard"?13:0);
  const under=cityClearance(x,gate,.2);
  assert.ok(!under.wall&&under.ceiling>4&&Number.isFinite(under.ceiling));
  assert.ok(cityClearance(x,gate,under.ceiling+.2).wall);
}
const arcade=landmarks.find(l=>l.type==="arcade");
for(const y of new Set(streetLife.vehicleBounds(0).map(o=>o[1]))){
  if(y>0)continue;
  for(let dx=-40;dx<=40;dx++)for(const edge of [-1.1,0,1.1]){
    const s=cityClearance(arcade.x+dx,y+edge,0);
    assert.ok(!s.water&&!s.wall&&s.floor===0,"river traffic lane is obstructed");
  }
}
assert.ok(cityClearance(arcade.x,arcade.y,4).wall);
for(let i=0;i<6;i++){
  const x=arcade.x+(i-2.5)*11.6;
  const gap=cityClearance(x,arcade.y,4);
  assert.ok(gap.water&&!gap.wall&&gap.ceiling>7.5);
  assert.ok(cityClearance(x,arcade.y,10).wall);
}
console.log("Waypoint checks complete");
