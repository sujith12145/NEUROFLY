"""Check the offline GPS adapter without accessing any real device location."""
import json
from pathlib import Path
import re
import shutil
import subprocess

import pytest


ARENA = Path(__file__).resolve().parents[1] / "neurofly" / "arena"
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="GPS adapter checks require Node.js")


def check(js):
    source = (ARENA / "gps.js").read_text(encoding="utf-8")
    harness = 'const assert = require("node:assert/strict");\n'
    result = subprocess.run([NODE, "-"], input=harness + source + "\n" + js,
                            capture_output=True, encoding="utf-8", timeout=10)
    assert result.returncode == 0, result.stderr


def test_reference_projection_and_cross_track():
    check("""
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+" vs "+b);
const route=gpsReference({lat:0,lon:179.5},{lat:0,lon:-179.5});
close(route.bearing_deg,90);
close(route.distance_m,6371008.8*Math.PI/180);
const c={start:{x:5,y:3},target:{x:7,y:5}};
close(route.project(c,c.start).lon,179.5);
close(route.project(c,c.target).lon,-179.5);
close(Math.abs(route.project(c,{x:6,y:4}).lon),180);
close(route.project(c,{x:5,y:5}).lat,.5);
close(route.project(c,{x:7,y:3}).lat,-.5);
const north=gpsReference({lat:-31,lon:36},{lat:12,lon:36});
close(north.bearing_deg,0);
close(north.project(c,c.target).lat,12);
assert.ok(north.project(c,{x:5,y:5}).lon<36);
const oblique=gpsReference({lat:70,lon:170},{lat:-44,lon:-52});
close(oblique.project(c,c.target).lat,-44);
close(oblique.project(c,c.target).lon,-52);
for(const b of [{lat:0,lon:0},{lat:0,lon:180},{lat:91,lon:5},{lat:0,lon:NaN}]){
  assert.throws(()=>gpsReference({lat:0,lon:0},b));
}
""")


def test_gga_parser_checks_checksum_and_position_status():
    check("""
const line="$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47";
const fix=parseGPSFix(line);
assert.ok(Math.abs(fix.lat-48.1173)<1e-8);
assert.ok(Math.abs(fix.lon-(11+31/60))<1e-8);
function sentence(fields){
  const body=fields.join(",");
  let checksum=0;
  for(const c of body)checksum^=c.charCodeAt(0);
  return "$"+body+"*"+checksum.toString(16).padStart(2,"0");
}
const parts=line.slice(1,-3).split(",");
parts[0]="GNGGA";parts[3]="S";parts[5]="W";parts[6]="4";
assert.deepEqual(parseGPSFix(sentence(parts)),{lat:-fix.lat,lon:-fix.lon});
assert.throws(()=>parseGPSFix(line.replace("*47","*48")),/checksum/);
for(const [i,value] of [[6,"0"],[6,"8"],[2,"4860.00"],[3,"W"],[4,"18001.0"]]){
  const invalid=[...parts];invalid[i]=value;
  assert.throws(()=>parseGPSFix(sentence(invalid)));
}
""")


def test_manual_input_geolocation_races_and_redaction():
    html = (ARENA / "gps_panel.html").read_text(encoding="utf-8")
    ids = ["drawer", *re.findall(r'id="([A-Za-z]+)"', html)]
    check("const ids=" + json.dumps(ids) + ";" + """
const elements=new Map(ids.map(k=>[k,{value:"",style:{setProperty(){}},addEventListener(){}}]));
const ui=k=>elements.get(k);
const requests=[],changes=[];
const navigator={geolocation:{getCurrentPosition(...args){requests.push(args)}}};
const plan=createGPSPlan(meta=>changes.push(meta));
assert.equal(plan.summary(),null);
assert.equal(requests.length,0);
ui("gpsApply").onclick();
assert.equal(changes.length,0);
ui("gpsTargetLat").value="0";
ui("gpsTargetLon").value="1";
ui("gpsLocate").onclick();
const position={coords:{latitude:0,longitude:0,accuracy:17}};
requests[0][0](position);
ui("gpsApply").onclick();
assert.deepEqual(Object.keys(changes[0]).sort(),["accuracy_m","base_source","bearing_deg","distance_m"]);
assert.equal(changes[0].base_source,"device");
assert.equal(changes[0].accuracy_m,17);
changes[0].accuracy_m=0;
assert.equal(plan.summary().accuracy_m,17);
ui("gpsTargetLon").value="1e+";
ui("gpsApply").onclick();
assert.equal(changes.length,1);
ui("gpsTargetLon").value="2";
ui("gpsBaseLat").value="0.1";ui("gpsBaseLat").oninput();
ui("gpsApply").onclick();
assert.equal(plan.summary().base_source,"manual");
assert.equal(plan.summary().accuracy_m,null);
ui("gpsLocate").onclick();ui("gpsClear").onclick();
requests[1][0](position);
assert.equal(ui("gpsBaseLat").value,"");
assert.equal(plan.summary(),null);
assert.equal(plan.project({},{}),null);
assert.equal(changes.at(-1),null);
ui("gpsLocate").onclick();requests[2][1]();
assert.equal(ui("gpsLocate").disabled,false);
assert.match(ui("gpsMessage").textContent,/unavailable/);
""")
