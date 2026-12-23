"""Camera geometry, observation gating and the bundled airframe demos."""
import pytest

from scripts.validate_delivery import NODE, run_node


pytestmark = pytest.mark.skipif(NODE is None, reason="Offline vision checks require Node.js")


def check(case):
    run_node("""
const assert=require("node:assert/strict");
const course=makeRescueCourse();
const config={...settings,seed:7,adapt:true,delivery:true,vision:true,gps:true,
  gpsBlackout:{start_s:6,duration_s:4},compensate:true};
function launch(options){
  const cfg={...config,...options};
  const f=createRescueFlight(course,missionBrain(payload,cfg),cfg);
  f.launch();
  return f;
}
""" + case)


def test_depth_occlusion_baseline_and_temporal_confirmation():
    check("""
// No hazard flags, event data or semantic labels. The smaller cylinder
// is completely hidden from both eyes by the nearer solid.
const near={x:8,y:0,r:3,height:11},far={x:14,y:0,r:1.8,height:7};
const flat={halfX:25,halfY:20,water:0,ground:()=>0,obstacles:[near]};
const pose={x:0,y:0,z:3,t:0,heading:0};
const blocked=createFlightVision(flat);
blocked.capture(pose,[near]);
const original=[blocked.left.slice(),blocked.right.slice()];
for(const t of [.125,.25,.375]){
  assert.equal(blocked.capture({...pose,t},[far,near]),null);
  assert.deepEqual([blocked.left,blocked.right],original);
}
assert.equal(blocked.summary.detections,0);
const eyes=createFlightVision({...flat,obstacles:[]});
for(const t of [0,.125])assert.equal(eyes.capture({...pose,t,heading:Math.PI},[far]),null);
assert.equal(eyes.summary.points,0);
// One frame, a dropout and a repeated read of the same exposure cannot
// promote an unconfirmed image into a navigation obstacle.
assert.equal(eyes.capture({...pose,t:.25},[far]),null);
assert.ok(eyes.summary.points>0);
assert.notDeepEqual(eyes.left,eyes.right);
assert.equal(eyes.left.length,eyes.width*eyes.height*4);
assert.equal(eyes.capture({...pose,t:.27},[far]),null);
assert.equal(eyes.capture({...pose,t:.375},[]),null);
assert.equal(eyes.capture({...pose,t:.5},[far]),null);
const hit=eyes.capture({...pose,t:.625},[far]);
assert.equal(hit.time_s,.625);
assert.ok(Math.abs(hit.range-(far.x-far.r))<.2);
assert.ok(Math.hypot(hit.obstacle.x-far.x,hit.obstacle.y-far.y)<.2);
assert.ok(hit.obstacle.r>=far.r);
assert.equal(eyes.capture({...pose,t:.75},[far]),null);
assert.equal(eyes.summary.detections,1);
""")


def test_sensor_ablation_and_clear_route():
    check("""
const clear=launch({rotors:4,rockfall:false});
clear.advance(55,input);
assert.equal(clear.s.phase,"returned");
assert.equal(clear.s.vision.detections,0);
assert.ok(!clear.s.events.some(e=>e.type==="vision_detection"));
// A known rock can still require a momentum-based brake on the return
// path. No extra plan should be attributed to an unseen outbound slide.
assert.equal(clear.s.events.filter(e=>e.type==="plan"&&!e.inbound).length,1);
assert.equal(clear.s.replans,clear.s.events.filter(e=>
  e.type==="decision"&&e.text==="Predicted contact · braking").length);
// The rock still exists for collision checks. Suppressing the camera
// prevents the event or an omniscient stopping check from warning us.
const blind=launch({rotors:4});
blind.eyes.capture=()=>null;
blind.advance(10,input);
assert.ok(blind.s.hazard);
assert.equal(blind.s.vision.detections,0);
assert.equal(blind.s.replans,0);
assert.equal(blind.s.reason,"Contact with rock");
assert.equal(blind.s.droppedAt,null);
""")


def test_all_airframes_detect_then_replan_through_blackout_and_drive_loss():
    check("""
for(const frame of [{rotors:4},{rotors:6},{flapping:true},{plane:true}]){
  const flight=launch(frame),s=flight.s;
  const failure=frame.rotors?{M2:frame.rotors===6?.55:.30}:{LWing:frame.plane?.25:.35};
  for(let i=0;i<900&&flight.active();i++){
    flight.advance(.1,{...input,faults:s.t>=6?failure:{}});
  }
  const hit=s.events.find(e=>e.type==="vision_detection");
  assert.ok(hit&&hit.time_s>=s.hazard.time_s+1/s.vision.hz);
  assert.ok(hit.range>0&&s.vision.detections===1);
  assert.equal(s.vision.firstDetection,hit.time_s);
  assert.ok(s.events.some(e=>e.type==="plan"&&e.time_s>=hit.time_s&&!e.inbound));
  if(!frame.plane)assert.ok(s.events.some(e=>e.phase==="braking"&&e.time_s===hit.time_s));
  assert.ok(s.trace.some(t=>t.gps.mode==="dead_reckoning"&&t.gps.age_s>3));
  assert.ok(s.trace.some(t=>t.time_s>10&&t.gps.mode==="gps"));
  assert.ok(s.trace.some(t=>t.time_s>6&&(t.wings||t.motors).some(a=>a.health<.9)));
  assert.ok(s.trace.every(t=>t.vision.time_s<=t.time_s));
  assert.equal(s.phase,"returned",JSON.stringify({frame,reason:s.reason}));
  assert.ok(s.minGap>0&&s.replans>=1&&s.payload==="delivered"&&s.droppedAt);
}
""")
