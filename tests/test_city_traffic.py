"""Exercise yielding against the actual animated fleet and ground dynamics."""
from pathlib import Path
import shutil
import subprocess

import pytest


ARENA = Path(__file__).resolve().parents[1] / "neurofly" / "arena"
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="City traffic checks require Node.js")


def check(source):
    script = "\n".join((ARENA / name).read_text(encoding="utf-8-sig")
                       for name in ("streetlife.js", "dynamics.js", "city_traffic.js"))
    script += """
const assert=require('node:assert/strict'),T=require('./three.min.js');
const scene=new T.Scene(),mat=(color,other)=>new T.MeshStandardMaterial({color,...other});
const streetLife=createStreetLife(),world={halfX:420,halfY:280};
const ASSETS={walk:require('./walk.json'),run:require('./run.json')};
const obstacles=[],cityFloors=[],clamp=T.MathUtils.clamp,mix=T.MathUtils.lerp;
function fly(x,y,mode){
  return {x,y,z:0,v:0,vx:0,vy:0,vz:0,phase:0,distance:0,air:0,run:0,bank:0,collisions:0,
          mode,heading:Math.PI/2,desiredHeight:4};
}
"""
    result = subprocess.run([NODE, "-"], cwd=ARENA, text=True, input=script + source,
                            capture_output=True, timeout=20)
    assert result.returncode == 0, result.stderr


def test_wait_then_cross_against_moving_fleet():
    check("""
function cross(mode,x,endY,startTime,yielding=true){
  const s=fly(x,-3,mode),p={x,y:endY},speed=.7*ASSETS[mode].speed;
  s.heading=Math.sign(endY-s.y)*Math.PI/2;
  let release=0;
  for(let i=0;i<480;i++){
    if(yielding&&i%6===0&&i>=release){
      const wait=cityTrafficDelay(s,p,speed,startTime+i/60);
      assert.ok(wait>=0&&wait<=3);
      release=i+Math.round(wait*60);
    }
    integrate(s,{},1/60,i<release?0:70,0,0,0,startTime+(i+1)/60);
    if(s.contact)return false;
    if(Math.abs(p.y-s.y)<.3)return true;
  }
  assert.fail("Crossing stalled");
}
assert.equal(cross("walk",-8,12,0,false),false);
for(const mode of ["walk","run"]){
  for(const x of [-8,418]){
    for(const y of [-12,12]){
      for(let i=0;i<24;i++)assert.ok(cross(mode,x,y,i*.21));
    }
  }
}
""")


def test_no_wait_off_the_route_or_inside_a_lane():
    check("""
const s=fly(-8,-3,"walk"),p={x:-8,y:12};
const bounds=streetLife.vehicleBounds(0),initial=bounds.map(car=>car[0]);
assert.ok(cityTrafficDelay(s,p,.7*ASSETS.walk.speed,0)>0);
assert.deepEqual(bounds.map(car=>car[0]),initial);
assert.equal(cityTrafficDelay({...s,mode:"fly"},p,18,0),0);
assert.equal(cityTrafficDelay({...s,y:6.9},p,8,0),0);
assert.equal(cityTrafficDelay({...s,y:4.8,v:9,vy:9},p,9,0),0);
for(let i=0;i<50;i++){
  assert.equal(cityTrafficDelay(s,{x:0,y:4},14,i/10),0);
  assert.equal(cityTrafficDelay(s,{x:10,y:1},8,i/10),0);
}
""")


def test_shallow_crossing_keeps_clear_route_and_destination():
    check("""
const from={x:-8,y:-3},points=[{x:92,y:8},{x:156,y:66}];
const route=cityTrafficCrossings(from,points,()=>true);
assert.equal(route[0].x,route[1].x);
assert.ok(route[0].y<5&&route[1].y>8.8);
assert.deepEqual(route.at(-1),points.at(-1));
assert.deepEqual(cityTrafficCrossings(from,points,()=>false),points);
assert.deepEqual(cityTrafficCrossings(from,[{x:10,y:1}],()=>true),[{x:10,y:1}]);
""")
