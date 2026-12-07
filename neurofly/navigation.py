"""Closed-loop binocular navigation with an articulated Flybody walker (cm, seconds)."""
import copy
from functools import lru_cache

import mujoco
from dm_control.mujoco import wrapper
import numpy as np
from flybody.fly_envs import walk_imitation
from flybody.tasks.synthetic_trajectories import constant_speed_trajectory

from .controller import Controller, damage, rewire
from .expert import Expert
from .graph import load_graph
from .navigation_route import cell, route

CAMERA_SCENES = ("Binocular food", "Binocular crossing")
BASELINE_SCENARIOS = ("Binocular food", "Food", "Rocks", "Moving food", "Landing pad", "Narrow passage",
                      "Crossing insects", "Changing layout", "Multiple targets", "Blocked route",
                      "Neural damage", "Adaptive rewiring", "Wind")
SCENARIOS = (*BASELINE_SCENARIOS, "Binocular crossing", "Follow insect", "Cell maze")
ANGLES = np.deg2rad(np.r_[np.linspace(0, 150, 26), np.linspace(-150, 0, 26)])
GROUP = np.array([0, 0, 0, 0, 0, 1], dtype=np.uint8)
COLORS = {"food": (.98,.58,.13), "pad": (.24,.84,.82), "rock": (.44,.43,.48),
          "insect": (.62,.3,.65), "plant": (.25,.56,.3), "branch": (.42,.28,.16),
          "leaf": (.53,.72,.23), "wall": (.42,.51,.61), "waypoint": (.98,.78,.29)}
PATTERNS = ("still", "linear", "circle", "wander", "periodic")
CONDITIONS = ("healthy", "damaged", "fine_tuned", "rewired")
SLOTS = 12
DT = .002
STRIDE = 10
FOLLOW_CLEARANCE_GAIN = .2


def object_spec(kind, x, y, pattern="still", size=1, angle=0, speed=1, solid=None):
    return dict(kind=kind, x=x, y=y, pattern=pattern, size=size, angle=angle, speed=speed,
                solid=kind not in ("food", "pad", "waypoint", "leaf") if solid is None else solid)


def layout(scene, seed, difficulty):
    rng = np.random.default_rng(seed)
    y = float(rng.uniform(-.18,.18))
    objects = [object_spec("pad" if scene == "Landing pad" else "food", 1.2, y)]
    if scene == "Cell maze":
        from .maze import maze
        goal,walls=maze(seed,difficulty)
        return [object_spec("waypoint",*goal),*(object_spec("wall",x,y,angle=a) for x,y,a in walls),
                object_spec("insect",.46,.46,"periodic",speed=.45)]
    if scene == "Follow insect":
        return [object_spec("insect",.85,y,"circle",speed=.7*difficulty,solid=False),
                object_spec("rock",.55,-.35,"periodic",speed=.45)]
    if scene in CAMERA_SCENES:
        objects.append(object_spec("insect", .82, -.45, "periodic", speed=.8))
    if scene == "Moving food":
        objects[0]["pattern"] = "periodic"
    if scene in ("Rocks", "Changing layout", "Blocked route", "Neural damage", "Adaptive rewiring"):
        objects.append(object_spec("rock", .57, .075 if scene != "Blocked route" else 0))
    if scene in ("Changing layout", "Blocked route"):
        objects[-1]["x"] = 8  # introduced after the trial starts
    if scene == "Narrow passage":
        objects.extend(object_spec("wall", .66, sign * (.31 - .035*difficulty)) for sign in (-1,1))
    if scene == "Crossing insects":
        objects.extend([object_spec("insect", .55, -.22, "periodic"), object_spec("insect", .95,.26,"circle")])
    if scene == "Multiple targets":
        objects.extend([object_spec("pad", .85,-.45), object_spec("food", .65,.48)])
    if difficulty > 1:
        objects.append(object_spec("plant", .95, -.22, "periodic", speed=.5*difficulty))
    return objects


