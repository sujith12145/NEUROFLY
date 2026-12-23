"""Offline SIH test harness. Only the PX4 process started here is addressable."""
import argparse
from contextlib import contextmanager
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import time

os.environ["MAVLINK20"] = "1"
from pymavlink import mavutil
import quickjs

from plant import hex_airframe
from evidence import check_landing, landing_radius, return_aim, verify_effect


PROJECT = Path(__file__).resolve().parents[2]
SOURCE = Path.home() / "neurofly-sitl-116/PX4-Autopilot"
BUILD = SOURCE / "build/px4_sitl_default"
PIN = "6ea3539157ca358c70a515878b77077af7d4611d"
M = mavutil.mavlink
SCALE = {"quad": 2, "hex": 2, "flapping": 2, "plane": 45}
# A virtual vertical cylinder in the synthetic flat SIH test range.
ZONE = {"x": 18, "y": 0, "r": 4, "height": 15}
# Median of seven completed outbound SIH stops, rounded to metres. Only
# offsets the approach. Both acceptance tests use the original pad centres.
ROLLOUT_M = 45


def gap_to_zone(a, b, scale):
    """Continuous horizontal clearance along a telemetry segment."""
    dn,de=b[0]-a[0],b[1]-a[1]
    n,e=ZONE["x"]*scale-a[0],ZONE["y"]*scale-a[1]
    u=min(1,max(0,(n*dn+e*de)/(dn*dn+de*de or 1)))
    return math.hypot(n-u*dn,e-u*de)-ZONE["r"]*scale


def require_isolation():
    if {name for _, name in socket.if_nameindex()} != {"lo"}:
        raise RuntimeError("Run via the simulator launcher inside a loopback-only network namespace")
    if os.readlink("/proc/self/ns/net") == os.readlink("/proc/1/ns/net"):
        raise RuntimeError("A new Linux network namespace is required")
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=SOURCE, text=True).strip()
    if revision != PIN:
        raise RuntimeError("Unexpected PX4 build source")


@contextmanager
def simulation(model, output, speed):
    require_isolation()
    binary = BUILD / "bin/px4"
    with tempfile.TemporaryDirectory(prefix="neurofly-px4-") as folder:
        work = Path(folder)
        etc = shutil.copytree(BUILD / "etc", work / "etc")
        if model == "hex":
            airframe = etc / "init.d-posix/airframes/10040_sihsim_quadx"
            airframe.write_text(hex_airframe(airframe.read_text()))
        env = dict(PATH=str(BUILD / "bin")+":/usr/bin:/bin", HOME=folder,
                   PX4_SIMULATOR="sihsim", PX4_SIM_SPEED_FACTOR=str(speed),
                   PX4_SIM_MODEL="sihsim_airplane" if model=="plane" else "sihsim_quadx",
                   NEUROFLY_PLANT=model)
        link = mavutil.mavlink_connection("udpin:127.0.0.1:14550", source_system=255, source_component=190)
        with (output/"px4.log").open("wb") as stream:
            proc = subprocess.Popen([str(binary), "-d", "-w", folder, "-s", "etc/init.d-posix/rcS"],
                                    cwd=work, env=env, stdin=subprocess.DEVNULL,
                                    stdout=stream, stderr=subprocess.STDOUT)
            try:
                yield Flight(proc, link, work, model)
            finally:
                link.close()
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait()


class Lookout:
    """Render and detect in the same QuickJS code shipped to the browser."""
    def __init__(self):
        self.vm = quickjs.Context()
        for name in ("rescue_course.js", "flight_vision.js"):
            self.vm.eval((PROJECT/"neurofly/arena"/name).read_text())
        self.vm.eval("""
        const range={halfX:60,halfY:50,ground:()=>0,water:0,obstacles:[]};
        const camera=createFlightVision(range);
        const goal={x:36,y:0};
        function scan(json){
            const {pose,scene}=JSON.parse(json);
            const detection=camera.capture(pose,scene);
            const plan=detection?planRescueRoute({...range,obstacles:camera.known},pose,goal):[];
            return JSON.stringify({plan,detection,summary:camera.summary});
        }
        """)

    def observe(self, x, y, t, scene, height=0):
        # A stabilized survey pair facing along the outbound course.
        return json.loads(self.vm.get("scan")(json.dumps({
            "pose":dict(x=x,y=y,z=height,heading=0,t=t),"scene":scene})))


