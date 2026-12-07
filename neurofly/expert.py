"""Deterministic actor means from the published Flybody DMPO walking/flight policies."""
import argparse
import json
import numpy as np
from PIL import Image
from flybody.fly_envs import flight_imitation, walk_imitation
from flybody.tasks.synthetic_trajectories import constant_speed_trajectory
from .graph import ROOT

SOURCE = ROOT/"data/raw/expert"


class Expert:
    def __init__(self, mode):
        with np.load(SOURCE/("flight" if mode=="fly" else "walking")/"numpy.npz") as archive:
            self.weights = [archive[f"arr_{i}"] for i in range(len(archive.files))]

    def features(self, observation, physics):
        if self.weights[1].shape[0] == 741 and len(observation["walker/actuator_activation"]) != physics.model.nu:
            # Stateless adhesion actuators have applied controls but no act slots.
            addresses = physics.model.actuator_actadr
            activation = physics.data.ctrl.copy()
            dynamic = addresses >= 0
            activation[dynamic] = physics.data.act[addresses[dynamic]]
            observation = dict(observation, **{"walker/actuator_activation": activation})
        return np.concatenate([np.ravel(observation[k]) for k in sorted(observation)]).astype(np.float32)

    def action(self, observation, physics):
        x = self.features(observation, physics)
        w = self.weights
        x = x @ w[1] + w[0]
        x = np.tanh((x-x.mean()) / np.sqrt(x.var()+1e-5)*w[3]+w[2])
        for i in range(4,len(w)-4,2):
            x = x @ w[i+1] + w[i]
            x = np.where(x>0,x,np.expm1(np.minimum(x,0)))
        return np.clip(x @ w[-3] + w[-4],-1,1)


def rollout(mode, seed=7, steps=500, record=False):
    rng = np.random.RandomState(seed)
    actor = Expert(mode)
    if mode=="fly":
        env = flight_imitation(random_state=rng,wpg_pattern_path=str(SOURCE/"wing_pattern.npy"))
        ref = constant_speed_trajectory(steps+100,20,init_pos=(0,0,1),body_rot_angle_y=-47.5,control_timestep=env.control_timestep())
        env.task._traj_generator.set_next_trajectory(*ref)
    else:
        env = walk_imitation(random_state=rng)
        ref = constant_speed_trajectory(steps+100,4 if mode=="run" else 2,control_timestep=env.control_timestep())
        env.task._traj_generator.set_next_trajectory(*ref)
    ts = env.reset()
    spec = env.action_spec()
    position = env.physics.named.data.xpos
    origin = position["walker/thorax"].copy()
    frames, track = [], []
    for t in range(steps):
        action = actor.action(ts.observation,env.physics)
        ts = env.step(spec.minimum+(1+action)*.5*(spec.maximum-spec.minimum))
        xyz = position["walker/thorax"].copy()
        track.append(xyz.tolist())
        if record and t % max(1,steps//36)==0:
            frames.append(Image.fromarray(env.physics.render(height=320,width=512,camera_id=1)))
        if ts.last():
            break
    folder = ROOT/"results"/"expert"
    folder.mkdir(exist_ok=True,parents=True)
    duration = len(track)*env.control_timestep()
    result=dict(mode=mode,seed=seed,requested_steps=steps,completed_steps=len(track),duration_s=duration,
                forward_cm=float(xyz[0]-origin[0]),mean_forward_cm_s=float((xyz[0]-origin[0])/duration),
                min_thorax_cm=float(np.min(np.asarray(track)[:,2])),trajectory_cm=track)
    if frames:
        frames[0].save(folder/(mode+".gif"),save_all=True,append_images=frames[1:],duration=65,loop=0)
    (folder/(mode+".json")).write_text(json.dumps(result,allow_nan=False))
    env.close()
    return {k:v for k,v in result.items() if k!="trajectory_cm"}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("mode",choices=("walk","run","fly"))
    parser.add_argument("--steps",type=int,default=500)
    parser.add_argument("--record",action="store_true")
    print(rollout(**vars(parser.parse_args())))