def features(distances, ids, target, solid, last, last_turn):
    hit = ids >= 0
    obstacle = hit & np.isin(ids, solid)
    goal = hit & (ids == target)
    near = np.where(obstacle, np.maximum(0, 1-distances/.72), 0)
    front = np.cos(ANGLES).clip(0,1)**3
    left, right = np.array_split(near * front, 2)
    # Retinal range change includes self-motion and independently moving surfaces.
    expansion = np.clip((last-distances)/.18, 0, 1) * obstacle
    visible = np.any(goal)
    bearing = np.arctan2(np.sin(ANGLES[goal]).mean(), np.cos(ANGLES[goal]).mean()) if visible else 0.
    return np.array([1, np.sin(bearing), min(1,abs(bearing)), float(visible),
                     left.max(), right.max(), (expansion*front).max(), last_turn])


def servo(f):
    _, bearing, eccentricity, visible, left, right, expansion, memory = f
    risk = max(left,right)
    escape = np.tanh(7*(right-left) + .45*(1 if memory >= 0 else -1))
    steer = np.clip((1-risk)*1.8*bearing + 2.0*risk*escape + (1-visible)*.48*(1 if memory>=0 else -1),-.94,.94)
    pace = np.clip(.87-.62*risk-.22*eccentricity-.1*expansion,.15,.93)
    return [steer, pace]


@lru_cache(maxsize=4)
def navigation_models(seed=19):
    rng = np.random.default_rng(seed)
    healthy = Controller(load_graph(), 8, 2, rng)
    # Calibrate a visual steering policy from synthetic eye summaries. Only the GNN runs online.
    samples = rng.uniform(size=(4200,8))
    samples[:,0] = 1
    samples[:,1] = 2*samples[:,1]-1
    samples[:,2] = np.abs(samples[:,1])
    samples[:,3] = samples[:,3]>.22
    samples[:,1:3] *= samples[:,3,None]
    samples[:,4:6] *= rng.random((len(samples),2))>.45
    samples[:,7] = 2*samples[:,7]-1
    targets = np.arctanh([servo(f) for f in samples])
    def fit(model):
        state = np.zeros(len(model.live))
        z = []
        for f in samples:
            _, state = model.step(f,state)
            z.append(state[model.motor])
        z = np.asarray(z)
        model.decoder = np.linalg.solve(z.T@z + .04*np.eye(z.shape[1]), z.T@targets).T
    fit(healthy)
    broken = copy.deepcopy(healthy)
    damage(broken, "neuron", .25, rng)
    tuned, repaired = copy.deepcopy(broken), copy.deepcopy(broken)
    fit(tuned)
    rewire(repaired, healthy, rng, 12, True)
    fit(repaired)
    return dict(zip(CONDITIONS,(healthy,broken,tuned,repaired)))


def surface_color(kind, index):
    # A visible color tag distinguishes two instances of the same object class.
    return np.asarray(COLORS[kind]) * (1 - .025 * index)


def extents(kind, size):
    x, y = (.23,.045) if kind in ("wall","branch") else (.10,.10)
    return (x*size,y*size,.18)


