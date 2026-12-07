# Architecture and directory ownership

The existing import paths are the canonical implementation. Phase 1 adds a headless experiment entry point and reserves domain directories for future work. No scientific component was moved or reimplemented. The reserved directories under neurofly/extensions are empty scaffolding in this workspace. The table records their intended contents so the layout can also be recreated from the report.

| Domain / reserved directory | Existing source of truth | Contract or scope |
| --- | --- | --- |
| connectome | neurofly/graph.py, audit.py; data/raw, data/graph.json | Validated root IDs, roles, graph index, directed counts, source and processed hashes. |
| controller | neurofly/controller.py | Input encoder, recurrent state, efferent readout, bounded actions; weights are indexed target by source. |
| vision | neurofly/binocular.py; Navigation.binocular_frames | Separate calibrated eye images; target-pixel evidence and body-relative bearing. |
| sensory | neurofly/simulation.py, navigation.py | Joint, touch, motion, oscillator and visual features. Record channel order and units before changing encoders. |
| simulation | neurofly/simulation.py, expert.py, gait.py | Flybody reset/step, action scaling, expert inference, physics contacts and gait measurements. |
| navigation | neurofly/navigation.py, navigation_route.py | Scene objects, sensor loop, turn/pace commands, temporary occupancy map, A* and terminal criteria. |
| reinforcement_learning | neurofly/ppo.py, population.py, imitation.py | Readout PPO, reward-driven search and demonstration fitting. Preserve checkpoint formats. |
| damage | neurofly/controller.py, experiment.py | Resolve lesion targets, copy the healthy graph, apply masks/weight changes, record injury. |
| rewiring | neurofly/controller.py, functional.py | Ranked/random edge proposals and activity-based fits; preserve damage and edge budget. |
| analytics | neurofly/inspection.py, summarize.py, walking_plot.py, navigation_plot.py | Derive statistics/plots from saved state or paired episode records. |
| backend | neurofly/dashboard.py, navigation_api.py, launch.py | HTTP and session control; simulation creation, step, render and cleanup share the render worker. |
| frontend | neurofly/dashboard.html, navigation.html, navigation_desktop.py | Research UI and desktop controls; submit commands and display returned data. |
| visualization_3d | neurofly/city.py, export.py, arena/ | Offline Three.js city, JS controls, textures, anatomy and gait assets. The scientific observer camera renders MuJoCo. |

The physical **experiments/** and **tests/** directories hold runnable protocols and regression tests. Experiment modules already embedded in the package include experiment.py, binocular_study.py, navigation_study.py and replay.py. Their outputs remain under **results/**. The new entry point is [healthy_food.py](../experiments/healthy_food.py). **scripts/** contains convert_expert.py, bake_gaits.py and verify_city.py. **docs/** holds these reports. Existing reference material remains at the workspace root: README.md, NAVIGATION.md, RESEARCH.md, ROADMAP.md and FLYGM-AUDIT.md.

Tests in tests/ cover arena controls, binocular input and render ownership, controller damage, functional repair, gait summaries, graph validation, imitation, navigation and population optimization. The physical navigation regression exercises actual MuJoCo and object occlusion.

## Healthy experiment data flow

1. The destination command assigns a visible surface tag to the selected food object. The evaluator retains the true target position for range and termination.
2. The physical head cameras render RGB images. A magenta detector extracts centroids, then measured camera rotations and intrinsics convert image rays to a relative heading. Two additional range arrays of 26 samples each supply geometric obstacle signals.
3. Eight inputs encode bias, sine and magnitude of bearing, visibility, left/right obstacle proximity, forward expansion and previous turn. The encoder drives 54 afferents. Three recurrent updates propagate activity over the 138 nodes. Sixty efferents feed turn and pace outputs.
4. Every ten control steps (20 ms), the graph supplies a fresh command. A short local reference expresses that command in the current physical frame. The Flybody expert evaluates proprioception and reference information for each 2 ms control step. MuJoCo integrates the 59 actuator commands and contacts. The fly body is never placed at the destination.
5. Arrival requires thorax range of at most 0.17 cm. Timeout occurs at 1,200 control steps (2.4 s); simulator termination also ends the trial. The record contains physical travel, target pixels, bearing, actual commands, elapsed time and outcome. A log row labels the end of the motor interval whose opening observation generated its command.

## Mission-specific inputs

| Mission | Destination evidence | Movement and evaluation |
| --- | --- | --- |
| Binocular crossing | The head cameras locate a saturated magenta food marker. The stricter green-channel threshold reduces confusion with the moving purple insect. The original Binocular food scene retains its original detector for replication. | The graph supplies turn and pace. Range rays measure obstacles. The experiment logs eye counts, bearings, fly and insect positions, contacts and outcome. |
| Follow insect | The geometric eye rays select visible target surfaces. A near-surface depth factor on the walking reference slows the approach. | The graph steers. The evaluator counts uninterrupted time in the distance band and visible reacquisitions. |
| Cell maze | The operator selects the exit. The optional planner receives its coordinate and a grid populated by observed ray hits. The graph receives a local heading when a route is available. | Seeded corridors and a moving obstruction enter the physics scene as colliders. Three sizes are available. Larger grids have an additional open passage. |

The scientific entry points are [cue control](../experiments/cue_control.py), [paired obstacle detectors](../experiments/crossing.py) and [physical mission comparison](../experiments/mission_pilot.py). [Measured results](NAVIGATION_VALIDATION.md)
