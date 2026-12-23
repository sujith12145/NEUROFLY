"""Run paired neuron or motor fault trials on one simulated delivery course."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from neurofly.city import ASSETS
from neurofly.city_brain import city_brain_payload


NODE = shutil.which("node")
SETTINGS = dict(loss=20, mass=.15, rockfall=True)
CONDITIONS = dict(wind=0, rain=False, faults={})


def run_node(probe, timeout=60):
    """Use stdin for both the controller and its data, avoiding shell length limits."""
    if not NODE:
        raise RuntimeError("Node.js is required to run the production flight controller.")
    files = ("brain.js", "rescue_course.js", "flight_gps.js", "flight_vision.js", "rotor_model.js", "wing_model.js",
             "plane_flight.js", "rescue_flight.js", "tolerance.js")
    source = "\n".join((ASSETS / file).read_text(encoding="utf8") for file in files)
    params = dict(payload=city_brain_payload(), settings=SETTINGS, input=CONDITIONS)
    setup = "const {payload,settings,input}=" + json.dumps(params, allow_nan=False) + ";"
    result = subprocess.run(
        [NODE, "-"], input="\n".join([source, setup, probe]), capture_output=True,
        encoding="utf8", timeout=timeout,
    )
    if result.returncode:
        raise RuntimeError(result.stderr[-4000:])
    return result.stdout


MATRIX = """
const course=makeRescueCourse(), rows=[];
for(let seed=1;seed<=count;seed++){
  const arms=deliveryComparison(course,payload,{...settings,seed},input);
  const silenced=arms[1].neural.silenced;
  const trials={};
  for(const {name,neural,events,...outcome} of arms){
    const mask=name==="Healthy"?[]:silenced;
    if(JSON.stringify(neural.silenced)!==JSON.stringify(mask))throw Error("Mismatched masks");
    trials[name]={...outcome,bypassEdges:neural.bypass.length,refit:!!neural.calibration};
  }
  rows.push({seed,silenced,trials});
}
const {graph_sha256,checkpoint_sha256}=payload;
console.log(JSON.stringify({graph_sha256,checkpoint_sha256,settings,input,rows}));
"""


def validate(count):
    if count < 1:
        raise ValueError("At least one seed is required.")
    report = json.loads(run_node(f"const count={int(count)};\n" + MATRIX, timeout=30+10*count))
    report["summary"] = {}
    for name in report["rows"][0]["trials"]:
        runs = [row["trials"][name] for row in report["rows"]]
        report["summary"][name] = {
            "delivered": sum(r["delivered"] for r in runs),
            "delivered_and_returned": sum(r["delivered"] and r["returned"] for r in runs),
            "recalled": sum(r["result"] == "recalled" for r in runs),
            "failed": sum(r["result"] == "failed" for r in runs),
        }
    return report


MOTOR_TRIALS = """
const course=makeRescueCourse();
const config={...settings,seed:7,adapt:true,delivery:true},faultTime=6;
const rows=[];
for(const rotors of [4,6]){
  const cases=rotors===4?[null,"M2"]:[null,"M1","M2","M3","M4","M5","M6"];
  for(const motor of cases){
    const faults=motor?{[motor]:rotors===4?1:.55}:{};
    for(const compensate of [false,true]){
      const cfg={...config,rotors,compensate};
      const flight=createRescueFlight(course,missionBrain(payload,cfg),cfg);
      flight.launch();
      flight.advance(faultTime,input);
      if(!flight.active())throw Error("Flight terminated before fault injection");
      flight.advance(90,{...input,faults});
      const s=flight.s;
      rows.push({rotors,faults,compensate,result:s.phase,reason:s.recallReason||s.reason,
        delivered:!!s.droppedAt,returned:s.phase==="returned",time_s:s.t,
        remainingEnergy:s.charge,replans:s.replans,minGap:s.minGap,emergency:s.emergency,
        peakImbalance:s.peakImbalance,detectedAt_s:s.events.find(e=>e.motor)?.time_s??null,
        estimatedHealth:s.rotors.map(m=>m.health)});
    }
  }
}
const {graph_sha256,checkpoint_sha256}=payload;
console.log(JSON.stringify({graph_sha256,checkpoint_sha256,config,input,faultTime,rows}));
"""


def validate_motors():
    report = json.loads(run_node(MOTOR_TRIALS, timeout=180))
    report["summary"] = {}
    for name, enabled in (("Uncompensated", False), ("Compensated", True)):
        runs = [row for row in report["rows"] if row["compensate"] == enabled]
        for label, group in (
            ("No motor fault", [r for r in runs if not r["faults"]]),
            ("Quad, M2 lost", [r for r in runs if r["rotors"] == 4 and r["faults"]]),
            ("Hex, 55% single motor loss", [r for r in runs if r["rotors"] == 6 and r["faults"]]),
        ):
            report["summary"].setdefault(label, {})[name] = {
                "delivered_and_returned": sum(r["delivered"] and r["returned"] for r in group),
                "trials": len(group),
            }
    return report


def validate_airframes():
    """Paired dashboard presets, with one condition per vehicle type."""
    return json.loads(run_node("""
const course=makeRescueCourse(), rows=[];
const base={...settings,seed:7,adapt:true,delivery:true,vision:true,gps:true,
            gpsBlackout:{start_s:6,duration_s:4}};
for(const [name,vehicle,key,loss] of [
  ["Hex",{rotors:6},"M2",.55], ["Quad",{rotors:4},"M2",.30],
  ["Flapping",{flapping:true},"LWing",.35], ["Fixed",{plane:true},"LWing",.25]
]){
  const config={...base,...vehicle,demo:{key,loss,at:6}};
  const trials=[false,true].map(compensate=>{
    const {neural,events,...outcome}=evaluateDelivery(course,payload,{...config,compensate},input);
    return {compensate,...outcome,decisions:events.filter(e=>["decision","vision_detection"].includes(e.type))};
  });
  rows.push({name,config,trials});
}
const summary=Object.fromEntries(rows.map(({name,trials})=>[name,trials.map(
  r=>({compensate:r.compensate,result:r.reason||r.result,seconds:r.time_s})
)]));
const {graph_sha256,checkpoint_sha256}=payload;
console.log(JSON.stringify({graph_sha256,checkpoint_sha256,input,rows,summary}));
"""))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--seeds", type=int, default=20, help="Consecutive lesion seeds starting at 1")
    mode.add_argument("--motors", action="store_true", help="Inject motor faults after 6 seconds at lesion seed 7")
    mode.add_argument("--airframes", action="store_true", help="Compare the four aircraft presets")
    parser.add_argument("--output", type=Path, help="Optional per-trial JSON report")
    args = parser.parse_args()
    report = validate_airframes() if args.airframes else validate_motors() if args.motors else validate(args.seeds)
    if args.output:
        args.output.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf8")
    if args.airframes:
        print("Each pair shares one fault. Fault severities differ between aircraft.")
    elif args.motors:
        print("The simulated rotor trials share one course and one adapted neural controller at seed 7.")
    else:
        print("Only the lesion mask varies. The healthy reference repeats the same course.")
    print(json.dumps(report["summary"], indent=2))
