"""Run healthy moving-target and maze missions from matched seeds."""
import argparse
import json
import uuid

from neurofly.graph import GRAPH, ROOT, file_digest
from neurofly.navigation_study import trial


def run(seeds):
    rows = [trial((scene, seed, "healthy", True))
            for seed in seeds for scene in ("Follow insect", "Cell maze")]
    directory = ROOT / "results" / "mission-pilot" / uuid.uuid4().hex
    directory.mkdir(parents=True)
    output = directory / "study.json"
    output.write_text(json.dumps(dict(graph_sha256=file_digest(GRAPH), calibration_seed=19,
                                      sensors="geometric rays", difficulty=1, planner=True,
                                      episodes=rows), allow_nan=False))
    for row in rows:
        print(row["scene"], row["seed"], row["status"], row["follow_dwell_s"], row["distance"])
    print(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", nargs="+", type=int, default=[61])
    run(parser.parse_args().seeds)
