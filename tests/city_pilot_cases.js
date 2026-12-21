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

function follow(x,y,{seconds=20,adjusted=false,hz=60,mode,contacts=0}={}){
  clickPoint(x,y,mode);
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
  assert.equal(state.v,0,context);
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

// Damage must still affect real drive and eventually produce a useful stop.
ui("reset").click();
ui("target").value="grip";ui("severity").value=100;ui("duration").value=0;ui("apply").click();
clickPoint(30,-3);
for(let i=0;i<45*60&&piloting;i++)move(1/60);
assert.equal(state.distance,0);
assert.ok(!piloting&&events.some(e=>e.type==="waypoint_blocked"),"disabled drive kept retrying");
console.log("Waypoint checks complete");
