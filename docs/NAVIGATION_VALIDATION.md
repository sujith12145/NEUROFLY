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

## Reproduce

The final regression run passed all 31 tests. A live HTTP smoke test reset the Follow insect scene, issued Go and Step, and measured 0.0770 cm of physical travel over 0.060 simulated seconds. A second session returned a nonblank 160 × 80 stereo image from the Binocular crossing scene. Both sessions closed successfully.

Run from the repository root in PowerShell. The two study commands create new result directories.

~~~powershell
$env:OPENBLAS_NUM_THREADS = '1'
.\.venv\Scripts\python -m neurofly.audit --rebuild
.\.venv\Scripts\python -m pytest -q
.\.venv\Scripts\python -m experiments.healthy_food --seed 41
.\.venv\Scripts\python -m experiments.cue_control --workers 2
.\.venv\Scripts\python -m experiments.mission_pilot --seeds 61 62 63
.\.venv\Scripts\python -m experiments.mission_pilot --seeds 61 --follow-ablation
.\.venv\Scripts\python -m experiments.crossing --seeds 51
~~~