class Navigation:
    def __init__(self, scene="Food", seed=19, difficulty=1, planner=True, *, compact_eyes=False, follow_clearance=True):
        if scene not in SCENARIOS or difficulty not in (1,2,3):
            raise ValueError("Unknown scenario or difficulty")
        self.eye_frames = None
        self.scene, self.seed = scene, seed
        self.planner = planner
        self.follow_clearance = follow_clearance
        self.objects = dict(enumerate(layout(scene, seed, difficulty)))
        self.capacity=max(SLOTS,len(self.objects)+2)
        self.wander = np.random.default_rng(seed).uniform(-.29,.29,(self.capacity,32,2))
        self.follow_steps = self.best_follow = self.reacquired = 0
        self.was_visible = self.ever_visible = False
        self.target = 0
        self.condition = {"Neural damage":"damaged","Adaptive rewiring":"rewired"}.get(scene,"healthy")
        self.models = navigation_models()
        self.state = np.zeros(len(self.models["healthy"].live))
        self.env = walk_imitation(random_state=np.random.RandomState(seed))
        world = self.env.task.root_entity.mjcf_model.worldbody
        eye = np.array([-.45,-1.05,1.0])
        forward = np.array([.65,0,.09])-eye
        right = np.cross(forward,[0,0,1]); right /= np.linalg.norm(right)
        up = np.cross(right,forward); up /= np.linalg.norm(up)
        world.add("camera",name="navigation_view",pos=eye,xyaxes=[*right,*up],fovy=64)
        self.camera_options = wrapper.MjvOption()
        self.camera_options.geomgroup[5] = 1
        self.camera_options.sitegroup[:] = 0
        marker = world.add("body",name="destination_beacon",mocap=True,pos=[1,0,.45])
        marker.add("geom",type="sphere",size=[.027],rgba=[1,.82,.15,1],group=0,contype=0,conaffinity=0)
        self.geom_map = {}
        self.bodies = []
        for i in range(self.capacity):
            variants = {}
            for shape in ("round","long"):
                for size in (1,2):
                    body = world.add("body",name=f"nav{i}_{shape}{size}",mocap=True,pos=[10+i,10,0])
                    half = extents("wall" if shape=="long" else "rock",size)
                    geom = body.add("geom",type="box" if shape=="long" else "cylinder",
                                    size=half if shape=="long" else [half[0],half[2]],
                                    name=f"cue{i}_{shape}{size}",group=5,contype=1,conaffinity=1)
                    variants[shape,size] = body,geom
            self.bodies.append(variants)
        for i,(x,y,hx,hy) in enumerate(((1,1.4,2,.035),(1,-1.4,2,.035),(-1,0,.035,1.4),(3,0,.035,1.4))):
            wall=world.add("geom",name=f"boundary{i}",type="box",pos=[x,y,.18],size=[hx,hy,.18],group=5)
            self.geom_map[wall.name] = self.capacity+i
        self.env.task._traj_generator.set_next_trajectory(*constant_speed_trajectory(1800,1.7))
        self.ts = self.env.reset()
        self.physics = self.env.physics
        if compact_eyes:
            # Headless 80-pixel eye experiments only. Set before first render.
            visual = self.physics.model.vis
            visual.global_.offwidth = visual.global_.offheight = 128
            visual.quality.shadowsize = 1024
            visual.quality.offsamples = 4
        self.marker = self.physics.model.body_mocapid[self.physics.model.name2id("destination_beacon","body")]
        self.expert = Expert("walk")
        self.mapping = {}
        self.slots = []
        for i,variants in enumerate(self.bodies):
            slots = {}
            for key,(body,geom) in variants.items():
                gid = self.physics.model.name2id(geom.full_identifier,"geom")
                bid = self.physics.model.name2id(body.full_identifier,"body")
                slots[key] = int(self.physics.model.body_mocapid[bid]),gid
                self.mapping[gid]=i
            self.slots.append(slots)
        self.mapping.update({self.physics.model.name2id(name,"geom"):i for name,i in self.geom_map.items()})
        self.fly_geoms = {i for i in range(self.physics.model.ngeom) if (self.physics.model.id2name(i,"geom") or "").startswith("walker/")}
        self.steps = self.collisions = self.contact_steps = 0
        self.travel = self.error_sum = self.block_time = self.wind = 0.
        self.visible_steps = self.bearing_sum = self.obstacle_frames = 0
        self.escape_ticks = self.replans = 0
        self.escape_sign = 1
        self.observed_cells = {}
        self.route = []
        self.seen_goal = None
        self.goal_id = self.target
        self.touching = False
        self.status = "Ready"
        self.last = np.full(len(ANGLES),3.)
        self.cmd = np.array([0.,.8])
        self.positions = {}
        self.sync()
        self.origin = self.pose()[0]
        self.path = [self.origin.tolist()]
        self.sense()
        self.sense()  # initialize temporal channels using the same physical frame

    def render(self,height,width):
        return self.physics.render(height=height,width=width,camera_id="navigation_view",scene_option=self.camera_options)

    def pose(self):
        pos = self.physics.named.data.xpos["walker/thorax"][:2].copy()
        mat = self.physics.named.data.xmat["walker/thorax"].reshape(3,3)
        return pos, np.arctan2(mat[1,0],mat[0,0])

    def sync(self):
        t = self.steps*DT
        for i,variants in enumerate(self.slots):
            obj = self.objects.get(i)
            key = (("long" if obj["kind"] in ("wall","branch") else "round"),obj["size"]) if obj else None
            for variant,(mid,gid) in variants.items():
                if variant != key:
                    self.physics.data.mocap_pos[mid] = [12+i,12,-2]
                    continue
                f=t*obj["speed"]*2.5
                offset = {"still":(0,0),"periodic":(0,.32*np.sin(f)),"circle":(.16*np.sin(f),.16*(np.cos(f)-1)),
                          "linear":(0,.2*(2/np.pi)*np.arcsin(np.sin(f))),"wander":(.14*np.sin(f),.22*np.sin(1.7*f))}[obj["pattern"]]
                if obj["pattern"] == "wander":
                    k = int(f) % 31
                    blend = f % 1
                    offset = (1-blend)*self.wander[i,k] + blend*self.wander[i,k+1]
                xy = np.array([obj["x"],obj["y"]])+offset
                self.positions[i] = xy
                self.physics.data.mocap_pos[mid] = [*xy,.16]
                a = np.deg2rad(obj["angle"])/2
                self.physics.data.mocap_quat[mid] = [np.cos(a),0,0,np.sin(a)]
                self.physics.model.geom_rgba[gid] = [*surface_color(obj["kind"],i),1]
                if self.scene in CAMERA_SCENES and i == self.target:
                    self.physics.model.geom_rgba[gid] = [1,0,1,1]
                self.physics.model.geom_contype[gid] = self.physics.model.geom_conaffinity[gid] = int(obj["solid"])
        self.physics.data.mocap_pos[self.marker] = [*self.positions[self.target],.39]
        self.physics.forward()

    def distance(self):
        return float(np.linalg.norm(self.pose()[0]-self.positions[self.target]))

    def binocular_frames(self):
        names = ("walker/eye_left", "walker/eye_right")
        return [self.physics.render(height=80,width=80,camera_id=name,scene_option=self.camera_options)
                for name in names]

    def sense(self):
        pos,yaw = self.pose()
        self.eye_pose = [*pos, yaw]
        rgb = np.zeros((len(ANGLES),3))
        ranges = np.full(len(ANGLES),3.)
        ids = np.full(len(ANGLES),-1)
        gid = np.zeros(1,np.int32)
        for k,angle in enumerate(ANGLES):
            side = 1 if k<26 else -1
            origin = np.r_[pos + .06*np.array([np.cos(yaw),np.sin(yaw)]) +
                           side*.025*np.array([-np.sin(yaw),np.cos(yaw)]),.15]
            ray = np.array([np.cos(yaw+angle),np.sin(yaw+angle),0.])
            depth = mujoco.mj_ray(self.physics.model.ptr,self.physics.data.ptr,origin,ray,GROUP,True,-1,gid)
            if 0 <= depth < 3 and gid[0] in self.mapping:
                ranges[k],ids[k] = depth,self.mapping[gid[0]]
                rgb[k] = self.physics.model.geom_rgba[gid[0],:3]
        solid = [i for i,o in self.objects.items() if o["solid"]] + list(range(self.capacity,self.capacity+4))
        # Only a nearest visible surface can match the requested optical tag.
        tag = surface_color(self.objects[self.target]["kind"],self.target)
        matched = np.max(np.abs(rgb-tag),axis=1) < 1e-5
        self.f = features(ranges,np.where(matched,100,ids),100,solid,self.last,self.cmd[0])
        if self.scene in CAMERA_SCENES:
            from .binocular import detect
            self.eye_frames = self.binocular_frames()
            names = ("walker/eye_left","walker/eye_right")
            rotations = [self.physics.named.data.cam_xmat[n].reshape(3,3) for n in names]
            fovs = [self.physics.named.model.cam_fovy[n] for n in names]
            self.image_bearing,self.pixel_counts = detect(
                self.eye_frames, rotations, fovs, yaw, saturated_tag=self.scene == "Binocular crossing")
            bearing = self.image_bearing or 0.
            self.f[1:4] = [np.sin(bearing),min(1,abs(bearing)),float(self.image_bearing is not None)]
            matched[:] = False  # the ray planner has no target range in this mode
        if self.goal_id != self.target:
            self.route, self.seen_goal, self.goal_id = [], None, self.target
        radial = np.column_stack((np.cos(yaw+ANGLES),np.sin(yaw+ANGLES)))
        eye_forward = np.array([np.cos(yaw),np.sin(yaw)])
        offsets = .025*np.r_[np.ones(26),-np.ones(26)][:,None]*np.array([-np.sin(yaw),np.cos(yaw)])
        points = pos + .06*eye_forward + offsets + ranges[:,None]*radial
        if matched.any():
            self.seen_goal = (points[matched]+.08*radial[matched]).mean(axis=0)
        for hit_point in points[np.isin(ids,solid) & (ranges<1.25)]:
            self.observed_cells[cell(hit_point)] = self.steps
        self.observed_cells = {k:t for k,t in self.observed_cells.items() if self.steps-t<=160}
        intensity = rgb @ np.array([.2126,.7152,.0722])
        previous = getattr(self,"luminance",intensity)
        self.luminance = intensity
        # Adjacent-facet temporal correlation, kept separate at the eye boundary.
        self.contrast = np.concatenate([np.gradient(v) for v in np.split(intensity,2)])
        self.motion = np.zeros(len(ANGLES))
        for start in (0,26):
            a,b = slice(start,start+25),slice(start+1,start+26)
            self.motion[a] = previous[a]*intensity[b]-previous[b]*intensity[a]
        self.flow = self.last-ranges
        self.last,self.ids = ranges,ids

    def reference(self):
        task = self.env.task
        pos,yaw = self.pose()
        speed = .35+1.65*max(0,self.cmd[1])
        if self.scene == "Follow insect":
            visible = self.ids == self.target
            if visible.any():
                # Measured near-surface depth; keep a gap while the graph steers.
                speed *= np.clip((self.last[visible].min()-.23)/.28,0.,1.)
            else:
                speed *= .4
        omega = 7*self.cmd[0]
        times = np.arange(STRIDE+66)*DT
        theta = yaw+omega*times
        idx = slice(self.steps,self.steps+len(times))
        q,v = task._ref_qpos[idx],task._ref_qvel[idx]
        v[:,:2] = speed*np.column_stack((np.cos(theta),np.sin(theta)))
        q[:,:2] = pos+np.cumsum(v[:,:2]*DT,axis=0)
        q[:,3] = np.cos(theta/2)
        q[:,6] = np.sin(theta/2)
        v[:,5] = omega
        self.plan = q[::8,:2].tolist()

    def advance(self):
        if self.status != "Running":
            return
        if self.scene in ("Changing layout","Blocked route") and self.steps == 100 and 1 in self.objects:
            self.objects[1]["x"]=.64
            self.block_time=self.steps*DT
        self.sync()
        self.sense()
        steering_input = self.f.copy()
        pos,yaw = self.pose()
        threat = max(self.f[4:6]) > .26
        # The maze operator commands an exit coordinate. Walls enter the
        # occupancy grid only through ray observations during the trial.
        maze_planner = self.planner and self.scene == "Cell maze"
        destination = self.positions[self.target] if maze_planner else self.seen_goal
        if self.planner and destination is not None and (threat or maze_planner) and self.steps % 50 == 0:
            proposed = route(pos,destination,self.observed_cells)
            if proposed or maze_planner:
                self.route = proposed
            if proposed:
                self.replans += 1
        while self.route and np.linalg.norm(np.array(self.route[0])-pos)<.20:
            self.route.pop(0)
        if self.route:
            delta = np.array(self.route[0])-pos
            heading = np.arctan2(delta[1],delta[0])-yaw
            steering_input[1:4] = [np.sin(heading), min(1,abs(np.arctan2(np.sin(heading),np.cos(heading)))), 1]
            steering_input[7] = np.sign(np.sin(heading))
        # When a visible barrier stalls progress, hold a lateral visual subgoal
        # for a short interval. Direction is chosen from the less obstructed eye.
        if not self.route and not self.escape_ticks and len(self.path) >= 10 and max(self.f[4:6]) > .25:
            moved = np.linalg.norm(np.array(self.path[-1])-self.path[-10])
            if moved < .10:
                self.escape_sign = 1 if self.f[4] <= self.f[5] else -1
                self.escape_ticks = 14
                self.replans += 1
        if self.escape_ticks and not self.route:
            steering_input[1:4] = [self.escape_sign,.95,1.]
            steering_input[7] = self.escape_sign
            self.escape_ticks -= 1
        if self.scene == "Follow insect" and self.follow_clearance:
            # Include lateral surfaces within leg reach. Frontal weighting in
            # the original obstacle features suppresses flank hazards.
            solid_hits = np.isin(self.ids, [i for i,o in self.objects.items() if o["solid"]])
            risk = np.where(solid_hits, np.clip((.72-self.last)/.45, 0, 1), 0)
            left, right = (side.max() for side in np.split(risk, 2))
            steering_input[4:6] += FOLLOW_CLEARANCE_GAIN * (
                np.maximum(steering_input[4:6], [left, right]) - steering_input[4:6])
            avoidance = FOLLOW_CLEARANCE_GAIN * (right-left)
            steering_input[1] = np.clip(steering_input[1]+1.8*avoidance, -1, 1)
            steering_input[2] = max(steering_input[2], abs(avoidance))
        self.steering_input = steering_input
        self.cmd,self.state = self.models[self.condition].step(steering_input,self.state)
        self.obstacle_frames += int(max(self.f[4:6]) > 0)
        if self.eye_frames is not None and self.image_bearing is not None:
            self.bearing_sum += abs(self.image_bearing)
            self.visible_steps += 1
        elif self.f[3]:
            seen = self.ids == self.target
            self.bearing_sum += abs(np.arctan2(np.sin(ANGLES[seen]).mean(), np.cos(ANGLES[seen]).mean()))
            self.visible_steps += 1
        if self.scene == "Follow insect":
            visible=bool(self.f[3])
            self.reacquired += int(visible and self.ever_visible and not self.was_visible)
            self.was_visible=visible
            self.ever_visible |= visible
        self.reference()
        previous = self.pose()[0]
        spec = self.env.action_spec()
        for _ in range(STRIDE):
            force = self.physics.named.data.xfrc_applied["walker/thorax"]
            force[1] = self.wind + (.08 if self.scene=="Wind" and 80<=self.steps<130 else 0)
            action = self.expert.action(self.ts.observation,self.physics)
            self.ts = self.env.step(spec.minimum+(action+1)*.5*(spec.maximum-spec.minimum))
            self.steps += 1
            contacts = self.physics.data.contact
            hit = any((a in self.mapping and b in self.fly_geoms) or (b in self.mapping and a in self.fly_geoms)
                      for a,b in zip(contacts.geom1,contacts.geom2))
            self.collisions += int(hit and not self.touching)
            self.contact_steps += int(hit)
            self.touching = hit
            pos = self.pose()[0]
            self.travel += np.linalg.norm(pos-previous)
            previous = pos
            self.error_sum += self.distance()
            if self.scene == "Follow insect":
                in_band = .24 <= self.distance() <= .50 and self.was_visible and not hit
                self.follow_steps = self.follow_steps+1 if in_band else 0
                self.best_follow = max(self.follow_steps,self.best_follow)
                if self.follow_steps >= 200:
                    self.status = "Followed"
                elif self.ts.last() or self.steps >= 1200:
                    self.status = "Failed"
            elif self.distance() <= .17:
                self.status="Arrived"
            elif self.ts.last() or self.steps >= 1200:
                self.status="Failed"
            if self.status != "Running":
                break
        self.path.append(previous.tolist())

    def snapshot(self):
        pos,yaw = self.pose()
        return dict(scene=self.scene,planner=self.planner,seed=self.seed,condition=self.condition,target=self.target,status=self.status,
                    follow_dwell_s=self.best_follow*DT,reacquisitions=self.reacquired,time=self.steps*DT,xy=pos.tolist(),yaw=yaw,travel=self.travel,collisions=self.collisions,
                    contact_s=self.contact_steps*DT,follow_clearance=self.follow_clearance,
                    distance=self.distance(),mean_range=self.error_sum/max(1,self.steps),
                    efficiency=float(np.linalg.norm(pos-self.origin)/max(.0001,self.travel)) if self.status=="Arrived" else None,
                    block_time=self.block_time,replans=self.replans,steering_input=getattr(self,"steering_input",self.f).tolist(), obstacle_frames=self.obstacle_frames,
                    tracking_deg=float(np.rad2deg(self.bearing_sum/self.visible_steps)) if self.visible_steps else None, speed=float(np.linalg.norm(self.physics.named.data.cvel["walker/thorax"][3:5])),
                    objects=[dict(id=i,**o,xy=self.positions[i].tolist()) for i,o in self.objects.items()],
                    global_route=self.route,plan=getattr(self,"plan",[]),eye_pose=self.eye_pose,contrast=self.contrast.tolist(),motion=self.motion.tolist(),
                    rays=self.last.tolist(),hits=self.ids.tolist(),flow=self.flow.tolist(),features=self.f.tolist(),
                    activity=self.state.tolist(),commands=self.cmd.tolist(),path=self.path,wind=self.wind)
