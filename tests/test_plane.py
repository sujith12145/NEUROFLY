"""Run the bundled fixed-wing physics and actual graph in Node."""
import json
import shutil
import subprocess

import pytest

from neurofly.city import ASSETS
from neurofly.city_brain import city_brain_payload


NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="Plane simulation requires Node.js")


def check(case):
    files = ("brain.js", "rescue_course.js", "plane_flight.js", "rescue_flight.js", "tolerance.js")
    script = "\n".join((ASSETS / name).read_text(encoding="utf8") for name in files)
    script += """
const assert=require("node:assert/strict");
const course=makeRescueCourse();
const payload=PAYLOAD_JSON;
const quiet={wind:0,rain:false,faults:{}};
const config={plane:true,delivery:true,mass:.15};
function run(options={},map=course,dt=1/60,input=quiet){
  const f=createRescueFlight(map,createArenaBrain(payload),{...config,...options});
  f.launch();
  for(let i=0;i<92/dt&&f.active();i++)f.advance(dt,input);
  return f.s;
}
""".replace("PAYLOAD_JSON", json.dumps(city_brain_payload()))
    result = subprocess.run(
        [NODE, "-"], input=script + case, text=True, capture_output=True, timeout=30)
    assert result.returncode == 0, result.stderr[-2000:]


def test_forward_flight_braking_unload_and_return():
    check("""
const s=run();
assert.equal(s.phase,"returned");
assert.deepEqual(run({},course,1/144).trace,s.trace);
assert.equal(s.payload,"delivered");
assert.ok(s.droppedAt.time_s>s.survey.time_s+1.5);
assert.ok(s.remaining<1.5&&s.minGap>0&&s.charge>0);
assert.ok(s.events.filter(e=>e.type==="touchdown").length===2);
assert.ok(s.trace.some(p=>p.phase==="braking"&&p.airspeed>1));
assert.ok(s.trace.some(p=>p.phase==="unloading"&&!p.airspeed));
assert.ok(s.trace.some(p=>p.activity>0&&Math.abs(p.turn)>.1));
assert.ok(s.trace.filter(p=>p.phase==="cruise").every(p=>p.airspeed>p.stallSpeed));
assert.ok(s.trace.every((p,i)=>Math.abs(p.bank)<1&&(!i||
  Math.hypot(p.x-s.trace[i-1].x,p.y-s.trace[i-1].y)<1)));
assert.ok(s.hazard&&s.replans>0&&!course.obstacles.includes(s.hazard));
assert.equal(run({},course,1/60,{...quiet,wind:3,rain:true}).phase,"returned");
""")


def test_wing_observer_and_paired_trial():
    check("""
const mission={...config,loss:20,seed:7,adapt:true,demo:{key:"LWing",loss:.25,at:6}};
const [off,on]=[false,true].map(compensate=>
  evaluateDelivery(course,payload,{...mission,compensate},quiet));
assert.deepEqual(off.neural,on.neural);
assert.equal(off.returned,false);
assert.equal(on.returned,true);
const f=createPlaneFlight(course,createArenaBrain(payload));
f.launch();f.advance(6,quiet);
const fault={...quiet,faults:{RWing:.25}};
f.advance(1/120,fault);
assert.equal(f.s.wings[1].health,1,"observer cannot know the fault before measuring");
f.advance(.5,fault);
assert.equal(f.s.wings[1].health,.75);
assert.ok(f.s.wings[1].power>f.s.wings[0].power);
f.advance(.5,quiet);
assert.equal(f.s.wings[1].health,1);
f.advance(1,{...quiet,faults:{LWing:1,RWing:1}});
assert.ok(f.s.vz<0&&f.s.airspeed<f.s.stallSpeed);
f.advance(5,{...quiet,faults:{LWing:1,RWing:1}});
assert.equal(f.s.phase,"failed");
assert.equal(f.s.droppedAt,null);
""")


def test_detour_recall_and_controller_dependency():
    check("""
const rock={x:0,y:1,r:4,height:26,kind:"rock"};
const detour=run({rockfall:false},{...course,obstacles:course.obstacles.concat(rock)});
assert.ok(detour.events[0].waypoints.length>2);
assert.equal(detour.phase,"returned");
assert.ok(detour.minGap>0&&!detour.hazard);
for(const t of [.55,1,6,10]){
  const f=createPlaneFlight(course,createArenaBrain(payload));
  f.launch();f.advance(t,quiet);
  assert.ok(f.recall());
  f.advance(45,quiet);
  assert.equal(f.s.phase,"recalled");
  assert.ok(f.s.payload==="onboard"&&!f.s.droppedAt);
}
const noSteer=run({},course,1/60,{...quiet,faults:{steer:1}});
assert.equal(noSteer.steeringHealth,0);
assert.equal(noSteer.phase,"failed");
payload.decoder[0].fill(0);
const noTurn=run();
assert.equal(noTurn.phase,"failed");
assert.ok(noTurn.trace.every(p=>p.turn===0));
""")
