"""End-to-end checks for the offline controller and valley physics in Node."""
import json
import shutil
import subprocess

import pytest

from neurofly.city import ASSETS
from neurofly.city_brain import city_brain_payload


NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="Offline flight checks require Node.js")


def check(source):
    script = "\n".join((ASSETS / name).read_text(encoding="utf8") for name in (
        "brain.js", "rescue_course.js", "rescue_flight.js"))
    script += """
const assert=require('node:assert/strict');
const payload=JSON.parse(require('fs').readFileSync(0,'utf8'));
const course=makeRescueCourse();
const quiet={wind:0,rain:false,faults:{}};
const journey=(map=course)=>createRescueFlight(map,createArenaBrain(payload));
"""
    result = subprocess.run(
        [NODE, "-e", script + source], input=json.dumps(city_brain_payload()),
        text=True, capture_output=True, timeout=30)
    assert result.returncode == 0, result.stderr


def test_plan_bypasses_landslide_and_rejects_blocked_outpost():
    check("""
const {start,target}=course;
const path=planRescueRoute(course,start,target);
assert.ok(path.length>2);
assert.deepEqual(planRescueRoute({...course,obstacles:[]},start,target),[start,target]);
for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i];
  for(let j=0;j<=100;j++){
    const x=a.x+(b.x-a.x)*j/100,y=a.y+(b.y-a.y)*j/100;
    assert.ok(course.obstacles.every(o=>Math.hypot(x-o.x,y-o.y)>=o.r+3.399));
  }
}
const blocked=journey({...course,obstacles:[{...target,kind:"rock",r:2,height:8}]});
blocked.launch();
assert.equal(blocked.s.reason,"No clear route");
assert.equal(blocked.s.distance,0);
""")


def test_survey_and_return_are_independent_of_display_rate():
    check("""
function roundTrip(dt,input){
  const run=journey(),s=run.s;
  for(const expected of ["surveyed","returned"]){
    run.launch();
    for(let i=0;i<45/dt&&run.active();i++)run.advance(dt,input);
    assert.equal(s.phase,expected);
    assert.ok(s.remaining<1.5&&s.clearance===0);
    assert.ok(s.charge>0&&s.charge<1);
  }
  assert.ok(s.trace.some(p=>course.ground(p.x,p.y)<course.water&&p.clearance>1));
  assert.ok(s.trace.some(p=>p.activity>0&&Math.abs(p.turn)>.2));
  assert.ok(s.trace.every((p,i)=>!i||p.charge<=s.trace[i-1].charge));
  assert.ok(Math.abs(s.survey.verticalSpeed)<1.15&&s.survey.groundSpeed<1.2);
  return s;
}
const slow=roundTrip(1/30,quiet);
assert.deepEqual(roundTrip(1/144,quiet).trace,slow.trace);
assert.notEqual(roundTrip(1/60,{...quiet,wind:3,rain:true}).t,slow.t);
""")


def test_loss_of_lift_water_and_energy_limit():
    check("""
const disabled={...quiet,faults:{LWing:1,RWing:1}};
const noLift=journey();
noLift.launch();noLift.advance(1,disabled);
assert.equal(noLift.s.reason,"Insufficient lift");
const fall=journey();
fall.launch();fall.advance(5,quiet);
const height=fall.s.z;
fall.advance(.4,disabled);
assert.ok(fall.s.z<height&&fall.s.vz<0);
fall.advance(3,disabled);
assert.equal(fall.s.reason,"Water contact");
assert.equal(fall.s.z,course.water);
const empty=journey();
empty.launch();empty.advance(2,quiet);
empty.s.charge=0;
empty.advance(6,quiet);
assert.equal(empty.s.phase,"failed");
assert.equal(empty.s.reason,"Power depleted");
assert.equal(empty.s.survey,null);
""")


def test_commands_actually_depend_on_the_connectome_readout():
    check("""
const control=journey();
control.launch();control.advance(18,quiet);
assert.equal(control.s.phase,"surveyed");
// Knock out only the learned turn decoder. The planner remains unchanged.
payload.decoder[0].fill(0);
const lesion=journey();
lesion.launch();lesion.advance(18,quiet);
assert.notEqual(lesion.s.phase,"surveyed");
assert.equal(lesion.s.survey,null);
assert.ok(lesion.s.trace.every(p=>p.turn===0));
assert.ok(lesion.s.trace.some(p=>p.pace>0&&p.activity>0));
""")
