"""Evaluate both detectors with a stationary tagged target and a moving insect."""
import argparse
import json
import uuid

from neurofly.graph import GRAPH, ROOT, file_digest
from neurofly.navigation import CAMERA_SCENES, DT, Navigation
from neurofly.navigation_api import update


def trial(scene, seed, side):
    lab = Navigation(scene, seed, planner=False, compact_eyes=True)
    try:
        lab.objects[lab.target]["y"] = .5 * side
        update(lab, "select", {"id": lab.target})
        start_bearing = lab.image_bearing
        update(lab, "go", {})
        observations = []
        while lab.status == "Running":
            lab.advance()
            if any(not frame.any() for frame in lab.eye_frames):
                raise RuntimeError("Empty binocular observation")
            observations.append(dict(time_s=lab.steps*DT, pixels=lab.pixel_counts,
                                     bearing=lab.image_bearing, command=lab.cmd.tolist(),
                                     insect_xy=lab.positions[1].tolist(), fly_xy=lab.path[-1]))
        return dict(scene=scene, seed=seed, side=side, initial_bearing=start_bearing,
                    outcome=lab.status, range_cm=lab.distance(), contacts=lab.collisions,
                    obstacle_frames=lab.obstacle_frames, samples=observations)
    finally:
        lab.env.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", nargs="+", type=int, default=[51])
    args = parser.parse_args()
    rows = []
    for seed in args.seeds:
        for side in (-1, 1):
            for scene in CAMERA_SCENES:
                row = trial(scene, seed, side)
                rows.append(row)
                print(scene, seed, side, row["outcome"], row["contacts"], flush=True)
    path = ROOT / "results" / "crossing" / uuid.uuid4().hex / "study.json"
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps(dict(graph_sha256=file_digest(GRAPH), calibration_seed=19,
                                    planner=False, condition="healthy", renderer=dict(eye_px=80,
                                    buffer_px=128, shadow_px=1024, samples=4), episodes=rows), allow_nan=False))
    print(path)


if __name__ == "__main__":
    main()
