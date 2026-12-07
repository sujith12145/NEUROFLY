"""Evaluate a saved controller at a different gait-clock frequency."""
import argparse
import json
from pathlib import Path

import numpy as np
from .controller import Controller
from .simulation import Arena


def replay(checkpoint, seed, steps, frequency):
    policy = Controller.__new__(Controller)
    with np.load(checkpoint, allow_pickle=False) as archive:
        for name in ("encoder","decoder","w","sensory","motor","live"):
            setattr(policy, name, archive[name])
    metadata = Path(checkpoint).with_name("report.json")
    if not metadata.is_file():
        metadata = metadata.with_name("walking-study.json")
    settings = json.loads(metadata.read_text()) if metadata.is_file() else {}
    objective = settings.get("objective", "displacement")
    motor_base = settings.get("motor_base", "direct")
    arena = Arena(objective,motor_base)
    arena.reference_speed = settings.get("reference_speed", arena.reference_speed)
    arena.reference_speed = settings.get("reference_speed_by_seed", {}).get(str(seed), arena.reference_speed)
    arena.frequency = frequency
    result, _ = arena.run(policy, seed, steps)
    return {k:v for k,v in result.items() if k not in ("activity","trace")}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("checkpoint", type=Path)
    parser.add_argument("--seed", type=int, default=108)
    parser.add_argument("--steps", type=int, default=100)
    parser.add_argument("--frequency", type=float, default=12.)
    print(json.dumps(replay(**vars(parser.parse_args())),indent=2))
