import numpy as np
from flybody.fly_envs import walk_imitation


from .gait import summarize_gait, gait_score


class Arena:
    def __init__(self, objective="displacement", motor_base="direct"):
        if objective not in ("displacement","gait"):
            raise ValueError("Unknown objective")
        self.objective = objective
        if motor_base not in ("direct","expert_walk","expert_run"):
            raise ValueError("Unknown motor baseline")
        self.motor_base = motor_base
        self.expert = None
        if motor_base != "direct":
            from .expert import Expert
            self.expert = Expert("walk")
        self.reference_speed = {"direct": None, "expert_walk": 2, "expert_run": 4}[motor_base]
        self.frequency = 12.0
        self.random = np.random.RandomState(0)
        self.env = walk_imitation(random_state=self.random)
        spec = self.env.action_spec()
        self.lower, self.upper = spec.minimum, spec.maximum
        self.actions = spec.shape[0]
        ts = self.env.reset()
        self.keys = sorted(k for k in ts.observation if any(name in k for name in ("joints_pos","joints_vel","gyro","velocimeter","touch")))
        if not self.keys:
            raise ValueError("Flybody proprioception missing")
        self.features = len(self.encode(ts.observation, 0))

    def encode(self, obs, phase):
        return np.r_[np.sin(phase), np.cos(phase), 1., np.tanh(np.concatenate([np.ravel(obs[k]) for k in self.keys]))]

    def run(self, model, seed, steps, capture=False, observe=None):
        self.random.seed(seed)
        if self.reference_speed is not None:
            from flybody.tasks.synthetic_trajectories import constant_speed_trajectory
            target_speed = self.reference_speed
            reference = constant_speed_trajectory(steps+100,target_speed,control_timestep=self.env.control_timestep())
            self.env.task._traj_generator.set_next_trajectory(*reference)
        ts = self.env.reset()
        physics = self.env.physics
        body = "walker/thorax"
        initial = physics.named.data.xpos[body].copy()
        forward = physics.named.data.xmat[body].reshape(3,3)[:,0].copy()
        forward[2] = 0
        forward /= max(1e-8, np.linalg.norm(forward))
        state = np.zeros(len(model.live))
        trace, frames = [], []
        contacts, positions = [], []
        names = [f"walker/claw_T{leg}_{side}" for leg in (1,2,3) for side in ("left","right")]
        site_ids = [physics.model.name2id(name, "site") for name in names]
        touch_key = next(k for k in self.keys if k.endswith("/touch"))
        phase = np.random.default_rng(seed).uniform(0, 2*np.pi)
        dt = self.env.control_timestep()
        for t in range(steps):
            obs = self.encode(ts.observation, phase + 2*np.pi*self.frequency*t*dt)
            action, state = model.step(obs, state)
            if self.expert is not None:
                action = np.clip(self.expert.action(ts.observation,physics) + 0.05*action,-1,1)
            if observe is not None:
                observe(ts.observation, physics, obs, action)
            ts = self.env.step(self.lower + (action+1)*0.5*(self.upper-self.lower))
            xyz = physics.named.data.xpos[body]
            distance = float((xyz-initial) @ forward)
            upright = float(physics.named.data.xmat[body][8])
            contacts.append(np.ravel(ts.observation[touch_key]) > 1e-6)
            positions.append(physics.data.site_xpos[site_ids].copy())
            trace.append([distance, float(xyz[2]), upright])
            if capture and t % max(1, steps//24) == 0:
                frames.append(physics.render(height=240,width=400,camera_id=1))
            if ts.last() or upright < 0.3 or xyz[2] < initial[2]*0.4:
                break
        fallen = upright < 0.3 or xyz[2] < initial[2]*0.4
        score = distance - 0.1*float(fallen) - 0.1*(1-len(trace)/steps)
        gait = summarize_gait(contacts, positions, [row[0] for row in trace], dt, steps, fallen)
        if self.objective == "gait":
            score = float(gait_score(gait, distance, fallen))
        return dict(gait=gait,score=score, distance_cm=distance, fell=bool(fallen), steps=len(trace), trace=trace,
                    activity=state.tolist()), frames

