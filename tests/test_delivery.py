"""Production offline delivery, obstacle response and controlled lesion trials."""
import pytest

from scripts.validate_delivery import NODE, run_node


pytestmark = pytest.mark.skipif(NODE is None, reason="Delivery tests require Node.js")


def check(script):
    run_node("""
const assert=require("node:assert/strict");
const course=makeRescueCourse(),config={...settings,seed:7};
function launch(options={}){
  const cfg={...config,loss:0,...options,delivery:true};
  const f=createRescueFlight(course,missionBrain(payload,cfg),cfg);
  f.launch();
  return f;
}
""" + script)


def test_paired_masks_refit_isolation_and_return():
    check("""
const snapshot=JSON.stringify({payload,course,input,config});
const arms=deliveryComparison(course,payload,config,input);
const [healthy,damage,rewire,refit,both]=arms;
assert.deepEqual(arms.map(a=>a.name),["Healthy","Damage","Rewire only","Refit only","Both"]);
assert.deepEqual(healthy.neural.silenced,[]);
assert.equal(new Set(damage.neural.silenced).size,Math.round(payload.neurons*.2));
for(const a of [damage,rewire,refit,both]){
  assert.deepEqual(a.neural.silenced,damage.neural.silenced);
  assert.equal(a.neural.removedEdges,damage.neural.removedEdges);
}
for(const a of [healthy,damage,rewire])assert.equal(a.neural.calibration,null);
for(const a of [refit,both])assert.ok(a.neural.calibration.samples>0);
for(const a of [healthy,damage,refit])assert.equal(a.neural.bypass.length,0);
assert.deepEqual(rewire.neural.bypass,both.neural.bypass);
assert.ok(both.neural.bypass.length>0);
const edges=new Set(payload.edges.map(([i,j])=>i+","+j));
const lossByTarget=new Float64Array(payload.neurons);
for(const [i,j,w] of payload.edges){
  if(both.neural.silenced.includes(i))lossByTarget[j]+=w;
}
for(const [i,j,w] of both.neural.bypass){
  assert.ok(i!==j&&w>0&&Number.isFinite(w));
  assert.ok(!both.neural.silenced.includes(i)&&!both.neural.silenced.includes(j));
  assert.ok(!edges.has(i+","+j));
  assert.ok(payload.edges.some(([a,v])=>a===i&&both.neural.silenced.includes(v)&&edges.has(v+","+j)));
  lossByTarget[j]-=w;
  assert.ok(lossByTarget[j]>=-1e-9);
  edges.add(i+","+j);
}
for(const a of [healthy,refit,both]){
  assert.ok(a.delivered&&a.returned&&a.result==="returned");
  assert.ok(a.minGap>0&&a.remainingEnergy>0&&a.replans>0);
}
assert.equal(damage.result,"recalled");
assert.equal(damage.delivered,false);
assert.equal(damage.recallReason,"No progress");
// A fresh unadapted run after both fits must still reproduce the original.
const repeat=evaluateDelivery(course,payload,config,input);
assert.deepEqual(repeat.events,damage.events);
assert.equal(JSON.stringify({payload,course,input,config}),snapshot);
""")


def test_unexpected_rockfall_braking_unloading_and_telemetry():
    check("""
const flight=launch(),baseline=launch({rockfall:false}),s=flight.s;
const original=s.path;
assert.deepEqual(original,baseline.s.path);
assert.equal(s.hazard,null);
for(let i=0;i<600&&!s.hazard;i++)flight.advance(1/120,input);
assert.ok(s.hazard&&s.hazard.time_s>0);
assert.equal(s.replans,0);
assert.deepEqual(s.path,original);
assert.ok(!course.obstacles.includes(s.hazard));
baseline.advance(s.t,input);
assert.deepEqual(s.trace,baseline.s.trace);
for(let i=0;i<300&&s.phase!=="braking";i++)flight.advance(1/120,input);
assert.equal(s.phase,"braking");
assert.ok(s.t>s.hazard.time_s&&s.replans===0);
const detector=s.events.find(e=>e.type==="decision"&&e.gap!=null);
assert.ok(detector.gap>0&&detector.gap<=16);
for(let i=0;i<600&&!s.replans;i++)flight.advance(1/120,input);
assert.ok(s.replans>0&&s.phase==="cruise");
assert.notDeepEqual(s.path,original);
assert.ok(Math.hypot(s.vx,s.vy)<1);
for(let i=0;i<300&&s.phase!=="unloading";i++)flight.advance(.1,input);
assert.equal(s.phase,"unloading");
assert.equal(s.payload,"onboard");
assert.equal(s.droppedAt,null);
assert.ok(!flight.recall());
flight.launch(); // Cannot take off again before the unloading interval ends.
assert.equal(s.phase,"unloading");
flight.advance(45,input);
assert.equal(s.phase,"returned");
assert.equal(s.payload,"delivered");
assert.ok(s.droppedAt.time_s-s.survey.time_s>=1.5-1e-9);
assert.ok(Math.hypot(s.droppedAt.x-course.target.x,s.droppedAt.y-course.target.y)<1.5);
assert.equal(s.droppedAt.z,course.ground(s.droppedAt.x,s.droppedAt.y));
assert.ok(Math.hypot(s.x-course.start.x,s.y-course.start.y)<1.5);
assert.ok(s.trace.some(p=>p.phase==="unloading"&&p.payload==="onboard"));
assert.ok(s.trace.some(p=>p.payload==="delivered"&&p.inbound&&p.replans>0));
assert.ok(s.trace.every((p,i)=>!i||p.time_s>s.trace[i-1].time_s));
assert.ok(s.trace.some(p=>p.activity>0&&Math.abs(p.turn)>.25));
baseline.advance(45,input);
assert.equal(baseline.s.phase,"returned");
assert.equal(baseline.s.hazard,null);
assert.equal(baseline.s.replans,0);
""")


