"""Export row-level outcomes and a comparison plot from completed runs."""
import csv
import json
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from .graph import ROOT


def summarize():
    directory = ROOT/"results"
    reports = [json.loads(p.read_text()) for p in directory.glob("*/report.json")]
    reports.sort(key=lambda r:(r["seed"],r["id"]))
    if not reports:
        raise SystemExit("Run an experiment first")
    rows = []
    for rep in reports:
        for name, data in rep["methods"].items():
            for seed, episode in zip(rep["evaluation_seeds"],data["episodes"]):
                rows.append(dict(run=rep["id"],training_seed=rep["seed"],trainer=rep.get("trainer","search"),
                                 objective=rep.get("objective","displacement"),
                                 gait_pass=episode.get("gait",{}).get("passed"),
                                 support_fraction=episode.get("gait",{}).get("support_fraction"),
                                 stance_slip_cm_s=episode.get("gait",{}).get("stance_slip_cm_s"),
                                 damage=rep["damage"],evaluation_seed=seed,method=name,
                                 score=episode["score"],distance_cm=episode["distance_cm"],fell=episode["fell"],
                                 steps=episode["steps"],search_seconds=data["seconds"],edges_added=data["edges_changed"]))
    with (directory/"episodes.csv").open("w",newline="") as out:
        writer = csv.DictWriter(out,fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    fig,axes = plt.subplots(len(reports),1,figsize=(8,2.6*len(reports)),squeeze=False,layout="constrained")
    for (axis,),rep in zip(axes,reports):
        methods = list(rep["methods"])
        values = np.array([[e["score"] for e in rep["methods"][m]["episodes"]] for m in methods])
        axis.plot(range(len(methods)),values,color="#91a7ae",alpha=.65,linewidth=1)
        axis.scatter(range(len(methods)),values.mean(axis=1),color="#0b6859",zorder=3,label="Mean of three episodes")
        axis.axhline(0,color="gray",linewidth=.5)
        axis.set_xticks(range(len(methods)),[m.replace("_"," ") for m in methods])
        axis.set_ylabel(rep.get("objective","displacement").title()+" score")
        axis.set_title(f'{rep["damage"]} · {rep["fraction"]:.0%} · seed {rep["seed"]} · {rep.get("trainer","search")}')
    axes[0,0].legend(fontsize=8)
    fig.savefig(directory/"paired-scores.png",dpi=150)
    plt.close(fig)


if __name__=="__main__":
    summarize()
