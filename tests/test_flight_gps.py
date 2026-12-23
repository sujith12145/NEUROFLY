"""Offline position sampling and prediction without reading any device location."""
from pathlib import Path
import shutil
import subprocess

import pytest


ARENA = Path(__file__).resolve().parents[1] / "neurofly" / "arena"
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="GPS flight tests require Node.js")


def check(probe):
    source = "\n".join((ARENA / name).read_text(encoding="utf8")
                       for name in ("flight_gps.js", "gps.js"))
    setup = """
const assert=require("node:assert/strict");
const course={start:{x:-42,y:17},target:{x:18,y:-13}};
function plant(tick){
  return {x:course.start.x+6*tick/120,y:course.start.y-3*tick/120,vx:6,vy:-3};
}
const error=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const noFix={vx:6,vy:-3,get x(){assert.fail("Unauthorized x sample")},
                       get y(){assert.fail("Unauthorized y sample")}};
"""
    result = subprocess.run([NODE, "-"], input=source + setup + probe,
                            capture_output=True, encoding="utf8", timeout=10)
    assert result.returncode == 0, result.stderr


def test_five_hz_samples_and_velocity_prediction():
    check("""
const gps=createFlightGPS(course),other=createFlightGPS(course,{seed:99});
const different=createFlightGPS(course,{gpsSeed:42});
const history=[];
let fixSquared=0,filteredSquared=0;
for(let i=1;i<=1200;i++){
  const truth=plant(i),scheduled=(i-1)%24===0;
  const nav=gps.step(scheduled?truth:noFix);
  assert.deepEqual(nav,other.step(truth));  // Neural seed never controls GPS noise.
  assert.equal(nav.fixes,Math.ceil(i/24));
  assert.equal(nav.mode,"gps");
  assert.ok(nav.accuracy>0&&error(nav,truth)<.04);
  assert.ok(Math.abs(nav.age_s-((i-1)%24)/120)<1e-10);
  if(scheduled){
    fixSquared+=error(nav.fix,truth)**2;
    filteredSquared+=error(nav,truth)**2;
    assert.equal(nav.fix.time_s,i/120);
    assert.notDeepEqual(nav.fix,different.step(truth).fix);
  }else{
    assert.equal(nav.fix,history[i-2].fix);
    assert.ok(Math.abs(nav.x-history[i-2].x-nav.vx/120)<1e-12);
    different.step(truth);
  }
  history.push(nav);
}
assert.ok(filteredSquared>0&&filteredSquared<fixSquared);
assert.equal(history[0].fixes,1);
assert.equal(history[1199].fixes,50);
""")


def test_blackout_drift_and_reacquisition_without_truth_access():
    check("""
const gps=createFlightGPS(course,{gpsBlackout:{start_s:2,duration_s:5}});
const reference=createFlightGPS(course);
let last;
for(let i=1;i<=239;i++){
  last=gps.step(plant(i));
  assert.deepEqual(last,reference.step(plant(i)));
}
for(let i=240;i<=840;i++){
  const nav=gps.step(noFix);
  reference.step(plant(i));
  assert.equal(nav.mode,"dead_reckoning");
  assert.equal(nav.fix,last.fix);
  assert.equal(nav.fixes,10);
  assert.ok(nav.accuracy>last.accuracy);
  last=nav;
}
assert.ok(last.age_s>=5&&error(last,plant(840))>0&&error(last,plant(840))<.1);
const resumed=gps.step(plant(841));
assert.equal(resumed.mode,"gps");
assert.equal(resumed.fixes,11);
assert.equal(resumed.age_s,0);
assert.ok(resumed.accuracy<last.accuracy);
assert.deepEqual(resumed.fix,reference.step(plant(841)).fix);
for(let i=842;i<=1200;i++)gps.step(plant(i));
assert.ok(error(gps.state,plant(1200))<.02);
""")


def test_cold_start_blackout_and_private_projection():
    check("""
const gps=createFlightGPS(course);
assert.deepEqual(gps.project(),{lat:0,lon:0});
for(let i=1;i<=120;i++){
  const nav=gps.step(noFix,{faults:{gps:1}});
  assert.equal(nav.mode,"dead_reckoning");
  assert.equal(nav.fix,null);
  assert.equal(nav.fixes,0);
}
assert.ok(error(gps.state,plant(120))<.03);
const nav=gps.step(plant(121),{faults:{gps:0}});
assert.equal(nav.mode,"gps");
assert.equal(nav.fixes,1);
const synthetic=gps.project();
assert.ok(synthetic.lat<0&&synthetic.lon>0);
const plan=gpsReference({lat:22.75,lon:179.999},{lat:22.75,lon:-179.999});
const snapshot=JSON.stringify(gps);
assert.deepEqual(gps.project(plan),plan.project(course,nav));
assert.equal(JSON.stringify(gps),snapshot);
assert.ok(!/lat|lon|179[.]999/.test(snapshot));
""")