class Flight:
    def __init__(self, process, link, work, model):
        self.proc, self.link, self.work, self.model = process, link, work, model
        self.clock = self.last_beat = self.fix = 0
        self.armed = False
        self.land = self.seq = None
        self.origin = self.position = None
        self.trace = []
        self.events = []
        self.scale = SCALE[model]
        self.last_record = -1
        self.mode = ""
        self.minimum_gap=None
        self.previous=None
        self.gps_samples=0
        self.return_rollout=ROLLOUT_M

    def event(self, kind, **info):
        self.events.append(dict(t=round(self.clock,3),event=kind,**info))
        print(self.events[-1], flush=True)

    def receive(self):
        if self.proc.poll() is not None:
            raise RuntimeError("PX4 exited before completion")
        now = time.monotonic()
        if now-self.last_beat > .08:
            self.link.mav.heartbeat_send(M.MAV_TYPE_GCS,M.MAV_AUTOPILOT_INVALID,0,0,M.MAV_STATE_ACTIVE)
            self.last_beat = now
        m = self.link.recv_match(blocking=True,timeout=.05)
        if m is None or m.get_srcSystem() != 1:
            return None
        kind=m.get_type()
        if kind=="HEARTBEAT" and m.autopilot==M.MAV_AUTOPILOT_PX4:
            self.armed=bool(m.base_mode & M.MAV_MODE_FLAG_SAFETY_ARMED)
            mode=mavutil.mode_string_v10(m)
            if mode!=self.mode:
                self.mode=mode
                self.event("mode",mode=mode,armed=self.armed)
        elif kind=="GPS_RAW_INT":
            self.fix=m.fix_type
            if self.fix>=3:
                self.gps_samples+=1
        elif kind=="GLOBAL_POSITION_INT":
            self.clock=m.time_boot_ms/1000
            self.position=(m.lat/1e7,m.lon/1e7,m.relative_alt/1000)
            if self.origin:
                here=self.local()[:2]
                gap=gap_to_zone(self.previous or here,here,self.scale)
                self.previous=here
                self.minimum_gap=gap if self.minimum_gap is None else min(self.minimum_gap,gap)
            if self.origin and self.clock-self.last_record>=.2:
                self.last_record=self.clock
                x,y,z=self.local()
                self.trace.append(dict(t=self.clock,n=round(x,3),e=round(y,3),h=round(z,3),
                                       speed=round(math.hypot(m.vx,m.vy)/100,3),fix=self.fix,
                                       seq=self.seq,mode=self.mode,armed=self.armed,landed=self.land))
        elif kind=="EXTENDED_SYS_STATE":
            self.land=m.landed_state
        elif kind=="MISSION_CURRENT" and m.seq!=self.seq:
            self.seq=m.seq
            self.event("waypoint",seq=m.seq)
        elif kind=="STATUSTEXT" and m.severity<=4:
            self.event("px4",message=m.text)
        elif kind=="COMMAND_ACK":
            self.event("ack",command=m.command,result=m.result)
        return m

    def wait(self, predicate, seconds, label):
        end=time.monotonic()+seconds
        while time.monotonic()<end:
            m=self.receive()
            if predicate(m):
                return m
        raise TimeoutError(f"{label} at {self.clock:.1f}s, fix {self.fix}, mode {self.mode}, seq {self.seq}")

    def local(self):
        lat,lon,z=self.position
        return ((lat-self.origin[0])*111195,(lon-self.origin[1])*self.lon_scale,z)

    def mission(self, points):
        # Only local synthetic offsets are accepted. The GPS origin comes
        # from this private simulator. There is no external waypoint input.
        items=[]
        for i,(cmd,n,e,h) in enumerate(points):
            if cmd==M.MAV_CMD_DO_LAND_START:
                items.append(M.MAVLink_mission_item_int_message(
                    1,1,i,M.MAV_FRAME_MISSION,cmd,0,1,0,0,0,0,0,0,0))
                continue
            items.append(M.MAVLink_mission_item_int_message(
                1,1,i,M.MAV_FRAME_GLOBAL_RELATIVE_ALT_INT,cmd,int(i==0),1,
                0,0,0,float("nan"),round((self.origin[0]+n/111195)*1e7),
                round((self.origin[1]+e/self.lon_scale)*1e7),h))
        self.link.mav.mission_count_send(1,1,len(items))
        def requested(m):
            if not m:
                return False
            if m.get_type() in ("MISSION_REQUEST_INT","MISSION_REQUEST"):
                self.link.mav.send(items[m.seq])
            if m.get_type()=="MISSION_ACK":
                if m.type!=M.MAV_MISSION_ACCEPTED:
                    raise RuntimeError(f"Mission rejected, MAV_MISSION_RESULT {m.type}")
                return True
            return False
        self.wait(requested,8,"mission upload")
        self.event("uploaded",items=points)
        # MISSION_ACK confirms storage. Navigator validates it asynchronously.
        accepted=self.clock
        updating=self.armed
        self.wait(lambda m:self.clock>accepted+1.5,5,"navigator validation")
        if updating:
            if not self.armed or self.mode!="MISSION":
                raise RuntimeError("Lost active mission while updating the detour")
            self.event("inflight_update")
            return
        self.link.mav.command_long_send(1,1,M.MAV_CMD_MISSION_START,0,0,0,0,0,0,0,0)
        self.wait(lambda m:self.armed,10,"start mission")

    def points(self, path, inbound):
        scale=self.scale
        fixed=self.model=="plane"
        altitude=42 if fixed else 10
        target=0 if inbound else 36*scale
        start=36*scale-target
        takeoff=M.MAV_CMD_NAV_TAKEOFF
        wp=M.MAV_CMD_NAV_WAYPOINT
        land=M.MAV_CMD_NAV_LAND
        # Straight runway departure, turns before descent for the airplane.
        points=[(takeoff,start+(240 if fixed else 0),0,altitude)]
        if fixed and inbound:
            points.extend([(wp,start+300,350,altitude),(wp,start,450,altitude)])
        points.extend((wp,p["x"]*scale,p["y"]*scale,altitude) for p in path[1:-1])
        if fixed:
            target+=self.return_rollout if inbound else -ROLLOUT_M
            points.extend([(M.MAV_CMD_DO_LAND_START,0,0,0),
                           (wp,target+(500 if inbound else -500),0,altitude)])
        else:
            points.append((wp,target,0,altitude))
        points.append((land,target,0,0))
        return points

    def leg(self, path, inbound, loss):
        self.mission(self.points(path,inbound))
        self.wait(lambda m:self.land==M.MAV_LANDED_STATE_IN_AIR and self.local()[2]>4,
                  30,"airborne")
        self.event("airborne",inbound=inbound)
        takeoff=self.clock
        applied=False
        def arrived(m):
            nonlocal applied
            if self.minimum_gap is not None and self.minimum_gap<=0:
                raise RuntimeError("Estimated trajectory entered the exclusion zone")
            if loss and not applied and self.clock-takeoff>=3:
                (self.work/"neurofly.loss").write_text(str(loss))
                self.event("injected",loss=loss)
                applied=True
            if self.clock-takeoff>(370 if self.model=="plane" else 125):
                raise TimeoutError("simulated flight time limit")
            return not self.armed and self.land==M.MAV_LANDED_STATE_ON_GROUND
        self.wait(arrived,155,"landing and auto-disarm")
        x,y,h=self.local()
        distance=math.hypot(x-(0 if inbound else 36*self.scale),y)
        self.event("touchdown",inbound=inbound,distance_m=distance,altitude=h,fix=self.fix)
        check_landing(self.model,distance,h,self.fix)
        if not inbound and self.model=="plane":
            error=x-36*self.scale
            self.return_rollout=return_aim(ROLLOUT_M,error)
            self.event("runway_update",error_m=error,prior_m=ROLLOUT_M,
                       return_aim_m=self.return_rollout)

    def run(self, loss, inflight):
        self.wait(lambda m:self.fix>=3 and self.position and self.clock>=12 and
                  self.land==M.MAV_LANDED_STATE_ON_GROUND and self.mode,25,"GPS readiness")
        self.origin=self.position
        self.lon_scale=111195*math.cos(math.radians(self.origin[0]))
        eyes=Lookout()
        if inflight:
            # Start with a climb and a holding point clear of the obstacle.
            # The final route cannot be uploaded until two frames agree.
            plane=self.model=="plane"
            z=42 if plane else 10
            survey=[(M.MAV_CMD_NAV_TAKEOFF,240 if plane else 0,0,z),
                    (M.MAV_CMD_NAV_LOITER_UNLIM,300 if plane else 6,0,z)]
            if plane:
                # Retain a feasible landing pattern back to the original
                # runway, including on the initial survey mission.
                survey.extend([(M.MAV_CMD_NAV_WAYPOINT,300,350,z),
                               (M.MAV_CMD_DO_LAND_START,0,0,0),
                               (M.MAV_CMD_NAV_WAYPOINT,0,500,z),
                               (M.MAV_CMD_NAV_LAND,0,0,0)])
            self.mission(survey)
            self.wait(lambda m:self.land==M.MAV_LANDED_STATE_IN_AIR and self.local()[2]>4,
                      30,"survey takeoff")
        start=self.clock
        for i in range(4):
            self.wait(lambda m:self.clock>=start+i*.15,3,"depth scan")
            n,e,h=self.local()
            result=eyes.observe(n/self.scale,e/self.scale,self.clock-start,[ZONE],
                                max(0,h/self.scale))
            if result["detection"]:
                break
        self.event("scan",height_m=h,in_flight=self.land==M.MAV_LANDED_STATE_IN_AIR,**result)
        path=result["plan"]
        if len(path)<3:
            raise RuntimeError("Obstacle not detected or no detour")
        self.leg(path,False,loss)
        landed=self.clock
        self.wait(lambda m:self.clock-landed>=1.5,6,"unload dwell")
        self.event("virtual_unload")
        self.leg(path[::-1],True,0)
        self.event("home")


