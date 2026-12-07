# NEUROFLY

## FlyGM baseline inspection · 3 December 2026

The authors released enough code to inspect the graph loader, neural controller and walking environment interface. Replaying their trained walking policy still requires its weights and matching configuration. The current lab page marks the public code release as forthcoming. An earlier project page links to the accessible anonymous review snapshot. This inspection uses that snapshot and version 3 of the paper. [Review repository](https://anonymous.4open.science/r/flygm/) · [Authors’ review link](https://sites.google.com/view/flygm) · [Current project page](https://lnsgroup.cc/research/FlyGM/) · [Paper](https://arxiv.org/html/2602.17997v3)

### What the snapshot implements

| File under `src/flygm/` | Behavior relevant to NEUROFLY |
| --- | --- |
| `connectome.py` | Maps FlyWire root IDs to contiguous indices, builds directed pre-to-post edges, encodes synapse counts and neurotransmitter types, and caches the graph and flow masks. |
| `flygm_message_passing.py` | Sums incoming messages, optionally weighted, and combines them with trainable per-neuron descriptors through a shared update network. |
| `flygm.py` | Encodes observations at afferent nodes, advances the recurrent node state, and decodes efferent activity into Gaussian action means and standard deviations. The custom backbone is selectable with `model_type="FlyGM"`. |
| `utils.py` | Implements observation normalization, Gaussian imitation loss and a loader for expert observations and action distributions. |
| `train_pre.py` | Starts supervised imitation training. Its example selects **GraphSAGE with 16 node channels**. The paper’s walking FlyGM uses the custom backbone, 32 node channels and four message-passing layers. |
| `train_post.py` | Connects a checkpoint to Flybody and an Acme-wrapped walking environment. The reviewed update uses a one-step temporal-difference advantage and a log-probability policy loss. The declared PPO clip range and GAE parameter are unused. |

The v3 paper evaluates signed edge weights. The review model reads those from a separate `edge_profile` CSV with `pre_idx`, `post_idx` and `weight`. With the loader’s ordinary edge list, the controller sets its edge weights to `None`. This matters for the proposed synapse-weakening experiment because editing stored edge attributes alone would leave the controller’s messages unchanged. [Controller](https://anonymous.4open.science/r/flygm/src/flygm/flygm.py) · [Imitation script](https://anonymous.4open.science/r/flygm/src/flygm/train_pre.py) · [Post-training script](https://anonymous.4open.science/r/flygm/src/flygm/train_post.py) · [Paper, Appendix G](https://arxiv.org/html/2602.17997v3#A7)

### Data and trained artifacts

| Resource | Inspection result |
| --- | --- |
| Neuron annotations and index mapping | Read both released CSVs. Each has 139,246 unique root IDs. The ID sets and row order agree, and indices cover 0–139,245. The flow labels give 19,262 afferent, 118,496 intrinsic and 1,488 efferent neurons. |
| Directed connections | The README specifies the **FAFB v783** `connections_princeton.csv` export from FlyWire. The loader expects it as `connections.csv` and reads `pre_root_id`, `post_root_id`, `syn_count` and `nt_type`. This table is distributed separately. |
| Weighted graph | The review tree contains the node and index CSVs. A signed edge profile matching the published full model remains to be obtained or reconstructed and validated against the authors’ preprocessing. |
| Imitation training | Stage one needs observations shaped `(episodes, time, 1253)` plus expert action means and standard deviations, each shaped `(episodes, time, 59)`. The example supplies placeholder paths. |
| Trained walking rollout | The post-training example expects a Lightning checkpoint, its `hparams.yaml` and an HDF5 walking reference. These files are absent from the inspected tree. The README describes checkpoint publication as future work. |

The review snapshot carries an MIT code license. Flybody uses Apache 2.0. Consult the terms attached to the particular FlyWire export before redistributing the data. [FlyGM README](https://anonymous.4open.science/r/flygm/README.md) · [FlyWire dataset and download guide](https://codex.flywire.ai/faq?dataset=fafb) · [Flybody repository](https://github.com/TuragaLab/flybody)

### Installation requirements

- **Simulator.** Use TuragaLab’s Flybody repository for the Python task `flybody.fly_envs.walk_imitation`. Its core package declares Python 3.10 or newer, NumPy 1.26.4, dm_control, h5py, pytest and mediapy. The upstream core install from a clone is `python -m pip install -e .`. Its documented environment uses Python 3.10. The Menagerie model assets alone do not provide the task. [Flybody installation](https://github.com/TuragaLab/flybody#installation) · [Package manifest](https://raw.githubusercontent.com/TuragaLab/flybody/main/pyproject.toml)
- **Controller.** The FlyGM README requests PyTorch, torchvision, torchaudio, PyTorch Lightning and PyTorch Geometric after Flybody. The loader imports pandas, the training scripts use TensorBoard logging, and the rollout imports DeepMind Acme wrappers. Flybody’s core installation omits Acme. FlyGM supplies no environment lock or verified Python, Torch, PyG and CUDA version tuple. [FlyGM install notes](https://anonymous.4open.science/r/flygm/README.md) · [Rollout imports](https://anonymous.4open.science/r/flygm/src/flygm/train_post.py)
- **Paths and hardware.** The training scripts import `flygm.*` from the `src` directory, but the snapshot has no install manifest. Put the snapshot’s absolute `src` path on `PYTHONPATH`, resolve the model’s relative data/cache paths, and supply the training assets before using those scripts. Both trainers explicitly select a GPU. CPU simulator validation can run independently of them. [Source tree](https://anonymous.4open.science/r/flygm/src/flygm/) · [Flybody walking example](https://github.com/TuragaLab/flybody#getting-started)
- **This laptop.** The active Anaconda interpreter reported Python 3.13.5 and NumPy 2.1.3, which differs from the Flybody NumPy pin. Use a separate Python 3.10 environment for the first simulator test. Compatibility of the entire training stack still needs a runtime check.

### First reproduction check

Start with Flybody core: reset `walk_imitation()`, record the ordered observation keys and shapes, and take a bounded 59-component action. The default task can run without a reference file. Then compare the ordered observation layout, preprocessing and action scaling against the training configuration. The published walking policy expects **1,253 observation values and 59 actions**. Once compatible weights and configuration are available, carry the policy’s recurrent state across steps and record a healthy walking rollout before introducing damage. [Walking environment](https://raw.githubusercontent.com/TuragaLab/flybody/main/flybody/fly_envs.py) · [Paper, Appendix A](https://arxiv.org/html/2602.17997v3#A1)

Verification completed here covered static inspection of all six Python modules and row-level validation of the two released metadata tables. Dependency installation, graph construction from the external edge table, MuJoCo execution and trained locomotion remain unverified.
