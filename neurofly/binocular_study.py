"""Validate the camera-to-motor path on five food layouts and save the frozen controller."""
import json
import time

import numpy as np
from PIL import Image

from .graph import ROOT, GRAPH, file_digest
from .navigation import Navigation


def run():
    output = ROOT/"results"/"binocular-food"
    output.mkdir(exist_ok=True,parents=True)
    episodes = []
    for seed in (19,41,42,43,44):
        lab = Navigation("Binocular food",seed)
        try:
            policy = lab.models["healthy"]
            start = lab.distance()
            if not episodes:
                np.savez_compressed(output/"healthy.npz",**vars(policy))
                Image.fromarray(np.concatenate(lab.eye_frames,axis=1)).save(output/"eyes.png")
            trace=[]
            begin=time.perf_counter()
            lab.status="Running"
            while lab.status=="Running":
                lab.advance()
                trace.append(dict(steps=lab.steps,range_cm=lab.distance(),pixels=lab.pixel_counts,
                                  bearing_rad=lab.image_bearing,commands=lab.cmd.tolist()))
            episodes.append(dict(seed=seed,status=lab.status,start_cm=start,end_cm=lab.distance(),
                                 elapsed_s=lab.steps*.002,wall_s=time.perf_counter()-begin,
                                 collisions=lab.collisions,trace=trace))
        finally:
            lab.env.close()
    summary=dict(graph_sha256=file_digest(GRAPH),checkpoint_sha256=file_digest(output/"healthy.npz"),
                 eye_resolution=[80,80],episodes=episodes)
    (output/"validation.json").write_text(json.dumps(summary,allow_nan=False))
    print([(e["seed"],e["status"],e["collisions"]) for e in episodes])


if __name__=="__main__":
    run()
