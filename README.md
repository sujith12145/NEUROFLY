# NEUROFLY

**Fault-Tolerant Fruit Fly Locomotion Using Connectome-Based Graph Neural Control and Adaptive Neural Rewiring**

NEUROFLY runs closed-loop experiments with a 138-neuron subgraph of the adult female fly brain and the 59-action Flybody walking environment in MuJoCo. The simulator records physical movement, controller states, injuries and attempted recovery. [Open the saved experiments](results/index.html) · [Research findings](RESEARCH.md) · [Official FlyGM inspection](FLYGM-AUDIT.md) · [Implementation roadmap and verification commands](ROADMAP.md)

For **Night Relay**, run [Start-Dispatch.cmd](Start-Dispatch.cmd). Choose **Setup → Set up judge demo → Apply setup → Launch relay**. The fly loses 50% of its left-wing authority at 2.20 simulated seconds. It must track a moving medic car, transmit a distress location for three seconds and land at base. Press **H** for a simpler presentation view. After the attempt, choose **Review flight** to compare steering correction on and off, replay an event or download both runs. [Presentation guide](docs/EXPO.md#night-relay)

For the **offline expo comparison**, run [Start-Expo.cmd](Start-Expo.cmd) and choose **Launch pair**. Two simulated hexacopters receive matching faults. Compare fixed and adaptive thrust, inspect the recorded graph states and stereo depth, then download a printable report or JSON. Use **Judge takeover** to let a visitor trigger the fault. [Demo guide and limitations](docs/EXPO.md)

For live autonomous visual navigation, launch **Start-Navigation.cmd**. Select a map destination and press **Go** to run the physical Flybody walker. [Navigation demo and experimental protocol](NAVIGATION.md)

For the **offline supply simulation**, double-click **Start-Rescue.cmd** or open [Rescue](http://127.0.0.1:8765/#rescue). Select **Launch delivery**. The default hexacopter faces a new rockfall and a 55% loss on motor 2 at six seconds. Open the motor readout to compare recovery off and on. **Fault test** compares five graph variants. **GPS** adds optional coordinate references. Use **Report** to save the flight locally. [Delivery tests and limits](docs/AID_DELIVERY.md) cover all four aircraft models. The simulator has no hardware output.

In Rescue, **Sensors** shows two simulated depth cameras and lets you interrupt simulated GPS. **View PX4 flight results** opens the [offline flight log](http://127.0.0.1:8765/px4). Run **Start-PX4.cmd** to repeat the four-aircraft software-in-the-loop experiment on the configured WSL workstation. The flight tests run without internet after the initial build. See the [PX4 setup, measurements and model limitations](docs/PX4_SITL.md).

To run the original survey, choose **Survey fly** before launch. Inspect the downward camera image at Hill Outpost and select **Return to base**. See the [survey protocol](docs/RESCUE_SIMULATION.md).

## Run locally

[Binocular cue-control results, mission pilots and reproduction commands](docs/NAVIGATION_VALIDATION.md)

The Windows workspace includes a working Python 3.10 environment. Double-click **Start-NEUROFLY.cmd** and open **http://127.0.0.1:8765**. Select an injury, seed and budget, run the paired trials, and switch between controller replays. The offline viewer opens directly from disk and displays saved experiments.

For a fresh checkout, use Python 3.10 and Git. The dependency file records the versions exercised on Windows, including the exact Flybody Git revision.

~~~powershell
py -3.10 -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
$env:OPENBLAS_NUM_THREADS = '1'
.\.venv\Scripts\python -m neurofly.experiment --trainer ppo --kind synapse --fraction .2 --seed 7 --steps 100 --proposals 6 --budget 4
.\.venv\Scripts\python -m neurofly.export
.\.venv\Scripts\python -m neurofly.dashboard
~~~

The default healthy trainer uses reward-guided parameter search on the sensory encoder and motor decoder. The optional PPO trainer uses a stochastic Gaussian motor readout, a learned value baseline, generalized advantage estimates and a clipped policy update. Population search samples a 12-dimensional family of motor readouts and updates its sampling distribution using the best candidates in each generation. All three trainers use the same NumPy recurrent graph network on CPU. Post-injury fine-tuning uses weight search. Each recovery method evaluates its starting controller and the same number of candidate controllers on the same two selection seeds. Evaluation uses three separate seeds shared across methods.

## Data and artifacts

The checked-in graph is ready to use. To rebuild it, place the authors’ node table at `data/raw/node_df.csv` and the compressed FAFB v783 Princeton edge export at `data/raw/connections.csv.gz`. Run `python -m neurofly.graph`. The builder selects 24 intrinsic neurons with strong afferent inputs and efferent outputs, adds up to three strong partners on each side, and includes every directed edge between selected nodes. Counts are summed by ordered neuron pair. The graph records the source file hashes, exact root IDs, flow labels and synapse counts. The computational weights use positive log-counts normalized by target. This selection models a connected sensorimotor pathway and has no anatomical validation as a leg circuit. [Authors’ node table](https://anonymous.4open.science/r/flygm/data/node_df.csv) · [FlyWire export](https://storage.googleapis.com/flywire-data/codex/data/fafb/783/connections_princeton.csv.gz) · [Flybody](https://github.com/TuragaLab/flybody)

Each displacement run saves five model states and each gait run saves six, the held-out scores, trajectories and terminal neural activations under a unique results directory. The first evaluation episode of each condition also produces a MuJoCo GIF unless `--no-video` is set. The archive viewer can be refreshed with `python -m neurofly.export`. The simulator operates in Flybody length units of centimeters.

Use `python -m neurofly.replay PATH_TO_CHECKPOINT --seed 108 --frequency 15` to evaluate a saved controller under a different oscillator frequency. Use `python -m pytest -q` for the injury and rewiring invariant checks.

## Controller and experiment design

The encoder combines Flybody proprioception, contact signals and an oscillator phase into afferent drive. Three directed message-passing updates per action propagate activity through the graph. The motor readout scales bounded commands to Flybody actuator limits. Disabling a neuron masks its state at every update. Removing a synapse sets the corresponding message weight to zero. Weakening it retains 20% of its previous strength.

Adaptive rewiring proposes previously absent directed connections between surviving neurons. It ranks candidate pairs by two-hop strength in the original graph and by lost input at the target. A random-ranking ablation samples the same eligible pairs. Each candidate starts from the damaged checkpoint, which bounds total added edges even after repeated proposals. A candidate must improve the selection score to replace the current best.

The score is forward displacement minus 0.1 for a fall and minus 0.1 times the fraction of the horizon missed. Falls use thorax orientation and height. A Flybody episode can also end before a fall. The reports preserve the component measures because displacement alone can include sliding and falling. Recovery is the fraction of the healthy-to-damaged score loss regained, expressed as a percentage. When damage fails to lower the score, recovery is undefined.
Use `python -m neurofly.summarize` to rebuild the episode-level CSV and paired-score figure from all completed runs.

## Gait evaluation and activity-guided repair

Select **Gait and stability** in the live dashboard, or add `--objective gait` to an experiment. The compatibility default for the command line remains the original displacement objective. The gait objective rewards time upright through episode completion, loaded-foot support, repeated touchdowns and forward progress, and penalizes falls and horizontal movement of loaded claws. Scores from the two objectives use different scales.

The six-row foot-contact display shows the measured touch signal on each Flybody claw at each control step. Green marks a load above 0.000001 in Flybody touch-sensor units. Slip is mean horizontal claw-site speed over consecutive loaded samples. A touchdown is a transition from unloaded to loaded. The stepping screen requires the full horizon, no detected fall, repeated touchdowns on at least four legs, at least two loaded claws for half the episode, more than 0.02 cm total forward displacement and more than 0.01 cm forward displacement over the second half. These are engineering thresholds. Sensor chatter can produce extra transitions and claw motion can include foot rotation. Inspect the replay and slip alongside the binary result.

Gait experiments include **activity-guided rewiring**. Two calibration rollouts feed identical observations into the healthy and damaged recurrent controllers. A greedy least-squares fit selects positive bypass weights that explain missing input at surviving target neurons. Selected edges must be absent from the original graph. The method evaluates each successive candidate on the selection seeds and retains the best, including the option of keeping the damaged controller. Its search depth is bounded by the smaller of the edge budget and proposal budget. The calibration rollouts add compute and require access to a healthy reference. Reports record the calibration count, candidates tested and elapsed time. The explorer highlights effective connectivity changes, including connections silenced by neuron loss.

~~~powershell
.\.venv\Scripts\python -m neurofly.experiment --objective gait --kind synapse --fraction .2 --seed 7 --steps 220 --budget 4 --proposals 8
~~~

## Final demo and custom faults

Open [City arena](results/index.html) for the interactive street, or [Research laboratory](results/research.html) for the recorded trials and physics replays. Walk, Run and Fly are available from the panel or keys 1–3. Use A/D to steer, W/S for throttle and E/Q for altitude. Drag to orbit and scroll to zoom. The city animates gait cycles measured in NeuroMechFly and uses simplified interactive flight. Its road, masonry, panorama and mesh credits are in [arena credits](neurofly/arena/CREDITS.md).

The city fault panel can impair individual legs, wings, ground adhesion and steering. For neural faults, start the live dashboard and use the research laboratory. Specify comma-separated FlyWire root IDs for neuron loss or directed source>target pairs for synapse removal or weakening. Choose the remaining weight for weakened edges. Empty target input uses the requested random injury fraction.

The research motor baseline selector supports direct graph control and expert-assisted walking at two speeds. In assisted modes the released Flybody actor supplies the motor commands, with a GNN correction capped at 0.05 per normalized actuator. For each stateless adhesion actuator the walking actor receives the applied control alongside the other actuators’ measured activations. Physical reference rollouts are independent of the interactive city controls. The run mode on the physical model requests fast walking at 4 cm/s.

The workspace contains verified assets for offline use. To reproduce the expert policy conversion, download the trained policies and flight dataset from the [Flybody data release](https://doi.org/10.25378/janelia.25309105), unpack the walking and flight policies into data/raw/expert, and put wing_pattern_fmech.npy there as wing_pattern.npy. In a Python environment with TensorFlow, run scripts/convert_expert.py once for each policy directory. In the project environment, run python -m neurofly.expert walk --record, substituting run or fly for the other modes. The city gait assets can be regenerated in a separate FlyGym 1.1.0 environment with scripts/bake_gaits.py walk 9 and scripts/bake_gaits.py run 15.

## Expanded city experiments

The navigable rectangle is 840 × 560 mm. Open the map or press **M**, pick a food destination or click a point and select **Travel mode**. The amber line previews the plan. **Walk** and **Run** route around buildings and water. An × marks a blocked ground destination and the pilot offers nearby open ground. **Fly** previews the height needed to cross the roofs. Select **Go to waypoint** to start. The teal line shows the actual track. Use A or D to steer manually, or the Stop button to brake. For a quick test, select a point on the far side of the Old town shops, compare Walk with Fly, then launch.

While a route is active, choose **Add obstacle ahead** to test the pilot. A short or crowded approach may lack space. The pilot checks for changed map geometry, replans blocked segments and can fly above a low barrier. Remove it with the same button. The map shows the obstacle in orange.

The pilot uses A* on a 2 mm grid with footprint clearance and straight-segment checks. It selects crossings, looks for traffic gaps, compensates for known actuator loss and wind, and replans after contact or stalled progress. In flight it temporarily requests enough height to clear mapped rooftop equipment. It returns to the manual height setting after ordinary waypoints and lands at fruit. The graph translates signed waypoint bearings into steering commands. Routing uses known scene geometry and vehicle positions. Traffic, severe faults, wind, obstructions within braking distance or inaccessible geometry can still interrupt a trip. The log records plans, adjusted goals, yields, compensation, contacts and arrival or failure.

The city starts at quarter speed for close-up viewing. The speed selector changes the simulation clock, including moving cars, people and fault timers. Press **P** to save a PNG or **H** to hide the interface.

### Explore the architecture

In **City arena**, select **Landmarks** next to the district name. Select a building or use the arrow buttons. Drag to orbit, scroll to zoom, press **P** for a clean image and use **Escape** to return to the fly. The preview pauses the simulation clock and preserves the current flight or walk. Choose **Plan route** to replace any active trip with a preview from the fly's current position. Select Walk, Run or Fly and press **Go to waypoint** to start. The numbered map markers target the same approaches.

The northern blocks contain the stepped tower, gabled hall, mansard apartments, garden courtyard, glass curtain wall, skybridge, Gothic cathedral and tilted gallery. The eastern block has a green roof. The western river passes under a six-arch railway viaduct. The train is stationary. Raised spans use separate overhead collision bounds. Sloped surfaces and arches use conservative box approximations. The courtyard route goes through the southern gate on foot. The green roof route leads to the plaza outside the building.

### Graphics and weather

Use the camera button in the city or rescue valley to switch between macro, chase, side, overhead and orbit views. **Balanced** uses reduced-resolution reflections, mist and bloom. **High detail** raises the render resolution, shadow detail and fog sampling, with multisampling on supported displays up to 3.4 million rendered pixels. **Performance** skips the extra camera passes and dynamic shadows. The renderer also falls back to direct drawing when WebGL 2 floating-point color targets are unavailable.

For a rainy night view of Old town, select **Chase**, then choose **Night** and **Rain** under the sun button. Reflections use a mirrored view of the scene on the wet street, harbour water and valley river. Adjust **Emissive bloom** for the lamps and windows. **Volumetric fog** integrates layers of moving mist up to the visible surfaces. Turning it off retains basic distance haze. Color grading offers Cinematic, Natural and Off.

**Visible rain** controls streaks and ripples. Selecting Rain itself also changes the existing rescue flight forces. The camera effects never feed the depth sensors or graph controller. Surface maps are derived from embedded photos and procedural height fields, so no texture server is needed. The separate MuJoCo navigation view uses its own renderer.

The city uses simplified vehicle contact bounds, waypoint steering and animated pedestrians. Its vehicle contacts and fruit arrivals are city-demo events. The Navigation page runs the independent MuJoCo trials. Choose **Step** there to advance by up to 0.060 simulated seconds and inspect the measured pose, camera feed, map and graph state.

Ground animation advances with distance travelled divided by measured stride length. Acceleration, braking, boundaries and blocked movement affect the leg cycle. Flight supports crosswind and a commanded height up to 75 mm. City measurements describe the interactive motion model. The laboratory continues to run closed-loop neural damage and recovery experiments in MuJoCo.

**Demo:** Choose Run and a straight street. Set Ground adhesion to 100% impairment for two seconds and apply it. Select **Compare 10 s trial** to simulate straight-ahead healthy and impaired courses from the current pose at the current throttle and wind. Timed faults expire using simulation time. The comparison leaves the interactive fly in place. Use **Export route & fault log** to save positions in mm, elapsed simulation time, faults, relocations and paired results as JSON. Pause freezes the simulation clock. Reset starts a fresh route.

Rebuild the offline demo with `python -m neurofly.export`. The Chromium verification script exercises the generated HTML with software WebGL and accepts the Chrome executable path as its only argument.

## Independent walking study

Train a graph controller on four Flybody expert walks and select its encoder gain and readout regularization on two other walks. The speed varies by trajectory. The frozen controller then drives all 59 actuators directly on five paired test walks. Each trial uses the same commanded reference speed and seed for both controllers. The student receives proprioception and oscillator phase; its inputs omit the speed command and the expert's future reference trajectory.

~~~powershell
$env:OPENBLAS_NUM_THREADS = '1'
.\.venv\Scripts\python.exe -m neurofly.imitation
~~~

The command prints a new folder under `results/walking-study`. Each trajectory archive holds time-aligned expert inputs, graph inputs and normalized motor targets. The study JSON records the seed split, speeds in cm/s, physics control timestep, actuator ranges, graph and teacher fingerprints, validation errors, stepping results and foot contacts. The first evaluation pair includes two MuJoCo replays. For the measured variable-speed run, use the following commands. Substitute the printed folder when repeating training.

~~~powershell
$studyFolder = "results\walking-study\2e6b163cae72416cbfba747a4f29c7cc"
.\.venv\Scripts\python.exe -m neurofly.walking_plot "$studyFolder\walking-study.json"
.\.venv\Scripts\python.exe -m neurofly.replay "$studyFolder\direct.npz" --seed 101 --steps 500
~~~
