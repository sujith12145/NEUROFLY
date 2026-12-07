# NEUROFLY implementation roadmap

## Starting point, 6 December 2026

The next scientific milestone is a healthy fly that walks under direct graph control across held-out episodes. Every damage and repair result depends on knowing which controller produced the gait. In the archived direct-control gait pilots, none of 54 evaluations passed the stepping screen. With the Flybody walking expert supplying the base action, all 18 passed, but the healthy and damaged mean scores were 1.826 and 1.828. That trial has no measurable loss to recover. The physical flight demonstration begins airborne. Takeoff, landing and connectome-controlled flight each require separate evidence. [Measured results](RESEARCH.md)

## Upstream integration decision

Reuse Flybody's pinned model, actuator limits, contacts and observation interface. Retain the existing NEUROFLY graph builder, NumPy controller, injury operators, saved checkpoints and paired evaluation harness as a reproducible local baseline. The local experiment maps 185 features to 59 walking actions through three scalar message-passing updates on a selected 138-node graph. It uses positive count-derived weights.

The FlyGM walking model described in the paper uses 32-channel nodes, four layers and signed weights. The released example pretraining configuration selects a different backbone. Replaying the authors' model requires the matching graph order, signed edge profile, observation normalization, model configuration, weights and reference task inputs. Its imitation pipeline also expects expert action distributions. A file with 59 compatible outputs alone cannot establish policy compatibility. Keep any upstream reproduction in a separate environment and record the source revision, dependency versions and tensor shapes before importing weights. The release inspection specifies individual files, requirements and missing inputs. [Inspection and installation findings](FLYGM-AUDIT.md) · [FlyGM paper](https://arxiv.org/html/2602.17997v3) · [Authors' project](https://lnsgroup.cc/research/FlyGM/)

## Prioritized implementation and acceptance criteria

| Priority / phase | Work and dependencies | Evidence required to advance |
| --- | --- | --- |
| P0 · 1. Inspect FlyGM | Record the architecture, training and data contracts and artifact availability. Recheck upstream availability before a reproduction attempt. | Source inspection linked above. Reserve a reproduction claim for a loaded matching checkpoint and a reference rollout. |
| P0 · 2. Environment | Preserve the pinned Python 3.10 CPU path. Add a clean-install smoke run and machine manifest for future runs. Isolate any Torch/PyG or CUDA experiment. | A fresh environment loads the graph, resets Flybody and executes a finite action. Record package versions and simulator timestep. |
| P0 · 3. Connectome | Rebuild the v783 subgraph, validate directed edges and roles, bind new experiment reports to the processed graph digest. Keep root IDs as strings. | Independent rebuild has identical bytes. Invalid endpoints, repeated edges and invalid counts fail validation. |
| P0 · 4. Controller | Check directed propagation, reset of recurrent state, action bounds and checkpoint replay. Use the fixed Flybody expert to generate training targets for a direct graph policy. Split complete trajectories before fitting. | Replayed actions agree within a recorded tolerance. Report held-out motor error and closed-loop behavior separately. |
| P0 · 5. Virtual fly | Use the physical walking task to record contact, slip, posture, displacement and termination. Treat fast walking and airborne flight as separate tasks with their own units and actuator contracts. | Synchronize measured pose and foot contacts in one replay. Establish per-mode duration, travel, speed and failure reason. |
| P0 · 6. Healthy baseline | Compare expert only, frozen expert plus residual, and direct GNN from the same starting conditions. Freeze the gait screen before evaluating. | Proposed development gate: a direct policy completes 500 control steps and passes the existing gait screen on at least four of five prespecified evaluation seeds. Publish every episode, inspect foot placement and confirm on fresh seeds before a research claim. |
| P1 · 7. Damage | From the same frozen healthy checkpoints, apply random and root-ID-targeted injuries. Start with zero, moderate and severe injury. Save affected IDs, strengths, lesion seeds and effective edge changes. | Zero damage reproduces baseline. Disabled neurons remain silent throughout the rollout. Estimate paired loss across independent lesions, retaining null effects. |
| P1 · 8. Rewiring | Reuse ranked, random and activity-guided repair. Keep disabled neurons unavailable and distinguish added edges from restored weights. | Verify allowed edges and budget. Log proposals, accepted edges, calibration rollouts, simulator steps and time per method. |
| P1 · 9. Recovery experiments | Compare untreated damage, fine-tuning, ranked, random and activity-guided repair. Include healthy and zero-budget controls. Match selection information and budgets or explicitly report differences. | A frozen manifest specifies checkpoints, lesions, seeds and evaluation horizon. Report paired raw differences, uncertainty across independent checkpoints/lesions, and recovery percentage only for a positive loss. |
| P2 · 10. Analytics and experiment management | Extend completed run folders with schema version, environment manifest and synchronized telemetry. Track queued, running, failed and completed states. | Interrupt and retry one run. Recompute the displayed summary from episode files. Show axes, units, condition, seed and failure reason. |
| P2 · 11. 3D application | Extend the existing viewer with selectable graph nodes and edges, recorded activity and per-mode physical replays. Build larger terrain in measurable, repeatable scenarios with collision geometry. | Selecting a neuron resolves its root ID and measured state at the selected time. Show which scenes support physics experiments. Benchmark frame time on the demonstration machine. |
| P2 · 12. Integration | Bind the viewer to the run, checkpoint, graph digest, physics time and camera. Connect custom faults to the scientific runner and retain their manifests. | A submitted lesion appears in the saved experiment; scrubbing a frame retrieves matching pose, actions, neural state and contacts. An archived run opens offline. |
| P3 · 13. Demonstration | Package setup, methodology, tests, performance measurements and a report generated from completed runs. Include an example with a null result. | Repeat the workflow on a clean installation and regenerate a comparison and its report from saved artifacts. Document remaining scientific limitations. |

## Next executable work package

1. Capture paired expert observations and actions from separate walking trajectories. Store both policy inputs and the local graph features for each physics step, with seed, timestep, expert identity and action scaling.
2. Fit the direct GNN encoder and readout on training trajectories. Compare to a constant-action baseline on validation trajectories. Record drift when the GNN drives the body for increasingly long rollouts.
3. Freeze a candidate and evaluate the phase 6 gate. Publish individual outcomes, contact timelines and matched videos, including falls. If it fails, use the first sustained slip or posture divergence to diagnose the next revision.
4. After the healthy gate, freeze the lesion and repair study design before looking at held-out scores. Archive unsuccessful runs along with successful ones.

## Verification and handoff

Run from the project directory in Windows PowerShell. The rebuild uses a temporary directory and compares the result with the active graph. The audit checks raw digests, flow indices, checkpoint dimensions, finite weights and consistency of episode score means. Older reports contain source hashes and lack a processed graph digest, so their exact original node ordering cannot be certified retrospectively.

~~~powershell
.\.venv\Scripts\python.exe -m neurofly.audit --rebuild
.\.venv\Scripts\python.exe -m pytest -q
~~~

To run a new direct-control gait pilot and inspect the resulting saved comparison:

~~~powershell
$env:OPENBLAS_NUM_THREADS = '1'
.\.venv\Scripts\python.exe -m neurofly.experiment --motor-base direct --objective gait --kind synapse --fraction 0.2 --seed 7 --steps 220 --proposals 8 --budget 4
.\.venv\Scripts\python.exe -m neurofly.audit
.\.venv\Scripts\python.exe -m neurofly.export
.\Start-NEUROFLY.cmd
~~~

This increment touches the graph loader and experiment report writer, adds the archive audit and graph regression tests, and links this roadmap from the README. Current archive inventory: eight completed experiments, 44 model checkpoints and 132 held-out episodes. The graph rebuild returned the same SHA-256 digest as the stored graph. The local test suite passed all 15 tests. Upstream checkpoint availability and independent GNN walking remain open. At each milestone record commands, files changed, tests passed or failed, experiment IDs, blockers and the next scientific question.

## Walking milestone update

The variable-speed imitation study completed the trajectory capture, encoder/readout fit, held-out comparisons and checkpoint replay. All 17 software tests passed. The healthy gait criterion failed on all five direct-controller trials. New files include the imitation trainer, paired plotting command, regression tests, and the saved study artifacts. The walking environment now accepts a common reference speed, and checkpoint replay reads the study settings. The README contains the reproduction commands. The next walking milestone is corrective imitation from student-visited states followed by evaluation on new seeds and speeds. [Measurements and paired replays](RESEARCH.md#independent-walking-from-demonstrations)

## Navigation research increment

The navigation task uses expert-assisted articulated walking and a separate visual graph policy. The standalone desktop and browser consoles share the same simulator. Sensor occlusion, environmental edits, damage persistence, grid detours and neural commands have regression coverage. The two planner settings produced 46 physical evaluations. The obstacle comparison regained arrivals after repair; continuous collision-free travel and recovery from sudden blockage remain open. [Methods and reproduction](NAVIGATION.md) · [Navigation findings](RESEARCH.md#autonomous-visual-navigation)
