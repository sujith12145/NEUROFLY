"""Cross-entropy search over a low-dimensional family of motor readouts."""
import copy
import numpy as np


def train_population(initial, arena, seeds, steps, proposals, rng):
    # Rank-one motor modules keep the sampled search distribution compact.
    outputs, neurons = initial.decoder.shape
    dimension = 12
    bases = (rng.normal(size=(dimension,outputs,1)) *
             rng.normal(size=(dimension,1,neurons)) / np.sqrt(neurons*dimension))
    def evaluate(model):
        return float(np.mean([arena.run(model,seed,steps)[0]["score"] for seed in seeds]))
    best = copy.deepcopy(initial)
    best_score = evaluate(best)
    center, spread = np.zeros(dimension), np.ones(dimension)
    remaining = proposals
    while remaining:
        count = min(6,remaining)
        population = rng.normal(center,spread,size=(count,dimension))
        scores = []
        for vector in population:
            model = copy.deepcopy(initial)
            model.decoder += np.tensordot(vector,bases,axes=1)
            value = evaluate(model)
            scores.append(value)
            if value > best_score:
                best, best_score = model,value
        elite = population[np.argsort(scores)[-max(1,count//2):]]
        center = .25*center + .75*elite.mean(axis=0)
        spread = np.maximum(.15,.4*spread + .6*elite.std(axis=0))
        remaining -= count
    return best
