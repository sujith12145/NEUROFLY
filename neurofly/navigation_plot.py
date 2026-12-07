"""Plot the measured paired route comparison."""
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Circle
import numpy as np
from .graph import ROOT
from .navigation import CONDITIONS, layout


def plot(path):
    study = json.loads(path.read_text())
    fig, axes = plt.subplots(2,2,figsize=(9,6),sharex=True,sharey=True,layout="constrained")
    for ax, condition in zip(axes.flat,CONDITIONS):
        rows = [r for r in study["episodes"] if r["scene"]=="Rocks" and r["condition"]==condition]
        ax.add_patch(Circle((.57,.075),.1,facecolor="#595b60",alpha=.75))
        for row,color in zip(rows,("#266a59","#cc672e","#536cb0")):
            data=np.asarray(row["path"])
            goal=layout("Rocks",row["seed"],1)[0]
            ax.scatter(goal["x"],goal["y"],marker="+",color=color,s=55)
            ax.plot(data[:,0],data[:,1],color=color,label=str(row["seed"]),lw=1.5)
            ax.scatter(*data[-1],s=20,color=color,marker="o" if row["status"]=="Arrived" else "x")
        summary=study["summary"][condition]
        ax.set_title(f"{condition.replace('_',' ').title()}   ·   {summary['successes']}/3 arrivals")
        ax.set_aspect("equal")
        ax.grid(alpha=.2)
        ax.set_xlim(-.65,1.5)
        ax.set_ylim(-.55,.55)
    axes[1,0].set_xlabel("Forward position (cm)")
    axes[1,1].set_xlabel("Forward position (cm)")
    for ax in axes[:,0]:
        ax.set_ylabel("Lateral position (cm)")
    axes[0,0].legend(title="Layout seed",fontsize=7,loc="upper left")
    fig.suptitle("Physical walking paths around a rock",fontsize=16)
    fig.savefig(path.with_name("navigation-paths.png"),dpi=160)
    plt.close(fig)


if __name__=="__main__":
    plot(ROOT/"results/navigation-study.json")
