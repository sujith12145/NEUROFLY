"""Paired motor faults in the offline delivery simulator."""
import pytest

from scripts.validate_delivery import NODE, run_node


pytestmark = pytest.mark.skipif(NODE is None, reason="Rotor trials require Node.js")


def test_observer_and_compensation_measurements():
    run_node("""
const assert=require("node:assert/strict");
const faulty={M2:.55}, dt=1/120;
const model=createRotorModel(6,true);
// A stationary motor cannot provide evidence of lost thrust.
for(let i=0;i<120;i++)model.step(0,0,dt,faulty);
assert.equal(model.rotors[1].health,1);
const first=model.step(.5,0,dt,faulty);
assert.ok(first.output<.5&&Math.abs(first.yaw)>1);
assert.equal(model.rotors[1].health,1);
let recovered;
for(let i=0;i<360;i++)recovered=model.step(.5,0,dt,faulty);
assert.ok(Math.abs(model.rotors[1].health-.45)<.005);
assert.ok(Math.abs(recovered.output-.5)<.001);
assert.ok(Math.abs(recovered.yaw)<.01&&Math.hypot(recovered.pitch,recovered.roll)<.01);
assert.ok(recovered.effort>first.effort);
assert.ok(model.rotors[1].power>model.rotors[4].power);
const ambiguous=createRotorModel(6,true);
let measured;
for(let i=0;i<120;i++)measured=ambiguous.step(.5,0,dt,{M1:.5,M2:.5});
assert.ok(measured.ambiguous);
assert.ok(ambiguous.rotors.every(r=>r.health===1));
""")


def check_flight(probe):
    run_node("""
const assert=require("node:assert/strict");
const course=makeRescueCourse();
function run(rotors,compensate,faults={}){
  const cfg={...settings,delivery:true,rotors,compensate,seed:7,adapt:true};
  const flight=createRescueFlight(course,missionBrain(payload,cfg),cfg);
  flight.launch();
  flight.advance(6,input);
  const {s}=flight;
  assert.ok(flight.active()&&!s.inbound&&s.clearance>0&&s.replans>0);
  assert.equal(s.rotors.length,rotors);
  flight.advance(60,{...input,faults});
  assert.ok(!flight.active());
  assert.ok(s.trace.some(p=>p.time_s>6));
  assert.ok(s.trace.some(p=>p.motors.some(m=>m.power>0)));
  for(const p of s.trace){
    assert.equal(p.motors.length,rotors);
    for(const m of p.motors){
      for(const v of [m.power,m.health])assert.ok(Number.isFinite(v)&&v>=0&&v<=1);
      if(p.time_s<=6)assert.equal(m.health,1);
    }
    assert.deepEqual(p.faults,p.time_s<=6?{}:faults);
  }
  return s;
}
function assertReturned(s){
  assert.equal(s.phase,"returned",s.reason||s.recallReason);
  assert.ok(s.droppedAt&&s.droppedAt.time_s>6&&s.droppedAt.time_s<s.t);
  assert.ok(s.minGap>0&&s.charge>0);
  assert.ok(Math.hypot(s.x-course.start.x,s.y-course.start.y)<1.5);
}
""" + probe)


def test_nominal_quad_and_hex():
    check_flight("""
for(const rotors of [4,6]){
  for(const compensate of [true,false]){
    const s=run(rotors,compensate);
    assertReturned(s);
    assert.ok(s.trace.every(p=>p.motors.every(m=>m.health===1)));
  }
}
""")


def test_quad_total_motor_loss_cannot_complete_delivery():
    check_flight("""
for(const compensate of [true,false]){
  const s=run(4,compensate,{M2:1});
  assert.notEqual(s.phase,"returned");
  assert.ok(s.emergency&&s.events.some(e=>e.phase==="diverting"));
  assert.ok(s.rotors[1].health<.005);
  assert.equal(s.droppedAt,null);
  assert.equal(s.payload,"onboard");
}
""")


def test_hex_single_motor_faults_after_departure():
    check_flight("""
for(let i=0;i<6;i++){
  const faults={["M"+(i+1)]:.55};
  const s=run(6,true,faults),control=run(6,false,faults);
  assert.deepEqual(s.trace.filter(p=>p.time_s<=6),control.trace.filter(p=>p.time_s<=6));
  assertReturned(s);
  assert.ok(s.peakImbalance>0&&s.peakImbalance<control.peakImbalance);
  for(const trial of [s,control]){
    const change=trial.events.find(e=>e.motor===i+1);
    assert.ok(change&&change.time_s>6&&Math.abs(change.health-.45)<.005);
  }
  for(let j=0;j<6;j++){
    const expected=i===j ? .45 : 1;
    assert.ok(Math.abs(s.rotors[j].health-expected)<.005);
    assert.ok(s.trace.some(p=>p.time_s>6&&Math.abs(p.motors[j].health-expected)<.005));
  }
  assert.notEqual(control.phase,"returned");
}
""")
