# Codebase audit | 7 December 2026

## Scope and evidence

The audit covered the project-owned Python, HTML, JavaScript, launchers, scripts, nine test files, configuration, research notes, asset notices, raw data and result directories in the supplied Windows workspace. Installed environments were inspected through runtime probes and package metadata. Generated archives and the minified renderer were inventoried as artifacts. At initial inspection this directory had no Git metadata. No existing project files were deleted, dependencies changed or production modules moved.

## Scientific inventory

| Area | Evidence and interpretation |
| --- | --- |
| Connectome | The raw FAFB v783 Princeton connection export contains pre/post root IDs, neuropil, synapse count and transmitter type. The node table includes root ID, flow, class, cell type, side and morphology fields. The builder selects 24 intrinsic neurons and their strong afferent/efferent partners. It aggregates every internal directed pair. |
| Active graph | The JSON contains ordered decimal-string IDs, one flow label per ID, indexed directed edges with integer counts, a dataset label and the raw file hashes. It has 54 afferent, 24 intrinsic and 60 efferent nodes. Its 705 directed edges represent 50,412 counted synapses, with 5–1,074 per pair and zero self-pairs. Transmitter signs, individual synapse coordinates and cell morphology are absent from the processed graph. |
| Graph controller | NumPy stores a dense target-by-source weight matrix. Each edge starts with a positive log-count, normalized by incoming weight. A learned or fitted sensory encoder drives afferents. Three recurrent tanh updates retain scalar per-node state. Live masks implement ablation. The efferent readout produces bounded commands. |
| Physical interfaces | Direct locomotion uses 185 oscillator/proprioceptive features and a 59-action readout. Navigation uses eight engineered steering features and two outputs. A Flybody walking expert maps the requested pace and turn through short local movement references to 59 joint/adhesion controls. Physics supplies measured poses, contacts and gait statistics. |
| Vision | The binocular task renders two 80×80 RGB head-camera images and estimates bearing from magenta pixels and camera calibration. Other scenes mostly sense colored surfaces with 52 horizontal range rays. Range, expansion and obstacle cues coexist with image bearing. The mapping into afferents is engineered. |
| Learning | Local PPO samples Gaussian motor latents, uses a linear critic, GAE and a clipped actor update on the motor decoder. Parameter search, population search and supervised walking imitation are separate baselines. The navigation model fits a readout on synthetic visual-servo examples. End-to-end visual PPO, resumable multi-task training and natural-food classification remain open. |
| Injuries and recovery | The existing code supports neuron loss, directed edge removal/weakening, named targets, readout tuning, ranked or random new edges and a separate activity-guided bypass search. Navigation studies use one fixed lesion and three paired rock layouts. This limits claims about recovery across injuries. |
| Checkpoints | Before this audit, results contained 59 NPZ files: 44 locomotion model states, two walking-imitation model states, 12 trajectory archives and one binocular steering model. The navigation pilot fits/caches model variants in memory; the Phase 1 check compares the healthy arrays against its saved checkpoint. No upstream FlyGM Lightning checkpoint, optimizer-state archive or matching full-model configuration was found. |
| External model assets | Raw storage contains the walking, flight, vision-bumps and vision-trench TensorFlow SavedModels. Walking and flight also have converted NumPy actors. The flight ZIP includes an HDF5 flight dataset and wing pattern. Presence of the two vision SavedModels does not establish that their inference paths work here. |
| Entry points | Two Windows launchers start the local web and Tk consoles. The Python server, browser page and desktop client call the same scientific navigation layer. The separate offline Three.js city uses baked gait cycles and simplified dynamics. Its animation cannot establish physical navigation performance. |
| Configuration | requirements.txt pins the scientific stack and Flybody revision. Scenario defaults, seeds, trainer budgets and CLI parameters live in Python. The workspace also has .gitignore, asset credits and license notices. No project-level packaging manifest, CI configuration or environment lock for the complete upstream training stack was found. |

See the [module-by-module ownership map](ARCHITECTURE.md), [environment probes](DEPENDENCY_REPORT.md), [historical measurements](../RESEARCH.md) and [navigation protocol](../NAVIGATION.md).

## FlyGM reuse decision

| Disposition | Component | Required work or limit |
| --- | --- | --- |
| Direct reuse | Upstream flow annotations and ID convention; the existing local Flybody install, physical models, expert assets and graph processing | Preserve data release, graph order, observation order and action scaling. The local graph and experts already have working entry points. |
| Adapt | The review snapshot's graph loader, shared message-passing design, signed edge profile interface, normalization and imitation training | Put an upstream adapter in an isolated environment. Verify dimensions, signed weights and normalized observations against a matching checkpoint before connecting an actor. A raw edge attribute alone does not ensure that weights affect messages. |
| Adapt with validation | Upstream training examples and rollout wrapper | The reviewed pretraining example selects GraphSAGE, while the published FlyGM uses a custom backbone. The reviewed post-training script differs from local clipped PPO. Preserve and label those variants explicitly. |
| New development | Learned binocular features, continuous following-distance objective, held-out maze generator, flight-to-contact controller, resumable visual RL and independent lesion cohorts | Gate these on the healthy reference experiment; retain the working NumPy and expert-assisted baselines. |
| Missing for paper replication | Full signed edge preprocessing/profile, compatible trained weights and hparams, expert imitation action distributions, matching walking references and normalization | Local FlyWire counts and Flybody actor files cannot substitute for these assets. The full paper policy expects 1,253 features and 59 actions. |

The project page still marks code release as forthcoming. Direct access to the anonymous README through the web reader failed during this audit. File-level details above are attributed to the prior workspace inspection, not to a new checkout. [Authors' project page](https://lnsgroup.cc/research/FlyGM/) · [Earlier source and license inspection](../FLYGM-AUDIT.md)

## Licensing and provenance

The asset directory includes the Three.js MIT and FlyGym Apache 2.0 notices. The credits identify the Poly Haven textures as CC0. The earlier inspection identifies FlyGM review code as MIT and Flybody as Apache 2.0. A top-level license for NEUROFLY itself was not found. Preserve upstream notices and verify distribution terms for each FlyWire export and expert-weight release before redistribution. [Asset provenance](../neurofly/arena/CREDITS.md)

## Verification

The workspace arrived without Git metadata. Subsequently, baseline commit `8608986` captured the available scientific implementation and commit `bc57dda` added the visual control and the first physical mission pilots. The inventory and original suite count below describe the baseline. [Subsequent validation](NAVIGATION_VALIDATION.md)

The active graph rebuilt byte-for-byte. SHA-256 was bfe24aa049277b75ede9ee6641713752e8d1a1e63b09f7cfd3416c2dc2942b79. The archive checker verified source hashes, tensor shapes and score summaries for eight experiments, 44 checkpoints and 132 held-out episodes. Zero of those eight legacy reports includes a processed-graph digest, so their original node order remains uncertified. The current test suite completed with 22 passes and exit status zero. It covers graph invariants, injuries, repair, gait, population search, imitation, physical navigation, occlusion, route planning and binocular camera handling across request threads.

Historical results include expert locomotion and airborne flight, failed independent walking gates, a five-seed binocular food study with a moving insect and paired damage/repair runs. Following a moving object to first arrival differs from maintaining a following distance. A ground pad approach differs from an airborne landing. The separate fresh, obstacle-free trial is recorded in the [implementation roadmap](IMPLEMENTATION_ROADMAP.md).
