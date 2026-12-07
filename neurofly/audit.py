"""Check the FlyWire sources, processed graph and completed experiment archives."""
import argparse
import json
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

from .graph import GRAPH, ROOT, file_digest, load_graph, prepare


def audit(rebuild=False):
    graph = load_graph()
    digest = file_digest(GRAPH)
    raw = ROOT / "data" / "raw"
    for filename in ("node_df.csv", "connections.csv.gz"):
        if file_digest(raw / filename) != graph["sha256"][filename]:
            raise ValueError(f"Source checksum mismatch: {filename}")
    if rebuild:
        with TemporaryDirectory() as directory:
            rebuilt = Path(directory) / "graph.json"
            prepare(raw / "node_df.csv", raw / "connections.csv.gz", rebuilt)
            if file_digest(rebuilt) != digest:
                raise ValueError("Rebuilt graph differs from the active graph")

    reports = sorted((ROOT / "results").glob("*/report.json"))
    checkpoints = episodes = bound_reports = 0
    roles = np.asarray(graph["roles"])
    for path in reports:
        report = json.loads(path.read_text())
        if report["source_hashes"] != graph["sha256"]:
            raise ValueError(f"Graph sources differ in {path.parent.name}")
        if "graph_sha256" in report:
            if report["graph_sha256"] != digest:
                raise ValueError(f"Processed graph differs in {path.parent.name}")
            bound_reports += 1
        for method, summary in report["methods"].items():
            checkpoint = path.with_name(method + ".npz")
            with np.load(checkpoint, allow_pickle=False) as archive:
                sensory = np.flatnonzero(roles == "afferent")
                motor = np.flatnonzero(roles == "efferent")
                shapes = {
                    "w": (len(roles), len(roles)),
                    "live": (len(roles),),
                    "encoder": (len(sensory), report["features"]),
                    "decoder": (report["actions"], len(motor)),
                }
                if any(archive[key].shape != shape for key, shape in shapes.items()):
                    raise ValueError(f"Incompatible dimensions in {checkpoint}")
                if not np.array_equal(archive["sensory"], sensory) or not np.array_equal(archive["motor"], motor):
                    raise ValueError(f"Flow indices differ in {checkpoint}")
                if not all(np.isfinite(archive[key]).all() for key in archive.files):
                    raise ValueError(f"Non-finite value in {checkpoint}")
            scores = [episode["score"] for episode in summary["episodes"]]
            if (len(scores) != len(report["evaluation_seeds"]) or not scores
                    or not np.isfinite(scores).all() or not np.isclose(np.mean(scores), summary["mean"])):
                raise ValueError(f"Episode summary mismatch in {path.parent.name}/{method}")
            episodes += len(scores)
            checkpoints += 1
    return dict(graph_sha256=digest, rebuilt=rebuild, nodes=len(roles), edges=len(graph["edges"]),
                flow=Counter(graph["roles"]), experiments=len(reports), graph_bound_reports=bound_reports,
                checkpoints=checkpoints, episodes=episodes)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rebuild", action="store_true", help="Reprocess the raw export and compare exact graph bytes")
    print(json.dumps(audit(parser.parse_args().rebuild), indent=2))
