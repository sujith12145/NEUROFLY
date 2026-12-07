# Navigation validation

## Does the frozen graph use the food cue?

Five seeds (51–55) each supplied a left and right target placement. Each placement was run twice from the same starting pose with an identical stationary target. The graph either received its normal image-derived target channels or received zeros on those three channels. Both conditions acquired two 80 × 80 camera images at each navigation update. The walking expert, graph parameters and boundary sensing were shared. Grid planning was disabled.

| Frozen healthy controller | Arrived within 0.17 cm | Mean terminal range | Scene-contact onsets |
| --- | ---: | ---: | ---: |
| Target channels enabled | 10/10 | 0.169 cm | 0 |
| Target channels masked | 1/10 | 1.536 cm | 31 |

Nine paired placements succeeded only with the cue. One succeeded in both conditions. This supports a contribution of the visual channels to steering in the simple tagged-food task. The ten placements share five seeds and one policy checkpoint. Contacts in this empty arena can involve the enclosing walls. [Episode traces, motor commands, paired poses and file hashes](../results/cue-control/853ca7a34f994a50b77265039ff1d506/study.json)

An earlier four-worker run emitted OpenGL allocation warnings and blank frames. Its outcomes are excluded. The accepted experiment uses a 128-pixel offscreen buffer, 1024-pixel shadow map and four samples. It rejects an all-black eye image and verifies the initial signed target bearing. A separate check with the purple insect present produced a wrong-side estimate. Natural food recognition and color distractor rejection remain open.

## Can the fly distinguish the food from a moving insect?

Using seed 51, we repeated the same two placements with a moving purple insect. The comparison kept the healthy graph, walking expert, physics, eye rendering and goal positions fixed. The crossing detector requires a smaller green component in candidate magenta pixels.

| Food offset | Original bearing at reset | Crossing bearing at reset | Original outcome / contacts | Crossing outcome / contacts |
| --- | ---: | ---: | --- | --- |
| −0.50 cm | −0.435 rad | −0.365 rad | Arrived / 3 | Arrived / 3 |
| +0.50 cm | −0.054 rad | +0.390 rad | Timeout / 6 | Arrived / 0 |

The crossing detector corrected the sign error at the positive offset. Physical contact still occurred at the negative offset. This experiment covers one obstacle trajectory, two target positions and a known-color tag. [Paired physical trials and per-update measurements](../results/crossing/65eaf352f81947bb915a56d1daf3eb09/study.json)

## Physical mission pilots

The following trial requires 0.4 continuous seconds of visibility, no active contact and a center distance between 0.24 and 0.50 cm. The maze trial requires the thorax to approach within 0.17 cm of the exit. These missions use simulated range rays to identify visible surfaces. Their outcomes measure a different sensing configuration from the binocular food experiment.

At the initial mission checkpoint, both seed-61 trials used the full 2.4 seconds. The follower sustained the band for 0.18 seconds and recorded two contact onsets. The maze fly traveled 1.316 cm, recorded three contact onsets and finished 0.392 cm from the exit. [Pilot trajectories and endpoints](../results/mission-pilot/3d32b4fde39f430987b26c5cef143139/study.json)

The next pilot supplied the selected exit coordinate to the optional maze planner and slowed the follower earlier on its measured approach. Obstacle information still came from the ray observations. The same physical success thresholds and 2.4-second time budget applied.

| Seed | Maze result | Maze contacts | Longest uninterrupted follow | Follower contacts |
| --- | --- | ---: | ---: | ---: |
| 61 | Timeout, 0.392 cm remaining | 3 | 0.186 s | 2 |
| 62 | Arrived in 0.80 s | 3 | 0.280 s | 1 |
| 63 | Arrived in 0.80 s | 3 | 0.280 s | 1 |

