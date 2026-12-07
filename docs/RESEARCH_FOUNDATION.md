# NEUROGENIX | NEUROFLY research foundation

**Fault-Tolerant Fruit Fly Locomotion Using Connectome-Based Graph Neural Control and Adaptive Neural Rewiring**

The research question is whether adding directed connections improves held-out behavioral recovery after a simulated lesion, beyond the improvement obtainable by fitting an unchanged damaged topology. The experimental unit for a general recovery claim is an independently trained checkpoint and lesion. Multiple trials of one lesion estimate layout sensitivity.

**Source and model.** FlyGM describes whole-body simulated locomotion with a whole-brain connectomic policy. Its project page describes 139,246 nodes and two simulated eye cameras. The paper and project page were accessible in this review. The anonymous review repository did not open through the web reader; the earlier file-level inspection is preserved. A compatible published whole-model checkpoint remains unavailable locally. [Authors' project](https://lnsgroup.cc/research/FlyGM/) · [Paper](https://arxiv.org/abs/2602.17997) · [Source inspection](../FLYGM-AUDIT.md)

**Local experimental system.** The FAFB v783 subgraph supplies measured directed connectivity. Scalar recurrent node states, a positive count-based weight transform, engineered visual channels and artificial bypass edges are modelling choices. A 138-node controller requests turn and pace, a Flybody expert generates 59 motor commands and MuJoCo advances the body. Camera evidence comes from calibrated head-mounted RGB cameras. The synthetic magenta food tag is an instrument for reproducible localization.

**Hypotheses and controls.** First test whether the controller follows the cue when the target is placed to either side, using identical starting conditions and a comparison that withholds target visibility and bearing. Preserve obstacle sensing and leg control in both conditions. Next measure collision-free arrivals when moving obstacles enter the scene. Only then compare fixed damage, fine-tuning and adaptive repair on a frozen mission, with random rewiring and matched sample budgets. Record raw paired outcomes even when the loss caused by injury is zero or negative.

**Primary endpoints.** For stationary food, use the pre-existing physical threshold of 0.17 cm and a 2.4-second timeout. Record terminal range, elapsed simulated time, travel and contact onsets. For following, require dwell time in a distance band. For maze navigation, require reaching an exit on held-out layouts. Airborne landing requires physical platform contact and sustained post-contact stability. Each is a distinct endpoint.

[Architecture](ARCHITECTURE.md) · [Source and dataset inventory](CODEBASE_AUDIT.md) · [Runtime](DEPENDENCY_REPORT.md) · [Risks](RISKS_AND_LIMITATIONS.md)
