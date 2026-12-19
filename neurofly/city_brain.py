"""Package the frozen binocular steering checkpoint for offline inference."""

import json

import numpy as np

from .graph import GRAPH, ROOT, file_digest, load_graph


def city_brain_payload():
    """Verify the graph/checkpoint pair before embedding sparse weights.

    The arena needs NumPy only at build time. Do not import the Flybody
    navigation stack, generate a random controller, or fit a new decoder.
    """
    folder = ROOT / "results" / "binocular-food"
    checkpoint = folder / "healthy.npz"
    validation = json.loads((folder / "validation.json").read_text(encoding="utf-8"))
    digests = {"graph_sha256": file_digest(GRAPH), "checkpoint_sha256": file_digest(checkpoint)}
    if any(validation[key] != value for key, value in digests.items()):
        raise ValueError("Graph or healthy checkpoint differs from binocular-food validation")

    graph = load_graph(GRAPH)
    roles = np.asarray(graph["roles"])
    sensory = np.flatnonzero(roles == "afferent")
    motor = np.flatnonzero(roles == "efferent")
    n = len(roles)
    with np.load(checkpoint, allow_pickle=False) as model:
        w, encoder, decoder = model["w"], model["encoder"], model["decoder"]
        live = model["live"]
        if not (w.shape == (n, n) and live.shape == (n,) and live.all()
                and np.array_equal(model["sensory"], sensory)
                and np.array_equal(model["motor"], motor)
                and encoder.shape == (len(sensory), 8) and decoder.shape == (2, len(motor))
                and all(np.isfinite(x).all() for x in (w, encoder, decoder))):
            raise ValueError("Expected a healthy eight-feature, two-output navigation controller")

    targets, sources = np.nonzero(w)
    if set(zip(sources, targets)) != {(s, t) for s, t, _ in graph["edges"]}:
        raise ValueError("Checkpoint connectivity does not match the directed FlyWire graph")
    return dict(dataset=graph["dataset"], checkpoint=checkpoint.relative_to(ROOT).as_posix(),
                neurons=n, sensory=sensory.tolist(), motor=motor.tolist(),
                encoder=encoder.tolist(), decoder=decoder.tolist(),
                edges=[[int(s), int(t), float(w[t, s])] for s, t in zip(sources, targets)],
                **digests)
