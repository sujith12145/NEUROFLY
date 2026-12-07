"""Run healthy moving-target and maze missions from matched seeds."""
import argparse
import json
import uuid

from neurofly.graph import GRAPH, ROOT, file_digest
from neurofly.navigation_study import trial


def run(seeds, planner=True, follow_ablation=False, follow_clearance=True):
    if follow_ablation:
        rows = [trial(("Follow insect", seed, "healthy", planner), clear_follow_path=clear, follow_clearance=follow_clearance)
                for seed in seeds for clear in (False, True)]
    else:
        rows = [trial((scene, seed, "healthy", planner), follow_clearance=follow_clearance)
                for seed in seeds for scene in ("Follow insect", "Cell maze")]
    directory = ROOT / "results" / "mission-pilot" / uuid.uuid4().hex
    directory.mkdir(parents=True)
    output = directory / "study.json"
    output.write_text(json.dumps(dict(graph_sha256=file_digest(GRAPH), calibration_seed=19,
                                      sensors="geometric rays", difficulty=1, planner=planner,
                                      maze_command="selected exit coordinates",
                                      follow_range_cm=[.24, .50], follow_hold_s=.4, follow_clearance=follow_clearance,
                                      episodes=rows), allow_nan=False))
    for row in rows:
        print(row["scene"], row["seed"], row["status"], row["follow_dwell_s"], row["distance"])
    print(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", nargs="+", type=int, default=[61])
    parser.add_argument("--local-only", action="store_true", help="Disable the map planner")
    parser.add_argument("--follow-ablation", action="store_true", help="Pair obstacle-present and obstacle-removed following trials")
    parser.add_argument("--legacy-follow", action="store_true", help="Reproduce the earlier frontal obstacle response")
    args = parser.parse_args()
    run(args.seeds, not args.local_only, args.follow_ablation, not args.legacy_follow)
