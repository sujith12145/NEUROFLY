# Visual navigation laboratory

Double-click **Start-Navigation.cmd** for the network-free Windows console. Start **Food**, leave the controller healthy and press **Go**. Click a colored object on the map to select it, or click empty space to place a waypoint. The dark-green path records the thorax's measured position. A blue polyline shows an available A* detour. The amber segment shows the short movement reference currently requested of the walking expert. Select **Left eye**, **Right eye**, **Combined eyes** or **Motion** to inspect measured ranging channels. **Visual field** places the rays on the map.

**Live demonstration.** Load **Rocks**, seed 41, difficulty 1. Start the trial and pause it. Use **Insert crossing insect**, or open **Environment editor** to add, rotate, reposition or resize a collider, choose its motion and change its speed. Resume and compare the sensed obstacle and motor commands. Repeat the same scene and seed for healthy, damaged, fine-tuned and rewired controllers, loading the scene before selecting each controller. **Compare controllers** displays the archived paired experiment. **Save trial** exports the current trajectory, state, environment and sensor snapshot. Selecting a controller mid-episode changes the following actions. Use a reset for comparisons from the same initial conditions.

The browser version is available at /navigation on the local NEUROFLY dashboard. The desktop application calls the same simulator directly. The live camera renders MuJoCo on demand. Simulated seconds can take longer than wall-clock seconds. Selecting a scenario or difficulty takes effect on load/reset.

## Sensing and control

