"""Bake compact anatomical meshes and cyclic poses from NeuroMechFly contact physics."""
import argparse
import json
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation
from flygym import Fly, SingleFlySimulation
# Load the standalone upstream step provider without optional example trainers.
from importlib.util import spec_from_file_location, module_from_spec
import flygym
spec = spec_from_file_location("reference_steps",Path(flygym.__file__).parent/"examples/locomotion/steps.py")
reference = module_from_spec(spec)
spec.loader.exec_module(reference)
PreprogrammedSteps = reference.PreprogrammedSteps

OUT = Path(__file__).resolve().parents[1] / "neurofly/arena"


def geometry(model, gid):
    mesh = model.geom_dataid[gid]
    start = model.mesh_vertadr[mesh]
    vertices = model.mesh_vert[start:start+model.mesh_vertnum[mesh]]
    start = model.mesh_faceadr[mesh]
    triangles = model.mesh_face[start:start+model.mesh_facenum[mesh]]
    # Cluster on a regular grid to keep detailed anatomical silhouettes affordable.
    width = max(np.ptp(vertices,axis=0))/32
    cells = np.floor((vertices-vertices.min(axis=0))/width).astype(int)
    _, inv = np.unique(cells,axis=0,return_inverse=True)
    counts = np.bincount(inv)
    compact = np.column_stack([np.bincount(inv,weights=axis)/counts for axis in vertices.T])
    faces = inv[triangles]
    faces = faces[(faces[:,0]!=faces[:,1]) & (faces[:,1]!=faces[:,2]) & (faces[:,0]!=faces[:,2])]
    return {"v":compact.round(4).ravel().tolist(),"i":faces.ravel().tolist()}


def bake(mode,hz):
    steps = PreprogrammedSteps()
    fly = Fly(enable_adhesion=True,init_pose="stretch",control="position")
    sim = SingleFlySimulation(fly=fly,cameras=[],timestep=.0001)
    obs,_ = sim.reset(seed=7)
    model, data = sim.physics.model, sim.physics.data
    ids = [g for g in range(model.ngeom) if model.geom_dataid[g]>=0 and model.id2name(g,"geom") and "/" in model.id2name(g,"geom")]
    names = [model.id2name(g,"geom").split("/")[-1] for g in ids]
    thorax = names.index("Thorax")
    if mode=="walk":
        parts = [dict(name=name,**geometry(model,g)) for g,name in zip(ids,names)]
        (OUT/"anatomy.json").write_text(json.dumps(parts,separators=(",",":")))
    # Precompute upstream joint trajectories. Offsets form alternating tripods.
    samples = 256
    angles=[]; adhesion=[]
    for phase in np.arange(samples)*2*np.pi/samples:
        phases = phase+np.pi*(np.arange(6)%2)
        angles.append(np.concatenate([steps.get_joint_angles(leg,p) for leg,p in zip(steps.legs,phases)]))
        adhesion.append([steps.get_adhesion_onoff(leg,p) for leg,p in zip(steps.legs,phases)])
    rest = np.asarray(angles[0])
    frames=[]; positions=[]; up=[]
    n=round(1/sim.timestep)
    first=n-round(1/hz/sim.timestep)
    sample_times=set(np.linspace(first,n-1,32,endpoint=False,dtype=int))
    for i in range(n):
        phase_index=int(i*sim.timestep*hz*samples)%samples
        action={"joints":rest+(angles[phase_index]-rest)*min(1,i/500),"adhesion":np.array(adhesion[phase_index],dtype=int)}
        obs,_,terminated,truncated,_=sim.step(action)
        if terminated or truncated: raise RuntimeError(f"Premature termination at {i}")
        pos=data.geom_xpos[ids]
        if i%100==0:
            positions.append(pos[thorax].copy())
            up.append(float(obs["fly_orientation"][0]))
        if i in sample_times:
            # Remove world translation and heading but preserve height and body attitude.
            front=np.asarray(obs["fly_orientation"])
            rot=Rotation.from_euler("z",-np.arctan2(front[1],front[0]))
            origin=pos[thorax]*[1,1,0]
            coords=rot.apply(pos-origin)
            quats=(rot*Rotation.from_matrix(data.geom_xmat[ids].reshape(-1,3,3))).as_quat()
            frames.append(np.column_stack((coords,quats)).round(5).tolist())
    positions=np.array(positions)
    speed=float((positions[-1,0]-positions[30,0])/.69)
    report=dict(hz=hz,speed=speed,forward_mm=float(positions[-1,0]-positions[0,0]),
                duration_s=1,min_thorax_mm=float(positions[30:,2].min()),min_forward_alignment=min(up[30:]),
                frames=frames)
    if not np.isfinite(speed) or speed<=0 or report["min_thorax_mm"]<.3:
        raise RuntimeError(str({k:v for k,v in report.items() if k!="frames"}))
    (OUT/(mode+".json")).write_text(json.dumps(report,separators=(",",":")))
    print(mode,{k:v for k,v in report.items() if k!="frames"},flush=True)
    sim.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("mode",choices=("walk","run"))
    parser.add_argument("hz",type=float)
    args=parser.parse_args()
    bake(args.mode,args.hz)
