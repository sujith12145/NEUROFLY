# Development environment | 7 December 2026

## Measured runtime matrix

| Probe | Default Anaconda | Main .venv | Asset .gait-env |
| --- | --- | --- | --- |
| Python | 3.13.5 | 3.10.20 | 3.10.20 |
| NumPy | 2.1.3 | 1.26.4 | 1.26.4 |
| MuJoCo / dm_control | absent / absent | 3.17.0 / 1.0.50 | 3.2.3 / 1.0.23 |
| Flybody / FlyGym | absent / absent | 0.1.0 / absent | absent / 1.1.0 |
| dm-env / Gymnasium | absent / absent | 2.0 / absent | 2.0 / 1.4.0 |
| PyTorch | 2.13.0, CPU build | absent | absent |
| PyG / Lightning / dm-acme / SB3 | absent | absent | absent |
| TensorFlow / h5py | 2.20.0 / 3.12.1 | absent / 3.16.0 | absent / absent |

The full main-environment dependency list is in [requirements.txt](../requirements.txt). Installed Flybody distribution metadata gives Git revision d015e9bfe441bd90ae431bac24c55cb74bdbce26, matching the pin. Both project environments passed pip check. Actual MuJoCo walking and binocular rendering exercised the main environment. The gait environment was checked for installed versions and dependency consistency; gait asset generation was not rerun.

## Hardware and CUDA

Windows 11 Home Single Language, Intel Core i5-13420H, eight physical cores and twelve logical processors. Windows reported 16,473,976 KiB visible RAM (15.71 GiB) and 3,447,804 KiB free (3.29 GiB) at inspection. NVIDIA reported an RTX 4050 Laptop GPU, 6,141 MiB total and 5,912 MiB free, driver 576.88, with driver-reported CUDA capability 12.9. Free memory is a point-in-time reading. The base interpreter returned torch.version.cuda = None and torch.cuda.is_available() = False. The project interpreter has no Torch runtime. GPU device visibility alone does not establish CUDA training or binary compatibility with PyG.

## Dependency plan

1. Use the existing main interpreter explicitly for Phase 1. Keep OPENBLAS_NUM_THREADS at 1 for the small dense graph. The NumPy expert conversion already exists, so TensorFlow is unnecessary for inference.
2. Keep FlyGym asset production separate. Merging its older MuJoCo/dm_control pins risks altering contact physics, renderer behavior and previously measured gait. The default Python runtime also differs in Python and NumPy ABI.
3. For a future GPU experiment create a third environment. Select a supported Python, driver-compatible Torch wheel and matching PyG extensions as one tested combination. Resolve Acme, Lightning, pandas and logging dependencies only for upstream code paths that import them. No compatible full-stack tuple has been established locally.
4. Before training, test a CUDA tensor operation, a directed PyG forward/backward pass, a checkpoint round-trip and reproducibility of a small CPU reference action. Record versions, peak host/device memory and rollout throughput. Start with the 138-node subgraph. A dense 139,246-node float32 adjacency alone would require about 72 GiB; a full graph needs sparse operations.
5. Freeze the validated environment separately. Do not upgrade the working runtime to make an optional trainer import. No install, upgrade or uninstall was performed for this audit.

~~~powershell
.\.venv\Scripts\python.exe -VV
.\.venv\Scripts\python.exe -m pip check
.\.gait-env\Scripts\python.exe -m pip check
nvidia-smi --query-gpu=name,driver_version,memory.total,memory.free --format=csv
~~~

## Workspace initialization

The D: volume reported 63,056,162,816 free bytes (58.7 GiB) during initialization. The first local Git checkpoint is 8608986. Raw data and virtual environments remain external to the checkpoint. Existing tests exercise MuJoCo offscreen RGB rendering and rendering across HTTP request threads; the project has not benchmarked high-density city rendering or CUDA training.