def test_operator_recall_total_loss_and_emergency_controls():
    check("""
const recall=launch();
recall.advance(5,input);
assert.ok(recall.recall());
assert.ok(!recall.recall());
recall.advance(45,input);
assert.equal(recall.s.phase,"recalled");
assert.equal(recall.s.recallReason,"Operator recall");
assert.ok(recall.s.remaining<1.5&&recall.s.clearance===0);
assert.equal(recall.s.droppedAt,null);
assert.equal(recall.s.payload,"onboard");
const depleted=launch({loss:100,adapt:true});
depleted.advance(95,input);
assert.ok(!depleted.active());
assert.equal(depleted.s.droppedAt,null);
assert.ok(depleted.s.trace.every(p=>p.activity===0&&p.turn===0&&p.pace===0));
assert.equal(depleted.s.phase,"recalled");
const power=launch();
power.advance(4,input);
power.s.charge=.5;
power.advance(30,input);
assert.equal(power.s.recallReason,"Low energy reserve");
assert.equal(power.s.phase,"recalled");
assert.equal(power.s.droppedAt,null);
const stalled=launch();
stalled.advance(1,{...input,faults:{LWing:1,RWing:1}});
assert.equal(stalled.s.reason,"Insufficient lift");
assert.equal(stalled.s.droppedAt,null);
""")


def test_mass_weather_and_timed_fault_controls():
    check("""
const light=launch({mass:0}),loaded=launch(),storm=launch();
light.advance(60,input);
loaded.advance(60,input);
storm.advance(60,{...input,wind:3,rain:true});
assert.ok(light.s.t<loaded.s.t&&light.s.charge>loaded.s.charge);
assert.ok(storm.s.t!==loaded.s.t);
assert.ok(storm.s.trace.every(p=>p.rain&&p.wind===3));
const run=options=>evaluateDelivery(course,payload,{...config,loss:0},options);
const short=run({...input,faults:{LWing:.25},durations:{LWing:2}});
const persistent=run({...input,faults:{LWing:.25}});
assert.equal(short.result,"returned");
assert.notEqual(short.time_s,persistent.time_s);
assert.notEqual(short.time_s,loaded.s.t);
""")


def test_steering_interlock_and_exit_from_planner_margin():
    check("""
const noTurn={...input,faults:{steer:1}};
const hold=launch();
hold.advance(3,noTurn);
assert.equal(hold.s.phase,"holding");
assert.equal(hold.s.distance,0);
hold.advance(60,input);
assert.equal(hold.s.phase,"returned");
const permanent=launch();
permanent.advance(12,noTurn);
assert.equal(permanent.s.phase,"failed");
assert.equal(permanent.s.distance,0);
const map={...course,obstacles:[{x:0,y:0,r:3,height:8}]};
const from={x:5,y:0},to={x:-18,y:0};
assert.deepEqual(planRescueRoute(map,from,to),[]);
const path=planRescueRoute(map,from,to,true);
assert.ok(path.length>2&&path[1].x>=5);
assert.deepEqual(planRescueRoute(map,{x:3.6,y:0},to,true),[]);
assert.deepEqual(planRescueRoute(map,to,from,true),[]);
""")


def test_flapping_wing_observer_and_rebalancing():
    check("""
const sim=createWingModel(true),actuator={LWing:.35};
for(let i=0;i<15;i++)sim.step(0,actuator);
assert.equal(sim.wings[0].health,1);
let measured=sim.step(.45,actuator);
assert.ok(measured.moment>.1&&sim.wings[0].health===1);
for(let i=0;i<15;i++)measured=sim.step(.45,actuator);
assert.equal(sim.wings[0].health,.65);
assert.ok(Math.abs(measured.moment)<1e-8&&sim.wings[0].power>sim.wings[1].power);
for(const wing of ["LWing","RWing"]){
  const run=launch({flapping:true,adapt:true,loss:20});
  run.advance(6,input);run.advance(60,{...input,faults:{[wing]:.35}});
  assert.equal(run.s.phase,"returned");
  assert.ok(run.s.droppedAt&&run.s.minGap>0);
}
const severe=launch({flapping:true});
severe.advance(6,input);severe.advance(60,{...input,faults:{LWing:1}});
assert.equal(severe.s.phase,"failed");
assert.equal(severe.s.droppedAt,null);
""")
