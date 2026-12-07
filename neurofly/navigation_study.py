"""Paired held-out navigation trials. Every row is an independent MuJoCo reset."""
import argparse
import hashlib
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from statistics import mean, pstdev

from .graph import ROOT, GRAPH, file_digest
from .navigation import Navigation, CONDITIONS, BASELINE_SCENARIOS, DT


def trial(config, *, clear_follow_path=False, follow_clearance=True):
    scene, seed, condition, planner = config
    lab = Navigation(scene,seed,planner=planner,follow_clearance=follow_clearance)
    try:
        if clear_follow_path:
            if scene != "Follow insect":
                raise ValueError("The obstacle ablation applies only to the following mission")
            from .navigation_api import update
            for index in list(lab.objects):
                if index != lab.target:
                    update(lab, "remove", {"id": index})
        lab.condition, lab.status = condition, "Running"
        follow_trace = []
        while lab.status == "Running":
            lab.advance()
            if scene == "Follow insect":
                follow_trace.append(dict(time_s=lab.steps*DT, visible=lab.was_visible,
                                         goal=lab.positions[lab.target].tolist(), xy=lab.path[-1],
                                         distance_cm=lab.distance(), touching=bool(lab.touching),
                                         dwell_s=lab.follow_steps*DT))
        row = lab.snapshot()
        keys = ("scene","seed","condition","status","time","collisions","distance","travel",
                "mean_range","tracking_deg","efficiency","obstacle_frames","block_time","replans","path",
                "follow_dwell_s","reacquisitions")
        result = {k:row[k] for k in keys}
        if scene == "Cell maze":
            geometry = [dict(x=obj["x"], y=obj["y"], angle=obj["angle"])
                        for obj in lab.objects.values() if obj["kind"] == "wall"]
            layout = dict(exit_xy=lab.positions[lab.target].tolist(), walls=geometry)
            result["layout_sha256"] = hashlib.sha256(json.dumps(layout, sort_keys=True).encode()).hexdigest()
        if follow_trace:
            result["contact_s"] = lab.contact_steps * DT
            result["follow_trace"] = follow_trace
            result["obstacle_removed"] = clear_follow_path
            result["follow_clearance"] = follow_clearance
        result["avoided_without_contact"] = (
            row["status"] in ("Arrived", "Followed") and row["collisions"]==0 if row["obstacle_frames"] else None)
        result["blockage_recovery_s"] = (
            row["time"]-row["block_time"] if row["block_time"] and row["status"]=="Arrived" else None)
        return result
    finally:
        lab.env.close()


def run(output, workers, planner=True):
    # Evaluate every scenario and repeat the obstacle task across all four treatments.
    configs = [(s,41,{"Adaptive rewiring":"rewired","Neural damage":"damaged"}.get(s,"healthy")) for s in BASELINE_SCENARIOS]
    configs.extend(( "Rocks",seed,c) for seed in (41,42,43) for c in CONDITIONS)
    configs = [(*c,planner) for c in dict.fromkeys(configs)]
    with ProcessPoolExecutor(max_workers=workers) as pool:
        rows = list(pool.map(trial, configs))
    summary = {}
    for c in CONDITIONS:
        group = [r for r in rows if r["scene"]=="Rocks" and r["condition"]==c]
        summary[c] = dict(successes=sum(r["status"]=="Arrived" for r in group),n=len(group),
                          mean_terminal_distance_cm=mean(r["distance"] for r in group),
                          sd_terminal_distance_cm=pstdev(r["distance"] for r in group),
                          collision_events=sum(r["collisions"] for r in group))
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(dict(graph_sha256=file_digest(GRAPH),calibration_seed=19,
                                      difficulty=1,planner=planner,summary=summary,episodes=rows),allow_nan=False))
    print(json.dumps(summary,indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers",type=int,default=2)
    parser.add_argument("--output",type=Path,default=ROOT/"results/navigation-study.json")
    parser.add_argument("--local-only",action="store_true",help="Run the paired ablation without grid planning")
    args = parser.parse_args()
    run(args.output,args.workers,not args.local_only)
