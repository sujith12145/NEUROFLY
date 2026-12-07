import numpy as np


class Controller:
    """Scalar recurrent graph neurons, sensory encoder and bounded motor readout."""
    def __init__(self, graph, features, actions, rng):
        roles = np.array(graph["roles"])
        self.sensory = np.flatnonzero(roles == "afferent")
        self.motor = np.flatnonzero(roles == "efferent")
        n = len(roles)
        self.w = np.zeros((n, n))
        for source, target, count in graph["edges"]:
            self.w[target, source] = np.log1p(count)
        self.w /= np.maximum(1, self.w.sum(axis=1, keepdims=True))
        self.live = np.ones(n, dtype=bool)
        self.encoder = rng.normal(0, 0.35, (len(self.sensory), features))
        self.decoder = rng.normal(0, 1 / np.sqrt(len(self.motor)), (actions, len(self.motor)))

    def step(self, observation, state):
        drive = np.zeros(len(state))
        drive[self.sensory] = self.encoder @ observation
        for _ in range(3):
            state = np.tanh(drive + self.w @ state + 0.25 * state) * self.live
        return np.tanh(self.decoder @ state[self.motor]), state


def damage(model, kind, fraction, rng, remaining=.2):
    if kind == "neuron":
        indices = rng.choice(len(model.live), round(fraction * len(model.live)), replace=False)
        model.live[indices] = False
    else:
        indices = np.flatnonzero(model.w)
        selected = rng.choice(indices, round(fraction * len(indices)), replace=False)
        model.w.flat[selected] *= 0 if kind == "synapse" else remaining


def target_damage(model, graph, kind, specification, remaining):
    """Resolve root IDs before changing any state. Edges are source>target."""
    mapping = {str(root): i for i, root in enumerate(graph["ids"])}
    items = {part.strip() for part in specification.split(",") if part.strip()}
    if not items:
        raise ValueError("Enter at least one target")
    if kind == "neuron":
        if not items <= mapping.keys():
            raise ValueError("Unknown neuron ID")
        model.live[[mapping[root] for root in items]] = False
        return len(items)/len(model.live)
    pairs = []
    for item in items:
        ids = [v.strip() for v in item.split(">")]
        if len(ids)!=2 or any(root not in mapping for root in ids):
            raise ValueError("Use source>target with two valid root IDs")
        source, target = map(mapping.get,ids)
        if model.w[target,source]==0:
            raise ValueError("The selected directed edge is absent")
        pairs.append((target,source))
    pairs = sorted(set(pairs))
    fraction = len(pairs)/np.count_nonzero(model.w)
    for target,source in pairs:
        model.w[target,source] *= remaining if kind=="weaken" else 0
    return fraction


def rewire(model, original, rng, budget, ranked):
    # Surviving two-hop routes provide candidate bypass connections.
    paths = np.abs(original.w) @ np.abs(original.w)
    allowed = model.live[:, None] & model.live[None, :] & (original.w == 0)
    np.fill_diagonal(allowed, False)
    targets, sources = np.where(allowed & (paths > 0))
    loss = np.abs(original.w - model.w * model.live[None, :]).sum(axis=1)
    scores = paths[targets, sources] * (0.01 + loss[targets])
    if ranked:
        order = np.argsort(-(scores * rng.uniform(0.5, 1.5, len(scores))))
    else:
        order = rng.permutation(len(scores))
    for i in order[:budget]:
        model.w[targets[i], sources[i]] = rng.uniform(0.15, 0.6)

