# Fault-Tolerant Fruit Fly Locomotion Using Connectome-Based Graph Neural Control and Adaptive Neural Rewiring

## Pilot research report

**Question.** Can a limited number of new edges recover locomotion performance after damage to a connectome-derived controller? In four short Flybody experiments, ranked rewiring failed to improve the mean held-out score over the damaged controller. Only two runs showed a healthy-to-damaged loss. These results motivate a stronger healthy gait and a broader evaluation before estimating recovery efficiency.

## Methods

We extracted a directed subgraph of 138 neurons and 705 connections from FlyWire FAFB v783. Input and output roles follow the authors’ annotation table. The controller receives 185 values including proprioception, contact observations, clock phase and bias. It sends 59 bounded actions to a simulated fly. This experiment uses an independently trained reduced controller. FlyGM supplies the architectural inspiration. [FlyGM paper](https://arxiv.org/html/2602.17997v3) · [Flybody source](https://github.com/TuragaLab/flybody)

Each injury affected a rounded 20% of the original neurons or nonzero edges. Weakening scaled the chosen edge weights by 0.2. The healthy, damaged, fine-tuned, ranked-rewired and randomly rewired conditions shared evaluation seeds within each experiment. Adaptation used two selection seeds. Three additional seeds tested phase and environment initialization. All recovery arms had the same candidate-evaluation budget within each run. Rewiring could add up to four edges. Encoder and decoder weights stayed fixed for structural recovery. See the project guide for graph extraction, scoring, stopping criteria and checkpoint replay.

## Observations

Mean score across the three held-out episodes is shown below. Higher values indicate greater net forward displacement after penalties for falls and early termination. Each row represents a separately trained controller and a single sampled injury.

| Injury | Seed | Healthy training | Healthy | Damaged | Weight fine-tuning | Ranked rewiring | Random rewiring |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| Synapse removal | 7 | Search | 0.0431 | −0.0150 | −0.0886 | −0.1234 | −0.0604 |
| Neuron removal | 17 | Search | −0.1690 | −0.0682 | −0.0652 | −0.0898 | −0.1467 |
| Synapse weakening | 27 | Search | −0.1621 | −0.1307 | −0.0827 | −0.1307 | −0.1307 |
| Synapse removal | 37 | PPO | 0.0247 | −0.1058 | −0.1168 | −0.1098 | −0.1058 |

Search runs used six proposals and a 100-step horizon. The PPO pilot used two healthy training updates, two proposals per recovery arm and an 80-step horizon. These settings preclude a trainer comparison. Selection accepted four ranked edges in each removal run and zero in the weakening run. In both runs where damage reduced the score, fine-tuning and ranked rewiring scored below the damaged baseline on held-out episodes.

Reloading the healthy seed-7 checkpoint reproduced its first held-out episode with score 0.207434, forward displacement 0.347434 cm and a fall after 60 steps. Changing its oscillator from 12 to 15 Hz at the same seed produced score 0.078536 and 0.083536 cm displacement over 95 steps. This single sensitivity check shows how the endpoint and score can vary with the control signal. [Paired outcomes](results/episodes.csv) · [Figure](results/paired-scores.png) · [Episode replays](results/index.html)

## Interpretation and limitations

Damage reduced mean score in both synapse-removal runs. The neuron-removal and weakening runs scored better after damage, so a recovery percentage has no useful denominator for those runs. Some healthy episodes ended early. Forward displacement can include sliding or a fall. Sustained coordinated walking, robust fault tolerance and superior recovery efficiency remain open research goals.

The selection and evaluation phase distributions have very few samples. The runs also change the training seed with the injury type, so cross-row differences cannot isolate an injury-type effect. A confirmatory study needs healthy checkpoints that walk across multiple gait cycles, foot-contact and slip metrics, multiple independent injuries per checkpoint, and matched evaluation across intervention types. Ranked search uses knowledge of the original wiring, a condition that should be stated when comparing recovery strategies.

## Gait and recovery experiments

Three additional experiments used a 220-control-step horizon, a 20% injury and three held-out seeds (108–110). Each compared six conditions, giving 54 episode evaluations. The two parameter-search experiments shared exactly the same healthy checkpoint. The population trainer used 12 healthy proposals versus eight for parameter search. These runs provide a pilot comparison with unequal training budgets.

| Healthy trainer | Injury | Healthy | Damaged | Fine-tuned | Ranked rewiring | Random rewiring | Activity-guided rewiring |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Parameter search | Synapse removal | 0.500 | 0.465 | 0.465 | 0.516 | 0.572 | 0.465 |
| Parameter search | Neuron removal | 0.500 | 0.605 | 0.423 | 0.525 | 0.515 | 0.452 |
| Population search | Synapse removal | 0.471 | 0.284 | 0.282 | 0.284 | 0.502 | 0.284 |

All values are mean held-out gait scores. Random rewiring improved both synapse-removal scores, while activity-guided rewiring produced no held-out gain for either. In the neuron-removal experiment the injury increased the score, so recovery percentage is undefined. The population-trained healthy controller ended after 67, 59 and 53 steps. The parameter-search healthy controller ended after 60, 47 and 89. None of the 54 evaluations reached the full horizon or passed the stepping screen. These runs establish a measurable repair comparison while leaving sustained walking unverified.

The dashboard shows paired score differences, foot-contact timelines, stance slip and effective edge changes for each saved controller. New gait scores use a different objective from the earlier displacement pilot. [Offline dashboard](results/index.html) · [Episode data](results/episodes.csv)

## Expert-assisted demonstration

The released Flybody motor policies completed 500 control steps in each reference trial. Walking covered 2.025 cm in 1.0 s, fast walking covered 4.034 cm in 1.0 s, and flight covered 1.985 cm in 0.1 s. Flight started airborne. The physical trajectory and replay for each mode are saved under results/expert.

In a separate experiment, the 138-neuron graph added a bounded correction to the fixed walking expert. With seed 7, 20% neuron removal, one recovery proposal and a one-edge budget, all six conditions passed the stepping screen on all three held-out episodes. Healthy and damaged mean gait scores were 1.826 and 1.828 respectively. Since damage did not reduce the score, this trial provides no estimate of recovered loss. The expert supplies the underlying gait. Earlier direct-GNN experiments remain the relevant test of independent graph control.

## Independent walking from demonstrations

Four expert trajectories at 1.6, 1.85, 2.15 and 2.4 cm/s supplied 2,000 observation/action pairs. Two validation walks used 1.75 and 2.25 cm/s. A preliminary fixed-speed control repeated the same expert actions across seeds, motivating distinct speeds across the training and validation splits. The graph encoder used observation directions fitted to expert actions. Ridge regression fitted the motor readout on the resulting recurrent states. Validation chose among six gain and regularization settings. The selected policy achieved normalized-action mean squared error 0.319 against 0.482 for the constant training-mean action. Refitting from saved trajectories reproduced the checkpoint exactly.

Each held-out run requested 500 steps. The published walking expert passed the stepping screen on all five. The direct GNN passed zero. The table gives raw displacement along the initial forward axis; it includes any slip. Four direct episodes ended at the environment's termination condition before the local fall detector triggered. Seed 105 triggered that detector.

| Seed | Speed command (cm/s) | Expert displacement (cm) | Direct steps | Direct displacement (cm) | Direct loaded-claw slip (cm/s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 101 | 1.7 | 1.725 | 85 | -0.015 | 2.64 |
| 102 | 1.9 | 1.932 | 93 | 0.070 | 2.57 |
| 103 | 2.0 | 2.026 | 77 | 0.373 | 2.54 |
| 104 | 2.1 | 2.131 | 88 | 0.085 | 2.59 |
| 105 | 2.3 | 2.330 | 46 | 0.220 | 1.75 |

Expert slip ranged from 0.84 to 0.86 cm/s. At seed 101, the direct policy's thorax upright signal first differed from the expert by more than 0.1 for ten consecutive samples starting at step 19 (38 ms). Reloading its checkpoint reproduced the score and foot-contact timeline. These observations identify an early loss of posture and foot stability. They leave open whether missing speed/reference inputs, imitation error on states reached by the student, or graph capacity accounts for the failure. The next experiment should collect expert corrections on states visited by the student and evaluate the revised policy on fresh speeds and seeds.

[Displacement and foot contacts](results/walking-study/2e6b163cae72416cbfba747a4f29c7cc/walking-comparison.png) · [Direct replay](results/walking-study/2e6b163cae72416cbfba747a4f29c7cc/direct-101.gif) · [Matched expert replay](results/walking-study/2e6b163cae72416cbfba747a4f29c7cc/expert-101.gif) · [Episode records](results/walking-study/2e6b163cae72416cbfba747a4f29c7cc/walking-study.json)

## Autonomous visual navigation

The new experiment uses two wide-field geometric eyes and a connectome-derived steering and pace controller. The Flybody walking expert drives the joints. Forty-six physical trials compared vision-guided local steering and the same controller with optional A* detours. Each planner setting covered twelve scenarios and a repeated four-condition rock comparison. The three rock layouts used the same lesion. The table gives arrivals out of three and the total number of contact onsets.

| Controller | Local arrivals | Local contacts | With A* arrivals | With A* contacts |
| --- | ---: | ---: | ---: | ---: |
| Healthy graph | 3/3 | 14 | 3/3 | 14 |
| 25% neuron loss | 0/3 | 0 | 0/3 | 0 |
| Fine-tuned readout | 3/3 | 2 | 1/3 | 0 |
| Rewired and refitted | 3/3 | 2 | 3/3 | 2 |

In the A* condition, mean final target range across rock layouts was 0.169 cm (SD 0.001) for healthy, 1.044 cm (SD 0.008) for damaged, 0.430 cm (SD 0.186) for fine-tuned and 0.167 cm (SD 0.003) for rewired. The healthy controller made contact on every rock trial. The damaged controller usually stayed far from the destination; its zero contacts do not establish useful avoidance. Refitting alone matched the rewired group's arrival count in the local condition, so the experiment cannot attribute all regained performance to new edges.

On the single seed-41 scenario screen, both configurations reached the moving food, found the selected food among distractors, and reached the target after the injected force. Local steering completed the narrow passage and the crossing-insect scenario; enabling grid detours failed both. Neither configuration completed the suddenly blocked center route. The physical fly can change its commands and attempt a detour, with reliable escape still open. A larger study should independently vary lesions and starting poses and retain collision-free arrival as an endpoint.

[Paired paths](results/navigation-paths.png) · [Grid-planning episodes](results/navigation-study.json) · [Local-steering episodes](results/navigation-local.json) · [Demo and methods](NAVIGATION.md)
