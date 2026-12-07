"""Target bearing from a visible magenta cue in calibrated Flybody eye images."""
import numpy as np


def detect(frames, rotations, fovs, yaw, *, saturated_tag=False):
    directions = []
    counts = []
    for image, rotation, fov in zip(frames, rotations, fovs):
        red, green, blue = np.moveaxis(image.astype(float), -1, 0)
        mask = (red > 55) & (blue > 55) & (red > 1.7*green+10) & (blue > 1.7*green+10)
        if saturated_tag:
            # The destination material has zero green. The plum insect has
            # significant green reflectance even when both surfaces are dim.
            mask &= green < .23 * np.minimum(red, blue)
        y, x = np.nonzero(mask)
        counts.append(len(x))
        if len(x) < 2:
            continue
        h,w = mask.shape
        focal = h/(2*np.tan(np.deg2rad(fov)/2))
        sightline = [(x.mean()+.5-w/2)/focal, (h/2-y.mean()-.5)/focal, -1.]
        world = rotation @ sightline
        directions.append(world[:2]/max(1e-9,np.linalg.norm(world[:2])))
    if not directions:
        return None, counts
    dx,dy = np.mean(directions,axis=0)
    bearing = np.arctan2(dy,dx)-yaw
    return float(np.arctan2(np.sin(bearing),np.cos(bearing))), counts
