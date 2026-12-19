"""Run the production city equations in Node with small, controlled obstacles."""
import shutil
import subprocess
from pathlib import Path

import pytest

ARENA = Path(__file__).resolve().parents[1] / "neurofly" / "arena"
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="City dynamics checks require Node.js")

SETUP = """
const assert=require('node:assert/strict');
const ASSETS={walk:require('./walk.json'),run:require('./run.json')};
const obstacles=[],cityFloors=[],cars=[];
const world={halfX:420,halfY:280},streetLife={vehicleBounds:()=>cars};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t;
const fly=(overrides={})=>({x:0,y:0,z:0,v:0,vx:0,vy:0,vz:0,heading:0,mode:'walk',
  run:0,air:0,bank:0,distance:0,phase:0,desiredHeight:4,collisions:0,...overrides});
function run(s,duration,{damage={},power=70,wind=0,turn=0,hz=60}={}){
  for(let i=0;i<Math.round(duration*hz);i++)
    integrate(s,damage,1/hz,power,wind,turn,0,(i+1)/hz);
}
"""


def check(source):
    script = SETUP + (ARENA / "dynamics.js").read_text(encoding="utf-8-sig") + source
    result = subprocess.run(
        [NODE, "-"], cwd=ARENA, text=True, input=script, capture_output=True, timeout=15
    )
    assert result.returncode == 0, result.stderr


def test_drive_adhesion_braking_and_frame_rate():
    check("""
const a=fly(),b=fly();
run(a,1,{wind:8});
run(b,1,{hz:240});
assert.equal(a.y,0);
assert.ok(a.x>0&&Math.abs(a.x-b.x)<1e-8);
const skid={...a};
run(a,.5,{power:0});
run(skid,.5,{power:0,damage:{grip:1}});
assert.ok(a.x>b.x&&a.x<skid.x&&a.v<skid.v);
const stuck=fly();
run(stuck,1,{turn:1,damage:{grip:1}});
assert.equal(stuck.distance,0);
assert.equal(stuck.heading,0);
assert.equal(stuck.phase,0);
""")


def test_wind_inertia_lift_loss_and_landing():
    check("""
const s=fly({mode:'fly'});
run(s,2,{wind:4});
assert.ok(Math.abs(s.z-4)<.01&&s.y>5&&s.vx>10);
const grounded={...s,mode:'walk'};
run(grounded,2,{power:0});
assert.equal(grounded.z,0);
assert.equal(grounded.vz,0);
run(s,.25,{turn:1});
assert.ok(s.bank<0&&s.vx>0&&s.vy>0);
const damage={LWing:1,RWing:1};
run(s,1/60,{damage});
assert.ok(s.vz<0&&s.z>0);
run(s,.5,{damage});
assert.equal(s.z,0);
assert.equal(s.vz,0);
assert.equal(s.v,0);
const failed=fly({mode:'fly'});
run(failed,1,{damage:{LWing:1}});
assert.equal(failed.z,0);
assert.equal(failed.distance,0);
""")


def test_support_roof_ceiling_and_water():
    check("""
cityFloors.push({x:3,y:0,hx:2,hy:2,height:.36,water:false},
                {x:8,y:0,hx:2,hy:2,height:.048,water:true});
const s=fly();
run(s,.5);
assert.equal(s.z,.36);
run(s,1);
assert.ok(s.x<6&&s.contact&&s.collisions===1);
s.mode='fly';
run(s,1);
assert.ok(s.x>10&&s.z>3);
obstacles.push([0,0,2,2,6,5]);
const falling=fly({mode:'fly',air:1,z:7,vz:-350});
run(falling,1/60,{power:0,damage:{LWing:1,RWing:1}});
assert.equal(falling.z,6);
assert.equal(falling.vz,0);
run(falling,1,{power:0});
assert.ok(falling.z>6);
const under=fly({mode:'fly',desiredHeight:10});
run(under,1,{power:0});
assert.ok(under.contact&&under.z===5-CITY_BODY_HEIGHT);
const edge=fly({x:2.55,z:6});
run(edge,.2);
assert.ok(edge.x>2.6&&edge.z<6&&edge.z>=.36);
""")


def test_thin_pole_vehicle_displacement_and_boundary():
    check("""
obstacles.push([3,0,.05,.05,6]);
const s=fly({mode:'run'});
integrate(s,{},1,100,0,0,0,1);
assert.ok(s.x<3&&s.contact&&s.collisions===1&&s.v===0);
const car=[-2.8,0,2.33,1.1,1.7];
cars.push(car);
const pushed=fly();
run(pushed,1/60,{power:0});
assert.ok(pushed.contact&&!inside(car,pushed.x,pushed.y)&&pushed.x>0);
const pinned=fly({x:419.98,y:.5});
car[0]=417.2;
run(pinned,1/60,{power:0});
assert.ok(pinned.contact&&!inside(car,pinned.x,pinned.y)&&pinned.x<=420);
cars.length=0;
const boundary=fly({x:419.99});
run(boundary,1);
assert.ok(boundary.contact&&boundary.x<=420&&boundary.collisions===1);
""")
