"""Verdicts for the offline flight range. Independent of transport bindings."""


def landing_radius(model):
    return 15 if model == "plane" else 3


def return_aim(rollout, outbound_error):
    """Blend the runway prior with observed along-track error in this SIH run.

    The aircraft reverses direction for the return. An outbound undershoot
    means a shorter rollout, so the return aim moves closer to the pad.
    Limit the correction to half the accepted landing radius.
    """
    bound = landing_radius("plane") / 2
    return rollout + max(-bound, min(bound, .5 * outbound_error))


def check_landing(model, distance, altitude, gps_fix):
    """A close touchdown alone does not confirm the vehicle reached the pad."""
    if gps_fix < 3:
        raise RuntimeError(f"No 3D GPS fix at touchdown (fix type {gps_fix})")
    if abs(altitude) > 3:
        raise RuntimeError(f"Touchdown height outside tolerance ({altitude:+.2f} m)")
    if distance > landing_radius(model):
        raise RuntimeError(f"Outside {landing_radius(model)} m landing radius ({distance:.2f} m)")


def verify_effect(samples, model, loss):
    """Allow for the log rounding loss to 3 decimals and outputs to 4."""
    for kind, value, command, effective in samples:
        cmd, eff = float(command), float(effective)
        if kind != model or abs(float(value) - loss) > .000501:
            continue
        if loss and not cmd > eff:
            continue
        if abs(eff - cmd * (1 - loss)) <= .000101:
            return True
    return False
