# Offline PX4 flight trials

## Two experiments

**NEUROFLY Rescue** is the interactive graph controller experiment. It runs in a browser from the exported local HTML file. Open **Sensors** to see two 64 × 36 simulated depth views and to configure a GPS outage. The graph uses the bearing of the next route point. The flight models estimate actuator health from simulated responses and can redistribute control. See the [recovery protocol](AID_DELIVERY.md).

**PX4 SITL** runs the compiled PX4 autopilot on Ubuntu inside WSL. The NEUROFLY depth detector and A* planner run under QuickJS. They supply a detour to PX4 through a temporary MAVLink mission. PX4 controls attitude, position, motor commands and landing. Neither the neural decoder nor the browser's actuator recovery routine runs inside PX4. The browser's GPS outage switch applies only to the browser experiment.

Both tests are simulations. No real ESC, GPS receiver, onboard camera, physical package or communications network was used. NEUROFLY has no flight deployment target. Do not install the simulation extension as aircraft firmware. The tests do not justify sending a vehicle into a disaster zone.

## Run on the configured Windows workstation

1. Launch **Start-Rescue.cmd** for the interactive trial. Select an aircraft and choose **Sensors**. Launch the mission. The two false-color images use nearer and farther depth values. The simplified renderer uses terrain and obstacle envelopes. It provides metric depth directly. It does not recover depth from ordinary RGB video.
2. Launch **Start-PX4.cmd** for the separate four-aircraft PX4 sweep. It starts Ubuntu, runs each vehicle sequentially at a requested 6× speed and opens a local HTML results page. The runner does not download sources or packages. It requires the prebuilt WSL environment. Actual simulation speed depends on host load.
3. Review events, positions, warnings, measured fault effects and the return landing. Each batch writes a new directory under **results/px4-run-…**. The dashboard can open the saved summary at [PX4 results](http://127.0.0.1:8765/px4). Failed trials return a nonzero exit status and retain their evidence.

From PowerShell at the repository root, the arguments are vehicle, loss fraction and requested speed. The supported vehicle names are `all`, `quad`, `hex`, `plane` and `flapping`.

~~~powershell
wsl.exe -d Ubuntu --exec bash scripts/px4/run.sh all 0.15 6
wsl.exe -d Ubuntu --exec bash scripts/px4/run.sh quad 0 5
wsl.exe -d Ubuntu --exec bash scripts/px4/run.sh hex 1 5
.\.venv\Scripts\python.exe scripts\validate_delivery.py --airframes --output results\airframes-sensors.json
~~~

The final command runs the browser controller under Node. It compares compensation enabled and disabled using the same actuator loss, neural mask and temporary GPS outage for each vehicle.

## Build prerequisites

The initial setup requires internet. Subsequent flight runs do not. The tested system used Ubuntu under WSL 2, Git, GNU make, gcc-13 and g++-13, zip, unzip, pkg-config, bc, iproute2, util-linux and uv. The configured WSL distribution permits private network and mount namespaces. The launcher brings up only loopback and creates a private temporary filesystem. The Python harness checks both the network namespace and visible interfaces before opening its local socket. It starts and stops its own PX4 process. It accepts no target addresses, serial devices, arbitrary mission uploads or real destination coordinates.

The build script expects uv on PATH or at `$HOME/neurofly-sitl-116/uv`. It checks out [PX4 v1.16.0](https://github.com/PX4/PX4-Autopilot/tree/6ea3539157ca358c70a515878b77077af7d4611d) in that dedicated directory. It uses a separate Python 3.11 environment with pinned packages. The extension checks the exact source digest before touching the SIH physics file. The source checkout and build are external to this project.

~~~powershell
wsl.exe -d Ubuntu --exec bash scripts/px4/build.sh
~~~

## Flight model and evidence

PX4's [SIH simulator](https://docs.px4.io/v1.16/en/sim_sih/) runs on the workstation. A stock quad and fixed-wing SIH model are extended with simulator-only loss injection. The hex uses six matched rotor positions and signs in the allocator and force equations. The flapping proxy interprets four channels as forward and aft components of two wings, with cycle-averaged force and a small periodic lift ripple. It has no resolved wing aerodynamics or experimental validation.

1. Wait for a simulated 3D GPS fix, a global position, a landed state and PX4 readiness. The origin is the initial simulator fix. Test offsets are fixed local distances. No private coordinates are taken from the user.
2. Launch with a survey hold. The fixed-wing survey retains a feasible recovery landing pattern. The virtual stereo rig points along the outbound course. It makes two consistent observations from the current estimated aircraft pose. The detector compares both rendered depth frames to expected terrain, fits a disk and returns an obstacle estimate. The A* planner receives the fitted disk. The simulated obstacle is a **virtual exclusion cylinder** in the companion test range. PX4's flat SIH world has no physical collision mesh for that cylinder.
3. Upload the computed detour while airborne. The runner checks every received GPS track segment against the exclusion radius, including the return. The 72 m hover-capable course and 1,620 m fixed-wing course use different scales to allow a landing approach. The detector is a single stabilized survey during climb. The browser exercise additionally runs continuous camera sampling at 8 Hz.
4. After the outbound flight starts, apply persistent partial or complete loss to M2 on the quad and hex, the left virtual wing on the flapping proxy, or the propeller on the airplane. The change affects the SIH force calculation downstream of the actuator lag. A log entry records the command and output after loss. PX4's normal feedback may compensate for some losses. A mission completion does not establish autonomous fault diagnosis, reconfiguration or repair by PX4.
5. Require a landed and disarmed aircraft with a GPS fix at the outpost before recording an unload after 1.5 simulated seconds. The return is a fresh mission with the loss still present. The simulator tracks a logical package. It does not simulate a mechanical release or mass change inside SIH. The landing tolerance is 3 m for the hovering models and 15 m for the airplane. The airplane adjusts its return approach from the observed stop at the outpost. Both pad centres and acceptance limits are fixed.
6. A passing report requires positive clearance along the sampled track, GPS evidence, applied-loss verification, two completed PX4 landings, the virtual unload and return. Timeouts and out-of-tolerance landings are failures. The JSON records the build hash, events, measured positions relative to the origin, GPS fix status, warnings and the model-specific loss. It is a software regression test on one range. It does not determine a safe operating envelope.

## Recorded flight trials

The [12-flight comparison](../results/px4/flight-tests.html) contains one flight per cell, with a fresh simulator process each time. The three batches ran concurrently with requested speed 6×. Every trial logged a detection while airborne, an updated mission and positive horizontal clearance. All recorded actuator outputs matched the loss settings within log rounding. The clearance and fix data come from simulated telemetry. The shortest gap in the table was 7.15 m.

| Model | Actuator under test | Healthy | 15% loss | 100% loss |
| --- | --- | --- | --- | --- |
| Quad | M2 | Returned | Unloaded, invalid GPS fix at base | Timeout |
| Hex | M2 | Returned | Returned | Timeout |
| Flapping proxy | Left virtual wing | Returned | Returned | Timeout |
| Fixed wing | Propeller | Returned | Stopped 15.75 m from outpost | Timeout |

Returned means both landings and a simulated unload were verified. The quad stopped 0.34 m from base, but the last GPS fix type was 0. Its logs include sensor timeouts. The original catch-all error says “Outside destination tolerance”. The current runner distinguishes a missing fix, excessive height and a missed pad. The plane missed the 15 m limit by 0.75 m. The runner withheld the unload. No complete-loss trial finished the delivery.

The [archive](../results/px4/index.html) includes prior attempts and development failures. For example, an earlier healthy airplane stopped 18.39 m from the destination. A runway offset adjustment preceded the new comparison. Early attempts used different landing criteria or ground scans. Avoid pooling the archive as a success rate. The four earlier 15% airborne trials that passed demonstrate that the result can vary between runs. The tests do not isolate the effects of processor load, scheduling or sensor timing.

The comparison used the batches ending in `055413-2AlI`, `055413-6BpN` and `055413-UG79` in increasing order of loss. To repeat the conditions sequentially and save a separate report, run these commands from the project directory in PowerShell. Failures are expected in the complete-loss trials.

~~~powershell
foreach ($loss in '0','0.15','1') {
    wsl.exe -d Ubuntu --exec bash scripts/px4/run.sh all $loss 6
}
~~~

Each command prints its batch directory. To compare saved batches, pass their directories to `scripts/px4/report.py` and select a new output file with `--output`.

## Fixed-wing approach follow-up

In a [sequential 15% loss repeat at 5×](../results/px4-run-20261223-055851-oXQX/index.html), the three hovering models completed both legs. The airplane delivered at 13.15 m from the outpost centre. It landed at base 15.26 m from the centre, outside the allowed 15 m. The batch recorded three passes and one failure. The hex reported a preflight GPS drift warning and had a 3D fix at each landing.

That repeat and the 12-flight comparison used a 47 m fixed aim offset. The updated experiment starts from 45 m, the rounded median of seven outbound stops in the development and comparison data. These are estimated distances from the commanded landing point to the final GPS stop along the runway, including any approach error. The seven measurements were approximately 44.62, 40.15, 56.33, 47.53, 53.48, 31.27 and 33.91 m. This calibration belongs only to this SIH runway and aircraft.

After a valid outbound landing the controller adds half the measured signed along-track error to the return offset. The correction is bounded to ±7.5 m. An early stop reduces the offset and a long stop increases it. The return travels in the opposite direction. The estimator receives the stop position and uses no knowledge of the injected fault. The event log records the original aim, error and revised aim. None of the earlier results were rescored.

The [two follow-up flights](../results/px4/runway.html) used this experimental approach and the same 15 m acceptance radius. The aircraft had a 3D GPS fix on each landing and verified actuator output. The controller included the revised aim in each return mission.

| Propeller loss | Outpost error | Revised aim before home | Base error | Verdict |
| --- | ---: | ---: | ---: | --- |
| 15% | 5.75 m | 42.24 m | 0.60 m | Delivered and returned |
| 0% | 2.77 m | 43.62 m | 18.39 m | Delivered, missed base |

One flight per setting cannot establish improvement. The healthy failure shows that outbound error alone is an unreliable predictor of return error. Test repeatability across independent runs, runway directions, approach speeds and wind before using a more complex predictor. Keep the landing criterion fixed during those comparisons.

## Limits of the comparison

The browser presets use a seeded neural lesion and different damage levels per aircraft. PX4 tests isolate actuator effectiveness with a common fraction. GPS reception and internet access are independent test variables. Only the browser simulates a temporary GPS outage here. None of these trials validate degraded GNSS in a real environment, electronic speed controller telemetry, payload handling, communications, terrain mapping, real camera vision or autonomous emergency operation.