Seeds 62 and 63 generated identical walls and the same exit. The two maze arrivals therefore demonstrate one successful layout, with contact in both trials. None of the three following trials met the dwell criterion. [Six episode records](../results/mission-pilot/6c8263a339e549389156d6dba7e562ca/study.json)

In the matched seed-61 follow experiment, removing only the moving obstacle allowed the fly to complete the required 0.40 s dwell at 0.672 simulated seconds with zero contacts. With the obstacle present, the target remained visible at all 120 sensor updates, but the fly touched a scene object at 88 of those samples. The longest dwell was 0.186 s. This isolates a close-contact failure on one trajectory and provides an obstacle-free physical following baseline. [Paired trajectories and visibility/contact traces](../results/mission-pilot/5813e99df9c140af8129ac57e0a4717a/study.json)

## Following with flank clearance

The new following policy also considers close surfaces beside the fly. Every 20 ms it measures the nearest solid scene object on each side using the existing range rays. It increases the corresponding obstacle inputs and biases the requested bearing toward the clearer side. The frozen graph still produces turn and pace. The implementation uses no future obstacle positions. Arena boundaries retain their original obstacle features.

On development seed 61, clearance gains 0.20, 0.35 and 0.50 each passed with zero contacts. Gains 0.65, 0.80 and 1.00 avoided contact but failed to hold the prescribed range. We fixed 0.20 before evaluating seeds 71–73. All comparisons retain the same moving rock, target trajectory within each pair, 0.24–0.50 cm band, 0.40 s uninterrupted visible contact-free dwell and 2.4 s timeout. Seed variation changes the initial lateral target offset. Rock motion and target motion pattern are shared across seeds.

| Seed | Original longest dwell | Updated longest dwell | Time in contact, original → updated | Contact onsets, original → updated |
| --- | ---: | ---: | ---: | ---: |
| 61 (development) | 0.186 s | 0.400 s | 1.746 → 0.000 s | 2 → 0 |
| 71 | 0.180 s | 0.400 s | 1.696 → 0.824 s | 2 → 4 |
| 72 | 0.386 s | 0.400 s | 1.420 → 0.000 s | 1 → 0 |
| 73 | 0.280 s | 0.400 s | 1.598 → 0.012 s | 2 → 1 |

The updated controller met the following criterion on all three fresh seeds. Only seed 72 remained contact-free for the entire fresh episode. Contact duration accumulates at each 2 ms physical control step. Across all four pairs, contact occupied 6.460 of 9.600 simulated seconds originally and 0.836 of 6.184 seconds with clearance. Successful trials stop on reaching the prescribed dwell, so total exposure differs. Seed 71 still needs a safer approach despite its shorter contact duration. [Paired physical outcomes and trajectories](../results/follow-clearance/d06547117c574d86bac02c8b354ba8fe/study.json)

## Reproduce

The following update adds a seed-61 physical regression to the original 31 tests. At the preceding checkpoint, a live HTTP smoke test reset the Follow insect scene, issued Go and Step, and measured 0.0770 cm of physical travel over 0.060 simulated seconds. A second session returned a nonblank 160 × 80 stereo image from the Binocular crossing scene. Both sessions closed successfully.

Run from the repository root in PowerShell. The paired study commands create new result directories. The legacy option reproduces the earlier following policy.

~~~powershell
$env:OPENBLAS_NUM_THREADS = '1'
.\.venv\Scripts\python -m neurofly.audit --rebuild
.\.venv\Scripts\python -m pytest -q
.\.venv\Scripts\python -m experiments.healthy_food --seed 41
.\.venv\Scripts\python -m experiments.cue_control --workers 2
.\.venv\Scripts\python -m experiments.mission_pilot --seeds 61 62 63 --legacy-follow
.\.venv\Scripts\python -m experiments.mission_pilot --seeds 61 --follow-ablation --legacy-follow
.\.venv\Scripts\python -m experiments.follow_clearance --seeds 61 71 72 73
.\.venv\Scripts\python -m experiments.crossing --seeds 51
~~~