Two displaced eye origins cast 26 horizontal rays each. They cover left and right azimuths up to 150 degrees, with a 3 cm range limit. MuJoCo returns the nearest intersected experimental surface, including walls. Occlusion therefore hides a destination. An artificial visible color tag distinguishes a selected object. The model uses simulator-supplied surface classification for obstacles. Ray depth is an idealized geometric cue. This is an engineering model of wide-field sensing with one row of facets per eye. Spatial luminance contrast and signed neighboring-facet motion are available for inspection. The controller consumes target bearing and visibility, lateral obstacles, range expansion, and previous steering. The fly literature motivates visual modulation of walking speed. [Original visual-control experiment](https://www.sciencedirect.com/science/article/pii/S089662731830936X)

The 138-node FlyWire-derived graph updates recurrent activity and computes two commands every 20 ms. Its readout trains on 4,200 synthetic sensory examples from a documented local avoidance rule. For a visible threat, A* plans on a 0.09 cm grid from recent ray-hit locations, with clearance around observed surfaces and an estimated goal from the last visual sighting. Unseen space is treated as traversable. Obstacle observations expire after 0.32 s. The computed waypoint supplies a bearing to the graph, and the graph still computes both motor commands. A stall detector uses measured progress and the less obstructed visual side to request a temporary lateral subgoal. Steering and pace specify a short-horizon reference calculated from the current physical pose. The released Flybody walking expert converts the reference and proprioception into 59 actuator commands every 2 ms. MuJoCo advances the articulated body and solves contacts with the edited scene. The map uses world coordinates for commands and evaluation. The neural policy receives the optical target observations. The visual tags, local planner and expert gait are engineering assistance. Independent graph-controlled walking remains a separate open milestone.

The landing-pad scenario tests walking up to a platform marker. The navigation study covers ground locomotion. Other insects, rocks, leaves and platforms use simple geometric proxies. Independent objects have prescribed motion, including repeatable seeded wandering. They interact with the fly as kinematic colliders.

## Protocol and measurements

Arrival means the thorax comes within 0.17 cm of the commanded marker. A trial ends after arrival, simulator termination or 2.4 simulated seconds. The map spans x = -1 to 3 cm and y = -1.4 to 1.4 cm. Difficulty adds a moving obstacle or changes clearance. Editing the goal in a live run changes the task, so repeatable comparisons use untouched scenarios.

Each episode records success, elapsed time, traveled distance, contact onsets, distance to the target, mean visible target bearing error, mean range, local replans, blockage time and trajectory. Efficiency measures endpoint displacement divided by path length on arrival. A collision count represents distinct contact episodes with physical scene objects or boundaries. Sustained contact counts once, while sensor chatter can produce extra contact onsets. A collision-free avoidance success requires a visible near obstacle, arrival and zero contact events. For blocked trials, time from insertion to arrival measures recovery latency. Failed trials have no recovery latency.

The paired comparison uses a single 25% neuron lesion and three held-out layouts, seeds 41, 42 and 43. Fine-tuning refits the damaged readout. Rewiring adds up to twelve ranked surviving two-hop bypasses and refits the same readout. Both use the healthy calibration examples. Variability across these seeds concerns layout, not independently sampled lesions. The study also runs each preset once, including moving food, insects, the narrow passage, changing layout, injected wind, and multiple targets.

~~~powershell
$env:OPENBLAS_NUM_THREADS = '1'
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m neurofly.navigation_study --workers 4
.\.venv\Scripts\python.exe -m neurofly.navigation_study --workers 4 --local-only --output results/navigation-local.json
.\.venv\Scripts\python.exe -m neurofly.navigation_plot
.\Start-Navigation.cmd
~~~

[Per-trial measurements](results/navigation-study.json) · [Measured findings](RESEARCH.md)

## Binocular camera milestone and training plan

Open **Start-NEUROFLY.cmd** to reuse a responding dashboard or start one on port 8765. The browser opens at **/navigation**. Choose **Binocular food**, press **Go**, then choose **Stereo cameras**. The bright magenta surface is the selected target in the camera experiment. The map uses class colors. An independently moving insect is present by default in this scenario.

### Scientific architecture and compatibility

The reviewed FlyGM release and the locally pinned Flybody stack have different observation and checkpoint contracts. The published signed full-graph controller requires additional trained artifacts. Retain the local positive-weight, 138-node graph as a separately identified model and preserve its source hash and node order. The inspection lists the upstream files, requirements and missing weights. [FlyGM inspection](FLYGM-AUDIT.md)

The new sensor adapter renders two 80 by 80 RGB images from cameras attached to the physical fly's head. A color threshold selects target pixels. Camera intrinsics and orientation convert their centroids into a body-relative bearing. Visibility and bearing enter the existing afferent encoder; geometric ranging supplies obstacle and expansion cues. This engineered mapping has no validated correspondence to specific visual neurons. The color cue limits generalization to natural food. Flybody supplies leg control from the graph's turn and pace commands. The previously saved comparison uses the original geometric-eye scenes.

### Compute and staged experiments

The local machine reported an NVIDIA GeForce RTX 4050 Laptop GPU with 6,141 MiB of graphics memory. The simulation environment contains the CPU NumPy controller and has no Torch installation. The renderer and the simulation must stay on the same worker thread across browser requests. Record simulation steps per wall-clock second separately from network training throughput. Benchmark single-environment rollouts and small batches before choosing a GPU or Colab training budget.

| Stage | Training or implementation | Evidence to advance |
| --- | --- | --- |
| Stationary food | Freeze the current color detector and graph. Save binocular frames, target bearings, motor commands, checkpoint and trial outcomes. | Compare arrival and contact-free arrival across five seeded layouts. |
| Learned vision | Collect images and simulator-generated masks in training environments. Fit a small shared-weight CNN with separate target visibility and bearing heads. Compare against the color detector on held-out colors, lighting and occlusion. | Report bearing error on visible targets, false detections, memory use and inference latency. |
| Following | Add a distance band and dwell-time criterion. Train on independent target trajectories and log loss of sight and reacquisition. | Sustained following across five unseen trajectories with contact counts. |
| Maze | Introduce seeded connected layouts with separate train and test families. Explicitly label map-goal and vision-only runs. Train a recurrent policy; compare with local and observed-map A* baselines. | Measure exits, loops, time and contact-free success on held-out layouts. |
| Landing | Begin with the flight expert and a validated physical platform contact sensor. Record descent speed, orientation and sustained supported contact. | An initially airborne fly must land and remain stable. Ground pad approaches count as walking. |
| Multitask learning | Pretrain from expert demonstrations, then optimize a recurrent graph readout with clipped PPO. Log separate progress, collision, stability, effort and terminal reward terms. Save optimizer, normalization statistics, RNG state and configurations for restart. | Compare imitation-only and PPO on identical held-out missions, budgets and motion-on/off conditions. |
| Damage and recovery | Freeze healthy checkpoints and lesion manifests. Compare fixed damage, conventional fine-tuning, ranked, random and activity-guided rewiring with matched exposure. | Paired per-episode outcomes, independent lesions and checkpoints, uncertainty intervals, edge counts and compute costs. |

The main unresolved decisions are how to recognize untagged targets, how much map information each policy may receive, and whether a sufficiently reliable flight-to-contact controller can be trained. Shared multi-task PPO, natural-image recognition and stable airborne landing remain future milestones.

### Reproduction

~~~powershell
$env:OPENBLAS_NUM_THREADS = '1'
.\.venv\Scripts\python.exe -m neurofly.binocular_study
.\.venv\Scripts\python.exe -m pytest -q
.\Start-NEUROFLY.cmd
~~~

In the five recorded trials, all five reached the target in 0.550 to 0.626 simulated seconds. One arrived without a contact. The other four recorded six contact events in total. The moving insect shared the environment with the fly; these results do not establish reliable avoidance. [Trial records](results/binocular-food/validation.json) · [Healthy checkpoint](results/binocular-food/healthy.npz) · [Sample binocular observation](results/binocular-food/eyes.png)
