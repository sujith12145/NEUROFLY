"""Foot-contact diagnostics for Flybody's six claw sites (T1 L/R through T3 L/R)."""
import numpy as np


def summarize_gait(contacts, positions, forward_trace, dt, horizon, fell):
    support = np.asarray(contacts, dtype=bool)
    feet = np.asarray(positions)
    distance = np.asarray(forward_trace)
    # Only motion between two loaded samples contributes to stance slip.
    stance = support[1:] & support[:-1]
    slip = np.linalg.norm(np.diff(feet[:, :, :2], axis=0), axis=2)
    slip_cm = float(slip[stance].sum())
    stance_samples = int(stance.sum())
    landings = np.count_nonzero(support[1:] & ~support[:-1], axis=0)
    occupied = support.sum(axis=1)
    # Require both support and subsequent re-contact on multiple legs.
    active_legs = int((landings >= 2).sum())
    half = len(distance)//2
    late_progress = float(distance[-1] - distance[half])
    support_fraction = float(np.mean(occupied >= 2))
    mean_slip_speed = slip_cm/(dt*stance_samples) if stance_samples else None
    completed = len(distance)==horizon and not fell
    # Operational screen for repeat stepping, to be validated against gait labels.
    passed = (completed and active_legs >= 4 and support_fraction >= .5
              and late_progress > .01 and distance[-1] > .02)
    return dict(duration_s=len(distance)*dt, completion=len(distance)/horizon,
                touchdowns=landings.tolist(), support_fraction=support_fraction,
                stance_slip_cm_s=mean_slip_speed, late_progress_cm=late_progress,
                active_legs=active_legs, passed=bool(passed),
                contacts=np.packbits(support,axis=1,bitorder="little")[:,0].tolist())


def gait_score(gait, distance, fell):
    slip = gait["stance_slip_cm_s"]
    if slip is None:
        return -1.0
    return (gait["completion"] + .25*gait["support_fraction"] +
            .25*gait["active_legs"]/6 + np.clip(distance,-.25,.25) +
            np.clip(gait["late_progress_cm"],-.1,.1) - .5*fell -
            .15*min(1.,slip/5))
