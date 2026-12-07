"""Compare frozen following policies with and without flank clearance inputs."""
import argparse
import json
import uuid
from concurrent.futures import ProcessPoolExecutor

from neurofly.graph import GRAPH, ROOT, file_digest
from neurofly.navigation import FOLLOW_CLEARANCE_GAIN
from neurofly.navigation_study import trial


def evaluate(config):
    seed, enabled = config
    row = trial(("Follow insect", seed, "healthy", True), follow_clearance=enabled)
    row["contact_samples"] = sum(sample["touching"] for sample in row["follow_trace"])
    return row


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", nargs="+", type=int, default=[61, 71, 72, 73])
    parser.add_argument("--workers", type=int, default=2)
    args = parser.parse_args()
    configs = [(seed, enabled) for seed in args.seeds for enabled in (False, True)]
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        rows = list(pool.map(evaluate, configs))
    for base, candidate in zip(rows[::2], rows[1::2]):
        assert base["path"][0] == candidate["path"][0]
        for old, new in zip(base["follow_trace"], candidate["follow_trace"]):
            assert old["goal"] == new["goal"]
    output = ROOT / "results" / "follow-clearance" / uuid.uuid4().hex / "study.json"
    output.parent.mkdir(parents=True)
    output.write_text(json.dumps(dict(graph_sha256=file_digest(GRAPH), calibration_seed=19,
                                     development_seed=61, difficulty=1, planner=True, gain=FOLLOW_CLEARANCE_GAIN,
                                     band_cm=[.24,.50], required_dwell_s=.4, timeout_s=2.4,
                                     contact_sample_interval_s=.02, episodes=rows), allow_nan=False))
    for row in rows:
        print(row["seed"], row["follow_clearance"], row["status"], row["follow_dwell_s"],
              row["collisions"], row["contact_s"])
    print(output)
