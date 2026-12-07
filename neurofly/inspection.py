"""Attach effective edge changes derived from saved checkpoints for visualization."""
import json
import numpy as np


def effective_weights(path):
    with np.load(path, allow_pickle=False) as checkpoint:
        live = checkpoint["live"]
        return checkpoint["w"] * live[:, None] * live[None, :]


def inspect_report(path):
    report = json.loads(path.read_text())
    reference = effective_weights(path.parent/"healthy.npz")
    for method, entry in report["methods"].items():
        weights = effective_weights(path.parent/(method+".npz"))
        targets, sources = np.where(weights != reference)
        entry["edge_changes"] = [[int(s),int(t),float(reference[t,s]),float(weights[t,s])]
                                 for t,s in zip(targets,sources)]
    return report
