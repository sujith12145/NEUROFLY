"""Paired target-cue ablation using the frozen graph policy and articulated walker."""
import argparse
import json
import uuid
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone

import numpy as np

from neurofly.graph import GRAPH, ROOT, file_digest
from neurofly.navigation import DT, Navigation
from neurofly.navigation_api import update


class CueExperiment(Navigation):
    def __init__(self, seed, cue_enabled):
        self.cue_enabled = cue_enabled
        super().__init__("Binocular food", seed, planner=False)

    def sense(self):
        # Allocate for the 80-pixel eye images before the first GL context.
        # Keep the original simulator's rendering profile for other experiments.
        visual = self.physics.model.vis
        visual.global_.offwidth = visual.global_.offheight = 128
        visual.quality.shadowsize = 1024
        visual.quality.offsamples = 4
        super().sense()
        if any(not frame.any() for frame in self.eye_frames):
            raise RuntimeError("Empty eye frame during paired cue experiment")
        if not self.cue_enabled:
            # Preserve image acquisition and detection for independent measurement.
            self.f[1:4] = 0


def trial(config):
    seed, side, cue_enabled = config
    lab = CueExperiment(seed, cue_enabled)
    try:
        reference = ROOT / "results/binocular-food/healthy.npz"
        with np.load(reference, allow_pickle=False) as weights:
            for key, value in vars(lab.models["healthy"]).items():
                np.testing.assert_array_equal(value, weights[key])
        for key in list(lab.objects):
            if key != lab.target:
                update(lab, "remove", {"id":key})
        lateral = np.random.default_rng(seed).uniform(.35,.75)
        lab.objects[lab.target]["y"] = side * lateral
        update(lab, "select", {"id":lab.target})
        goal = lab.positions[lab.target].copy()
        start = lab.pose()[0].copy()
        if lab.image_bearing is None or side * lab.image_bearing <= 0:
            raise RuntimeError(f"Initial target localization failed for seed {seed}, side {side}")
        trace = []
        update(lab,"go",{})
        while lab.status == "Running":
            lab.advance()
            trace.append(dict(time_s=lab.steps*DT, xy=lab.path[-1], detected_rad=lab.image_bearing,
                              target_channels=lab.f[1:4].tolist(), command=lab.cmd.tolist(),
                              pixels=lab.pixel_counts))
        np.testing.assert_array_equal(goal,lab.positions[lab.target])
        return dict(seed=seed,side=side,cue=cue_enabled,goal=goal.tolist(),start=start.tolist(),
                    status=lab.status,travel_cm=lab.travel,range_cm=lab.distance(),contacts=lab.collisions,
                    sim_seconds=lab.steps*DT,trace=trace)
    finally:
        lab.env.close()


def run(workers):
    pairs=[(seed,side,cue) for seed in (51,52,53,54,55) for side in (-1,1) for cue in (True,False)]
    with ProcessPoolExecutor(max_workers=workers) as pool:
        rows=list(pool.map(trial,pairs))
    for seen,masked in zip(rows[::2],rows[1::2]):
        np.testing.assert_array_equal(seen["start"],masked["start"])
        np.testing.assert_array_equal(seen["goal"],masked["goal"])
    summary={}
    for cue in (True,False):
        group=[row for row in rows if row["cue"]==cue]
        summary[str(cue)]=dict(arrivals=sum(r["status"]=="Arrived" for r in group),
                               trials=len(group),mean_range_cm=float(np.mean([r["range_cm"] for r in group])),
                               contacts=sum(r["contacts"] for r in group))
    run_id=uuid.uuid4().hex
    output=ROOT/"results"/"cue-control"/run_id
    output.mkdir(parents=True)
    archive=dict(id=run_id,timestamp=datetime.now(timezone.utc).isoformat(),
                 graph_sha256=file_digest(GRAPH),checkpoint_sha256=file_digest(ROOT/"results/binocular-food/healthy.npz"),
                 scene="stationary tagged food only",planner=False,condition="healthy",
                 renderer=dict(eye_px=80,buffer_px=128,shadow_px=1024,samples=4),
                 summary=summary,episodes=rows)
    (output/"study.json").write_text(json.dumps(archive,allow_nan=False))
    print(output,summary,flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers",type=int,default=2)
    run(parser.parse_args().workers)
