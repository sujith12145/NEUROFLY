"""Plot paired physical rollouts from a walking imitation study."""
import argparse
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np


def plot(path):
    study = json.loads(path.read_text())
    seed = study["seeds"]["evaluation"][0]
    fig, panels = plt.subplots(2, 2, figsize=(10, 6), layout="constrained")
    labels = ["L1", "R1", "L2", "R2", "L3", "R3"]
    for col, condition in enumerate(("expert", "direct")):
        axis, contact = panels[:, col]
        rows = [r for r in study["outcomes"] if r["condition"] == condition]
        for row in rows:
            time = (np.arange(row["steps"]) + 1) * study["timestep_s"]
            axis.plot(time, np.asarray(row["trace"])[:, 0], label=str(row["seed"]))
            if row["seed"] == seed:
                packed = np.asarray(row["gait"]["contacts"], dtype=np.uint8)
                feet = np.unpackbits(packed[:, None], axis=1, bitorder="little")[:, :6]
                contact.imshow(feet.T, aspect="auto", interpolation="nearest", cmap="Greens",
                               vmin=0, vmax=1, extent=[0, time[-1], 5.5, -.5])
        contact.set_yticks(range(6), labels)
        contact.set_xlabel("Time (s)")
        contact.set_title(f"Loaded claws at seed {seed}")
        axis.set_title("Flybody expert" if col == 0 else "Independent graph controller")
        axis.legend(title="Seed", fontsize=7)
        for panel in (axis, contact):
            panel.set_xlim(0, study["horizon"] * study["timestep_s"])
    low = min(ax.get_ylim()[0] for ax in panels[0])
    high = max(ax.get_ylim()[1] for ax in panels[0])
    for ax in panels[0]:
        ax.set_ylim(low, high)
    panels[0, 0].set_ylabel("Forward displacement (cm)")
    fig.savefig(path.with_name("walking-comparison.png"), dpi=150)
    plt.close(fig)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", type=Path)
    plot(parser.parse_args().study)
