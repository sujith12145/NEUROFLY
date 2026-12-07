"""Fit and evaluate an independent walking controller using Flybody demonstrations."""
import json
import uuid

import numpy as np
from PIL import Image

from .controller import Controller
from .expert import SOURCE
from .graph import GRAPH, ROOT, file_digest, load_graph
from .simulation import Arena


class ZeroAction:
    live = np.ones(1, dtype=bool)

    def __init__(self, actions):
        self.actions = actions

    def step(self, observation, state):
        return np.zeros(self.actions), state


def motor_states(policy, demonstrations):
    states = []
    for features, _ in demonstrations:
        state = np.zeros(len(policy.live))
        for observation in features:
            _, state = policy.step(observation, state)
            states.append(state[policy.motor])
    return np.asarray(states)


def fit(graph, training, validation):
    """Supervised input projections then ridge readouts on true recurrent states."""
    if any(np.array_equal(a, b) for _, a in training for _, b in validation):
        raise ValueError("Training and validation contain identical expert action trajectories")
    x, y = (np.concatenate(column) for column in zip(*training))
    val_y = np.concatenate([actions for _, actions in validation])
    model = Controller(graph, x.shape[1], y.shape[1], np.random.default_rng(7))
    mean = x.mean(axis=0)
    centered = x - mean
    # The drive projects observations onto directions that covary with teacher actions.
    left, _, _ = np.linalg.svd(centered.T @ (y - y.mean(axis=0)), full_matrices=False)
    projection = left[:, :len(model.sensory)].T.copy()
    projection /= np.maximum((centered @ projection.T).std(axis=0)[:, None], 0.1)
    projection[:, 2] -= projection @ mean  # feature 2 is the constant encoder input
    trials = []
    best = np.inf
    for gain in (0.35, 0.85):
        model.encoder = gain * projection
        z = motor_states(model, training)
        val_z = motor_states(model, validation)
        for penalty in (0.001, 0.1, 1.0):
            weights = np.linalg.solve(z.T @ z + penalty * np.eye(z.shape[1]),
                                      z.T @ np.arctanh(np.clip(y, -.98, .98)))
            mse = float(np.mean((np.tanh(val_z @ weights) - val_y) ** 2))
            trials.append(dict(encoder_gain=gain, ridge=penalty, validation_mse=mse))
            if mse < best:
                best = mse
                encoder, decoder = model.encoder.copy(), weights.T.copy()
    model.encoder, model.decoder = encoder, decoder
    return model, trials, float(np.mean((val_y - y.mean(axis=0)) ** 2))


def run():
    folder = ROOT / "results" / "walking-study" / uuid.uuid4().hex
    folder.mkdir(parents=True)
    split = dict(training=[11, 12, 13, 14], validation=[41, 42], evaluation=[101, 102, 103, 104, 105])
    speeds = {11: 1.6, 12: 1.85, 13: 2.15, 14: 2.4, 41: 1.75, 42: 2.25,
              101: 1.7, 102: 1.9, 103: 2.0, 104: 2.1, 105: 2.3}
    horizon = 500
    teacher = Arena("gait", "expert_walk")
    student = Arena("gait", "direct")
    student.reference_speed = teacher.reference_speed
    zero = ZeroAction(teacher.actions)
    study = dict(objective="gait", motor_base="direct", reference_speed=teacher.reference_speed,
                 reference_speed_by_seed=speeds, horizon=horizon, minimum_passes=4, seeds=split, graph_sha256=file_digest(GRAPH),
                 expert_sha256=file_digest(SOURCE / "walking" / "numpy.npz"), feature_keys=teacher.keys,
                 timestep_s=teacher.env.control_timestep(), frequency_hz=teacher.frequency,
                 action_min=teacher.lower.tolist(), action_max=teacher.upper.tolist(), outcomes=[])
    demonstrations = {}
    try:
        for partition in ("training", "validation"):
            demonstrations[partition] = []
            for seed in split[partition]:
                teacher.reference_speed = speeds[seed]
                full, features, actions = [], [], []
                def record(observation, physics, encoded, action):
                    full.append(teacher.expert.features(observation, physics))
                    features.append(encoded.copy())
                    actions.append(action.copy())
                teacher.run(zero, seed, horizon, observe=record)
                np.savez_compressed(folder / f"{partition}-{seed}.npz", expert_observation=full,
                                    graph_observation=features, normalized_action=actions)
                demonstrations[partition].append((np.asarray(features), np.asarray(actions)))
        model, trials, constant = fit(load_graph(), demonstrations["training"], demonstrations["validation"])
        study.update(validation_trials=trials, constant_validation_mse=constant)
        np.savez_compressed(folder / "direct.npz", **vars(model))
        for seed in split["evaluation"]:
            for condition, arena, policy in (("expert", teacher, zero), ("direct", student, model)):
                arena.reference_speed = speeds[seed]
                episode, frames = arena.run(policy, seed, horizon, capture=seed == split["evaluation"][0])
                study["outcomes"].append(dict(seed=seed, condition=condition, **episode))
                if frames:
                    images = [Image.fromarray(frame) for frame in frames]
                    images[0].save(folder / f"{condition}-{seed}.gif", save_all=True,
                                   append_images=images[1:], duration=80, loop=0)
        study["direct_passes"] = sum(row["gait"]["passed"] for row in study["outcomes"] if row["condition"] == "direct")
        (folder / "walking-study.json").write_text(json.dumps(study, allow_nan=False))
        print(folder, flush=True)
        print("Direct passes:", study["direct_passes"], "of", len(split["evaluation"]))
    finally:
        teacher.env.close()
        student.env.close()


if __name__ == "__main__":
    run()
