"""Phase 1 acceptance run. Execute from the workspace with -m experiments.healthy_food."""
import argparse
import json

import numpy as np

from neurofly.graph import GRAPH, ROOT, file_digest
from neurofly.navigation import DT, Navigation
from neurofly.navigation_api import update


def run(seed):
    evidence = ROOT / "results" / "binocular-food"
    checkpoint = evidence / "healthy.npz"
    manifest = json.loads((evidence / "validation.json").read_text())
    if file_digest(checkpoint) != manifest["checkpoint_sha256"] or file_digest(GRAPH) != manifest["graph_sha256"]:
        raise ValueError("Healthy checkpoint or processed graph differs from validation manifest")
    lab = Navigation("Binocular food", seed, planner=False)
    try:
        # Reuse the editor before Go, so no non-target object enters a physics step.
        for index in list(lab.objects):
            if index != lab.target:
                update(lab, "remove", {"id": index})
        update(lab, "select", {"id": lab.target})
        with np.load(checkpoint, allow_pickle=False) as saved:
            for name, value in vars(lab.models["healthy"]).items():
                np.testing.assert_array_equal(value, saved[name])
        goal = lab.positions[lab.target].copy()
        start = lab.distance()
        visible_at_reset = lab.image_bearing is not None
        observations = []
        update(lab, "go", {})
        while lab.status == "Running":
            lab.advance()
            observations.append(dict(time_s=lab.steps*DT, distance_cm=lab.distance(),
                                     target_pixels=lab.pixel_counts, bearing_rad=lab.image_bearing,
                                     motor=lab.cmd.tolist()))
        np.testing.assert_array_equal(goal, lab.positions[lab.target])
        return dict(seed=seed, condition=lab.condition, task_objects=len(lab.objects),
                    target_xy_cm=goal.tolist(), visible_at_reset=visible_at_reset,
                    graph_sha256=manifest["graph_sha256"], checkpoint_sha256=manifest["checkpoint_sha256"],
                    outcome=lab.status, steps=lab.steps, start_cm=start, final_cm=lab.distance(),
                    travel_cm=lab.travel, contact_events=lab.collisions, observations=observations)
    finally:
        lab.env.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed",type=int,default=41)
    args = parser.parse_args()
    result = run(args.seed)
    path = ROOT / "results" / f"phase1-food-{args.seed}.json"
    path.write_text(json.dumps(result,allow_nan=False,indent=2))
    print(path, result["outcome"], result["steps"], result["final_cm"], result["contact_events"])
    if not (result["visible_at_reset"] and result["outcome"]=="Arrived" and result["final_cm"]<result["start_cm"]):
        raise SystemExit(1)
