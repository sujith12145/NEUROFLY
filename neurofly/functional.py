"""Estimate bypass edges from paired healthy and damaged recurrent activity."""
import copy
import numpy as np


class PairedRecorder:
    def __init__(self, healthy, damaged):
        self.healthy = healthy
        self.damaged = damaged
        self.live = healthy.live
        self.inputs = []
        self.missing = []
        self.damaged_state = np.zeros(len(self.live))

    def step(self, observation, state):
        self.inputs.append(self.damaged_state.copy())
        self.missing.append(self.healthy.w @ state - self.damaged.w @ self.damaged_state)
        _, self.damaged_state = self.damaged.step(observation,self.damaged_state)
        return self.healthy.step(observation,state)


def bypass_path(healthy, damaged, arena, seeds, steps, budget):
    signals, errors = [], []
    for seed in seeds:
        recorder = PairedRecorder(healthy, damaged)
        arena.run(recorder,seed,steps)
        signals.extend(recorder.inputs)
        errors.extend(recorder.missing)
    x = np.asarray(signals)
    residual = np.asarray(errors)
    allowed = (healthy.w == 0) & damaged.live[:,None] & damaged.live[None,:]
    np.fill_diagonal(allowed,False)
    norm = np.square(x).sum(axis=0) + 1e-6
    candidate = copy.deepcopy(damaged)
    # Fit positive edges in the same target-by-source convention as FlyGM-derived graph.
    for _ in range(budget):
        cross = residual.T @ x
        weights = np.clip(cross/norm,0,1)
        gain = 2*weights*cross - weights**2*norm
        gain[~allowed] = 0
        target,source = np.unravel_index(np.argmax(gain),gain.shape)
        if gain[target,source] <= 1e-10:
            break
        weight = weights[target,source]
        candidate.w[target,source] = weight
        residual[:,target] -= weight*x[:,source]
        allowed[target,source] = False
        yield copy.deepcopy(candidate)
