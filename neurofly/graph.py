import csv
import gzip
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GRAPH = ROOT / "data" / "graph.json"


def file_digest(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def validate_graph(graph):
    """Check the node indexing, flow labels and directed synapse counts."""
    ids = graph["ids"]
    roles = graph["roles"]
    if not ids or any(not isinstance(node, str) or not node.isdecimal() for node in ids):
        raise ValueError("FlyWire root IDs must be decimal strings")
    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate FlyWire root ID")
    if len(roles) != len(ids) or set(roles) != {"afferent", "intrinsic", "efferent"}:
        raise ValueError("Expected one flow label per neuron and all three flow groups")
    pairs = set()
    if not graph["edges"]:
        raise ValueError("No synaptic edges")
    for source, target, count in graph["edges"]:
        if any(type(i) is not int or not 0 <= i < len(ids) for i in (source, target)):
            raise ValueError("Edge endpoint outside node index")
        if type(count) is not int or count <= 0:
            raise ValueError("Expected a positive integer synapse count")
        if (source, target) in pairs:
            raise ValueError("Duplicate directed edge")
        pairs.add((source, target))


def load_graph(path=GRAPH):
    graph = json.loads(Path(path).read_text(encoding="utf8"))
    validate_graph(graph)
    return graph


def prepare(nodes, edges, output=GRAPH):
    """Select strong afferent -> intrinsic -> efferent paths from one release."""
    with open(nodes, encoding="utf-8-sig", newline="") as stream:
        flow = {r["root_id"]: r["flow"].lower() for r in csv.DictReader(stream)}
    incoming, outgoing = defaultdict(Counter), defaultdict(Counter)
    with gzip.open(edges, "rt", newline="") as stream:
        for row in csv.DictReader(stream):
            a, b = row["pre_root_id"], row["post_root_id"]
            count = int(row["syn_count"])
            if flow.get(a) == "afferent" and flow.get(b) == "intrinsic":
                incoming[b][a] += count
            if flow.get(a) == "intrinsic" and flow.get(b) == "efferent":
                outgoing[a][b] += count
    middle = sorted(incoming.keys() & outgoing.keys(), key=lambda n: (-min(max(incoming[n].values()), max(outgoing[n].values())), n))[:24]
    if not middle:
        raise ValueError("No complete two-hop paths")
    selected = set(middle)
    for n in middle:
        selected.update(k for k, _ in incoming[n].most_common(3))
        selected.update(k for k, _ in outgoing[n].most_common(3))
    ids = sorted(selected)
    index = {k: i for i, k in enumerate(ids)}
    counts = Counter()
    with gzip.open(edges, "rt", newline="") as stream:
        for row in csv.DictReader(stream):
            a, b = row["pre_root_id"], row["post_root_id"]
            if a in selected and b in selected:
                counts[index[a], index[b]] += int(row["syn_count"])
    graph = dict(dataset="FlyWire FAFB v783 · Princeton connections", ids=ids, roles=[flow[k] for k in ids],
                 edges=[[a,b,v] for (a,b),v in sorted(counts.items())],
                 sha256={p.name: file_digest(p) for p in map(Path,(nodes, edges))})
    validate_graph(graph)
    output.write_text(json.dumps(graph), encoding="utf-8")


if __name__ == "__main__":
    prepare(ROOT/"data/raw/node_df.csv", ROOT/"data/raw/connections.csv.gz")