def trial(model,loss,output,speed,inflight):
    output.mkdir(parents=True,exist_ok=True)
    report=dict(model=model,loss=loss,px4=PIN,simulator="PX4 SIH SITL",scale=SCALE[model],zone=ZONE,
                network="isolated loopback",binary_sha256=hashlib.sha256((BUILD/"bin/px4").read_bytes()).hexdigest())
    with simulation(model,output,speed) as f:
        try:
            f.run(loss,inflight)
        except (RuntimeError,TimeoutError) as exc:
            report["error"]=str(exc)
            f.event("failed",reason=str(exc))
        report.update(events=f.events,trace=f.trace,gps_fixes=f.gps_samples,
                      tolerance_m=landing_radius(model), minimum_gap_m=f.minimum_gap)
    log=(output/"px4.log").read_text(errors="replace")
    plant=re.findall(r"NEUROFLY plant=([a-z]+) loss=([0-9.]+) command=([-0-9.]+) effective=([-0-9.]+)",log)
    report["plant"]=plant
    report["fault_verified"]=verify_effect(plant,model,loss)
    report["warnings"]=[line for line in log.splitlines() if line.startswith(("WARN","ERROR"))]
    report["landed_missions"]=log.count("Mission finished, landed")
    report["delivered"]=any(e["event"]=="virtual_unload" for e in f.events)
    report["returned"]=any(e["event"]=="home" for e in f.events)
    report["passed"]=bool(report["fault_verified"] and (f.minimum_gap or 0)>0 and
                          report["landed_missions"]>=2 and f.gps_samples>=2 and
                          report["delivered"] and report["returned"])
    (output/"report.json").write_text(json.dumps(report,indent=1))
    print(model,loss,{k:v for k,v in report.items() if k not in ("trace","events","warnings")},flush=True)
    return report["passed"]


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("model",choices=tuple(SCALE))
    p.add_argument("--loss",type=float,default=.15)
    p.add_argument("--speed",type=float,default=6)
    p.add_argument("--in-flight",action="store_true",help="Launch to a hold point before scanning and replanning")
    p.add_argument("--output",type=Path,required=True)
    args=p.parse_args()
    if not (0<=args.loss<=1 and .1<=args.speed<=12):
        p.error("Invalid trial settings")
    raise SystemExit(0 if trial(args.model,args.loss,args.output,args.speed,args.in_flight) else 1)
