# Implementation roadmap | Phase 1 handoff

## First exact task and observed result

Execute the healthy controller against one stationary, visible food cue in an otherwise empty task arena. Use seed 41, turn off A*, keep the enclosing walls and floor, and remove the preset's insect before the first simulation step. Select the food with the normal destination command. Compare the active healthy parameters with the saved NPZ and verify the graph and checkpoint hashes before running. No injury, rewiring or adaptive update is applied to the tested controller. The existing model factory constructs other variants at startup; the runner selects only the healthy variant.

**Acceptance for this integration check:** the target is visible at reset, the fly moves physically toward it, the target remains stationary, and the simulator registers arrival before timeout. Capture the two camera pixel counts, image-derived bearing, actual turn/pace commands and measured range per update. Treat a single success as a functional result; multi-seed robustness is a separate question.

**Executed result:** seed 41 reached the target after 272 control steps (0.544 simulated seconds). Range decreased from 1.2111 cm to 0.1684 cm. The thorax traveled 1.1290 cm with zero recorded scene-contact events. The runner recorded 28 navigation updates. The first contained 51 left-eye target pixels and 73 right-eye pixels. Foot-ground contact is expected and is excluded from the obstacle contact counter. [Machine-readable trial](../results/phase1-food-41.json)

~~~powershell
cd D:\neurofly
$env:OPENBLAS_NUM_THREADS = '1'
.\.venv\Scripts\python.exe -m neurofly.audit --rebuild
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m experiments.healthy_food --seed 41
~~~

The runner writes results/phase1-food-41.json, exits unsuccessfully when acceptance fails and does not alter the original binocular study. This is a short inference check using the existing calibrated graph and walking expert. The original five-seed benchmark contained a moving insect and should be analyzed separately.

## Development gates

| Order | Next work | Evidence for advancement |
| --- | --- | --- |
| 1 | Repeat the frozen obstacle-free experiment on prespecified lateral offsets and fresh seeds. Add mirrored-target, occluded-target and vision-disabled controls. | Archive commands and outcomes for every condition, including failures. Determine how much performance depends on camera input. |
| 2 | Characterize the existing static/dynamic obstacle tasks. Match starting poses and obstacle timing. | Report collision-free arrivals as well as arrivals, blocked-route failures and slip. |
| 3 | Implement distance-band following and target reacquisition. | Measure dwell time in band, angular error while visible and latency after occlusion on unseen trajectories. |
| 4 | Add a procedural maze benchmark with independent layout seeds. Keep visual and map-goal conditions explicit. | Record exit success, revisits, time and contacts with and without the observed-map planner. |
| 5 | Evaluate true flight-to-platform contact in a separate supported flight task. | Require airborne start, measured approach speed, physical contact and sustained post-contact stability. |
| 6 | Train learned image representations, then benchmark imitation and clipped multi-task PPO in the isolated GPU environment. | Verify a minimal GPU batch, checkpoint restart and held-out closed-loop gain before scaling. |
| 7 | Freeze competent healthy checkpoints. Run matched damage, conventional fine-tuning, random rewiring and adaptive repair. | Multiple independent checkpoints and lesions, budgets, uncertainty and recovery only when damage produces measurable loss. |
| 8 | Connect accepted scientific outputs to the existing explorer, analytics, controls and final demonstration. | Every displayed comparison resolves to the same graph, checkpoint, trial, time and physical observation. |

The highest-priority research risk is attribution. The walking expert supplies the gait, the visual target has a conspicuous artificial cue, and a largely frontal target can be reached with limited steering. Independent direct-GNN walking, biological visual-node mapping and signed full-model reproduction each need distinct tests. The paired cue experiment is complete for five obstacle-free mirrored layouts. The occlusion, distractor and mission generalization tests remain separate gates. See [navigation validation](NAVIGATION_VALIDATION.md) for measured outcomes.

## Master project phase status

| Phase | Available evidence | Outstanding acceptance work |
| --- | --- | --- |
| 1. Foundation | Source, data, runtime, architecture and risks inventoried. The graph rebuild and archived results were checked. | Full upstream model files and compatible weights remain external dependencies. |
| 2. Healthy fly | Obstacle-free stationary food reached with head-camera observations, a frozen graph steering policy and expert walking. Mirrored cue ablation completed. | Independently controlled gait, richer visual features and systematic robustness. |
| 3. Moving obstacles | Real colliders, editing, camera food trials and ray-based avoidance exist. | Demonstrate repeatable collision-free success for difficult trajectories and occlusions. |
| 4. Following and maze | Flank clearance enabled sustained tracking on four paired obstacle trials. Two trials had contact before successful tracking. The seeded maze pilot reached one distinct exit layout. | Evaluate new obstacle trajectories, collision-free tracking, sustained occlusions and distinct held-out mazes. |
| 5. Landing and multi-task RL | The workspace contains an airborne Flybody expert and a single-task graph PPO pilot. | Validate physical landing contacts and stability, then verify multi-task training and checkpoint restart. |
| 6. Damage and recovery | Existing injury, fine-tuning and rewiring operators have paired pilot results. | Freeze a competent mission baseline and estimate recovery across independent lesions and checkpoints. |
| 7. Living city | An offline 3D city with visual agents is available. | Bind city geometry, traffic and weather to physical observations, collision handling and measured outcomes. |
| 8. Analytics and demo | Dashboard, scientific replay, graph inspection and research reports exist. | Connect validated missions and matched recovery evidence in one reproducible final demonstration. |
