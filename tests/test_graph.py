import pytest

from neurofly.graph import validate_graph


def sample():
    return dict(ids=["10", "20", "30"], roles=["afferent", "intrinsic", "efferent"],
                edges=[[0, 1, 4], [1, 0, 2], [1, 2, 3]])


def test_reciprocal_edges_are_distinct():
    validate_graph(sample())


@pytest.mark.parametrize("key,value", [
    ("ids", ["10", "10", "30"]),
    ("roles", ["afferent", "intrinsic"]),
    ("edges", [[0, 3, 1]]),
    ("edges", [[0, 1, 0]]),
    ("edges", [[0, 1, 2], [0, 1, 1]]),
])
def test_bad_graph_rejected(key, value):
    graph = sample()
    graph[key] = value
    with pytest.raises(ValueError):
        validate_graph(graph)
