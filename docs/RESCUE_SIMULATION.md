# Offline valley survey

The viewer starts in **Hex drone** supply mode. Select **Survey fly** in the mission menu before following this survey protocol. The separate [supply and recovery protocol](AID_DELIVERY.md) covers damage observers, GPS references, automatic return and the different flight models.

Kestrel Valley is a fictional flood and landslide exercise. Its purpose is to test a short, map-assisted, out-and-back flight when the browser has no connection. All coordinates and energy values belong to the model. This exercise does not establish the ability to find people, relay emergency messages, navigate an unknown disaster zone, or deploy a physical aircraft.

## Run the exercise

In the configured Windows workspace, double-click **Start-Rescue.cmd**. This builds the offline viewer and opens it directly from disk. Alternatively, run the following commands from the repository root.

~~~powershell
.\.venv\Scripts\python.exe -m neurofly.export --rescue
~~~

The export requires the project's Python dependencies, the checked-in graph and healthy checkpoint. After the build, **results/index.html** contains the geometry, textures, Three.js, weights, map and controls. You can copy that file to another WebGL-capable computer, open it and select **Rescue** without a Python process or internet access. The separate Navigation lab needs the local server. The Research archive needs the companion research.html file.

For the live dashboard, use `python -m neurofly.dashboard` and visit [Rescue](http://127.0.0.1:8765/#rescue). The City and Rescue tabs keep separate in-memory state when switching within the page. Reloading, opening another workspace page or resetting can discard an unsaved survey.

1. Open the map with **M** to inspect the orange base, teal outpost and rockfall. The dashed line is the proposed path. The solid line is the measured track.
2. Select **Launch survey**. Use the camera control, drag or scroll to inspect the flight. Space pauses time. The speed selector controls playback.
3. Select **Survey image** during the final approach or after touchdown. A separate downward camera captures one north-up image at the first outbound descent. The camera is mounted 0.95 model units above the contact point. It excludes the fly, its auxiliary contact decal and the rain overlay. The image is available even if touchdown subsequently fails.
4. After a successful landing, select **Return to base**. The simulator plans a fresh route from the actual touchdown location and keeps the remaining energy. The **Report** button saves a local JSON file with the model hashes, geometry, plan events, faults, telemetry and JPEG when captured. No transmission, survivor detection or automatic upload occurs.
5. To explore failure, change crosswind, select rain, or impair steering or either wing under **Custom faults**. Fault durations count flight time. Reset clears damage and the log, retains the weather and wind, and puts the fly back at base. Reset the wind to zero and choose Clear for the reference run.

## What drives movement in Survey fly

- **Terrain** — `rescue_course.js` defines a deterministic height field and cylindrical bounds for rocks, huts and trees. `rescue_scene.js` samples it for the render mesh. The optical ripples move over a fixed flood plane. The distant mountains are scenery beyond the mapped area.
- **Planning** — A* uses a two-unit grid and checks full line segments against object radii expanded by 3.4 units. A visibility pass removes redundant points. The planner knows exact position and the stored map. It conservatively goes around obstacles at all heights. It can cross water in flight, and water contact ends the trial.
- **Graph** — `city_brain.py` verifies the graph and checkpoint digests in `results/binocular-food/validation.json` and checks the directed edge set. `brain.js` evaluates the healthy 138-node, 705-edge controller at 50 Hz. Each sample uses three recurrent passes. The input is a planned bearing, with the cue marked present and obstacle channels zero. It does not use image pixels. Input bearings are clipped to ±π/2.
- **Steering** — The learned readout has an offset at zero bearing. Two mirrored evaluations with independent recurrent histories use the same weights. Half the difference in turn commands drives yaw. Mean pace controls desired forward speed, with braking for turns and the goal. The displayed activity is mean absolute model state over both evaluations. These adaptations are specific to the demo. This is a small FlyWire-derived network, with no claim of a complete biological brain or learned wing control.
- **Flight** — `rescue_flight.js` integrates translation and yaw at 120 Hz. Model gravity is 9.81 u/s². Thrust per mass is capped at 22 u/s² times remaining wing authority, with vertical and horizontal control sharing that budget. Rain adds gusts, raises linear drag and reduces the thrust limit by 9%. The altitude controller uses a look-ahead ground sample. Energy drains with simulated time, thrust and speed. All constants are illustrative. The model omits fluid dynamics, wing-resolved forces, sensor noise, and battery calibration.
- **Landing** — Success requires actual ground contact in the descent phase within 1.5 units of the correct pad, vertical speed at most 1.15 u/s and horizontal speed at most 1.2 u/s. A blocked route, contact with obstacles or water, hard landing, or flight timeout is recorded as failure. The report stores touchdown only for a successful survey. The full return is recorded separately in the phase events.
- **City** — `dynamics.js` works in millimetres. Its reduced model applies gravity, linear drag, wing-limited lift, traction, landing friction and vehicle contact. Roofs, curbs, overhangs, water, docks, trunks and posts have simplified contact geometry. Decorative objects and pedestrians do not all have collision shapes. The city still uses recorded leg poses. Its 10-second fault comparison is a demo, separate from the MuJoCo experiments.
- **Scientific boundary** — The Flybody walking, binocular, training, neural damage and rewiring experiments are separate. The valley's wing and steering sliders impair actuator authority. They do not delete neurons or demonstrate rewiring recovery. See [Navigation validation](NAVIGATION_VALIDATION.md) for the camera-driven walking studies.

## Reproduce the checks

From the Windows workspace with Node.js and Chrome available, run the following commands.

~~~powershell
$env:OPENBLAS_NUM_THREADS = '1'
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m neurofly.export
.\.venv\Scripts\python.exe scripts/verify_city.py 'C:\Program Files\Google\Chrome\Application\chrome.exe' --camera-output results/valley-outpost.jpg
.\.venv\Scripts\python.exe scripts/capture_rescue.py 'C:\Program Files\Google\Chrome\Application\chrome.exe' results/valley-flight.png --seconds 5.1
~~~

The offline Chrome check uses software WebGL and directly steps the same simulation handlers as the browser frame loop. It checks the five city food routes, a two-leg valley flight, image and report export, fault handling and workspace restoration. The controller parity test compares JavaScript against the Python controller. Separate tests verify route clearance and blocking, frequency independence, loss of wing power over water, depleted energy and a disabled turn decoder.

The clear, zero-wind browser check on 19 December 2026 completed the round trip in **28.7167 simulated seconds** with **40.05%** of the model energy remaining. Disabling both wings prevented takeoff. The default map and checkpoint are fixed, so this is a regression reference for one simulated route. It provides no estimate of generalization or performance in the field.
