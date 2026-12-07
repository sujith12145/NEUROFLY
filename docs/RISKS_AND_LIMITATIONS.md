# Risks and limitations

| Risk | Consequence | Required evidence or control |
| --- | --- | --- |
| Near-frontal food targets | A fly moving mostly forward can arrive without making effective use of visual direction. | Mirror target positions, disable only target signals, compare first commands and final outcomes. |
| Shared expert gait | Navigation success establishes high-level steering and pace control. Independent walking remains unverified. | Keep direct graph and assisted conditions separate; require sustained contact-based gait across held-out trials. |
| Marker color and range rays | Localizing a distinctive rendered tag is easier than natural food recognition. Geometric depth grants idealized sensing. | Vary lighting, materials and distractors; compare camera-only and camera-plus-range policies. |
| A single lesion or checkpoint | Repetitions across layout seeds can understate uncertainty about neural recovery. | Independently sample lesions and checkpoints, pair evaluations and report uncertainty at those levels. |
| Rewiring plus refitting | A readout fit can explain an apparent recovery. | Fixed injury, matched readout tuning, random and ranked rewiring controls; log edges, budgets and training samples. |
| Incomplete upstream assets | Published whole-brain results cannot be reproduced with the local subgraph. | Obtain signed profile, normalization, matching checkpoint and task inputs; verify tensor and action parity. |
| GPU and memory limits | GPU training and full-graph throughput are unbenchmarked. | Preserve CPU baseline, use an isolated CUDA environment, profile realistic sparse batches. |
| Collision and landing definitions | Reaching a marker can include obstacle contact. Ground pad approaches measure walking only. | Report contact-free arrivals and verify airborne approach, impact and stable support in a separate flight task. |
| Duplicate small maze layouts | Two seeds can produce identical physical walls and exits. | Group results by distinct geometry before making maze generalization claims. |
| Renderer resource exhaustion | Concurrent large offscreen contexts can return blank camera images. | Use the compact renderer for paired eye experiments, reject empty frames and report the rendering profile. |
| City presentation | Offline city animations and scientific physics currently have separate state. | Require synchronized physics poses, collision geometry, eye observations and experiment logs before scientific city claims. |
| Reproducibility and licensing | Large raw files are external to Git; legacy reports lack a processed graph digest. | Check release terms and raw/processed hashes, save immutable manifests with future reports. |
