import argparse
import copy
import json
import os
import time
import uuid
from pathlib import Path

import numpy as np
from PIL import Image
from .graph import GRAPH, ROOT, file_digest, load_graph
from .controller import Controller, damage, rewire, target_damage
from .simulation import Arena
from .ppo import train_ppo
from .functional import bypass_path
from .population import train_population


def optimize(start, arena, seeds, steps, proposals, mutate):
    best = copy.deepcopy(start)
    def evaluate(model):
        return np.mean([arena.run(model, seed, steps)[0]["score"] for seed in seeds])
    score = evaluate(best)
    for _ in range(proposals):
        candidate = mutate(best)
        value = evaluate(candidate)
        if value > score:
            best, score = candidate, value
    return best


def experiment(seed=7, kind="synapse", fraction=0.2, steps=100, proposals=4, budget=4, video=True, trainer="search", objective="displacement", targets="", remaining=.2, motor_base="direct"):
    if kind not in ("neuron","synapse","weaken") or not 0 <= fraction <= 1:
        raise ValueError("Invalid damage setting")
    if min(steps, proposals, budget) < 1 or not 0 <= seed <= 2**32-10000:
        raise ValueError("Invalid experiment limits")
    if not isinstance(targets,str) or not 0 <= remaining <= 1:
        raise ValueError("Invalid custom damage settings")
    graph = load_graph()
    graph_digest = file_digest(GRAPH)
    arena = Arena(objective,motor_base)
    rng = np.random.default_rng(seed)
    base = Controller(graph, arena.features, arena.actions, rng)
    if targets.strip():
        fraction = target_damage(copy.deepcopy(base),graph,kind,targets,remaining)
    def tune(parent):
        model = copy.deepcopy(parent)
        model.decoder += rng.normal(0,0.12,model.decoder.shape)
        model.encoder += rng.normal(0,0.06,model.encoder.shape)
        return model
    fit = [seed+1, seed+2]
    if trainer not in ("ppo","search","population"):
        raise ValueError("Unknown healthy trainer")
    if trainer == "population":
        healthy = train_population(base,arena,fit,steps,proposals,rng)
    elif trainer == "ppo":
        healthy = train_ppo(base,arena,fit,steps,proposals,rng)
    else:
        healthy = optimize(base,arena,fit,steps,proposals,tune)
    broken = copy.deepcopy(healthy)
    if targets.strip():
        target_damage(broken,graph,kind,targets,remaining)
    else:
        damage(broken,kind,fraction,rng,remaining)
    models = {"healthy":healthy,"damaged":broken}
    cost = {}
    for method in ("fine_tuned","rewired","random_rewiring"):
        begin = time.perf_counter()
        def mutate(parent):
            if method == "fine_tuned":
                return tune(parent)
            candidate = copy.deepcopy(broken)
            rewire(candidate, healthy, rng, budget, method == "rewired")
            return candidate
        models[method] = optimize(broken,arena,fit,steps,proposals,mutate)
        cost[method] = time.perf_counter()-begin
    if objective == "gait":
        begin = time.perf_counter()
        def selection_score(model):
            return np.mean([arena.run(model,s,steps)[0]["score"] for s in fit])
        best = broken
        best_score = selection_score(broken)
        tested = 0
        for candidate in bypass_path(healthy, broken, arena, fit, steps, min(budget,proposals)):
            tested += 1
            candidate_score = selection_score(candidate)
            if candidate_score > best_score:
                best, best_score = candidate, candidate_score
        models["activity_rewiring"] = best
        cost["activity_rewiring"] = time.perf_counter()-begin
    folder = ROOT/"results"/uuid.uuid4().hex
    folder.mkdir(parents=True)
    report = dict(id=folder.name,motor_base=motor_base,targets=targets,remaining=remaining,objective=objective,video=video,trainer=trainer,seed=seed,damage=kind,fraction=fraction,steps=steps,proposals=proposals,budget=budget,
                  dataset=graph["dataset"],inputs=arena.keys,features=arena.features,actions=arena.actions,
                  graph_sha256=graph_digest,source_hashes=graph["sha256"],selection_seeds=fit, evaluation_seeds=[seed+101+i for i in range(3)],methods={})
    for name, model in models.items():
        episodes = []
        for i,s in enumerate(report["evaluation_seeds"]):
            episode, frames = arena.run(model,s,steps,capture=video and i==0)
            episodes.append(episode)
            if frames:
                images = [Image.fromarray(f) for f in frames]
                images[0].save(folder/(name+".gif"),save_all=True,append_images=images[1:],duration=80,loop=0)
        np.savez_compressed(folder/(name+".npz"), **vars(model))
        report["methods"][name] = dict(episodes=episodes,mean=float(np.mean([e["score"] for e in episodes])),
            edges_changed=int(np.count_nonzero(model.w!=broken.w)) if name not in ("healthy","damaged") else 0,
            seconds=cost.get(name,0),disabled=np.flatnonzero(~model.live).tolist())
    if objective == "gait":
        report["activity_calibration_episodes"] = len(fit)
        report["activity_proposals_tested"] = tested
    healthy_score = report["methods"]["healthy"]["mean"]
    damaged_score = report["methods"]["damaged"]["mean"]
    for result in report["methods"].values():
        result["recovery_pct"] = 100*(result["mean"]-damaged_score)/(healthy_score-damaged_score) if healthy_score-damaged_score>1e-9 else None
    temp = folder/"partial.json"
    temp.write_text(json.dumps(report, allow_nan=False))
    os.replace(temp, folder/"report.json")
    return folder


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for key,default in dict(seed=7,steps=100,proposals=4,budget=4).items():
        p.add_argument("--"+key,type=int,default=default)
    p.add_argument("--objective", choices=("displacement","gait"), default="displacement")
    p.add_argument("--trainer", choices=("search","ppo","population"), default="search")
    p.add_argument("--motor-base",choices=("direct","expert_walk","expert_run"),default="direct")
    p.add_argument("--targets",default="")
    p.add_argument("--remaining",type=float,default=.2)
    p.add_argument("--fraction",type=float,default=.2)
    p.add_argument("--kind",choices=("neuron","synapse","weaken"),default="synapse")
    p.add_argument("--no-video",action="store_true")
    args=vars(p.parse_args())
    print(experiment(video=not args.pop("no_video"),**args))

