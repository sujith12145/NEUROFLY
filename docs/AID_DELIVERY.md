# Offline deliveries and fault recovery

NEUROFLY is a local research simulator. All four aircraft share a fictional flood and landslide map. There is no radio, real actuator output, aircraft firmware, validated cargo capacity, real obstacle map or live emergency service. Do not load these models onto a vehicle. A successful run is evidence only for that simulated scenario.

## Try a round trip

1. Run **Start-Rescue.cmd**, or open [Rescue](http://127.0.0.1:8765/#rescue) with the dashboard running. The generated **results/index.html** runs from disk in a WebGL browser. Select Rescue if it opens in the city.
2. Choose **Hex drone**, **Quad drone**, **Fixed wing** or **Flapping wing**. **Supply fly** retains the simpler map-assisted delivery baseline. **Survey fly** retains the [survey protocol](RESCUE_SIMULATION.md).
3. Open the test button above **Fault test** to see the scheduled loss. Toggle recovery, disable the preset or use **Set a custom fault**. A manual fault before the scheduled event cancels that event. Change settings before launch. **Compare recovery off and on** runs matched copies from base and leaves the live vehicle untouched.
4. Select **Launch delivery**. Press **M** for plans, recent decisions and the measured path. A new rockfall can appear after launch. The craft must land at Hill Outpost and remain there for 1.5 simulated seconds before releasing its kit. A successful delivery automatically begins the return leg. **Recall** attempts to bring the kit back before unloading. A recall, a drop without return or a landing away from base does not count as a successful round trip.
5. During flight, open the recovery readout to watch estimated health and bounded actuator commands. At the default hexacopter setting M2 loses 55% of its effectiveness after 6 s. A command of 100% to that motor then yields at most 45% of nominal output. The allocator limits its opposing partner and transfers demand to other pairs.
6. **Report** downloads local JSON with the flight settings, graph and checkpoint identifiers, plan history, decisions, trajectory, faults, delivery status, camera observation when available, and comparison results. The simulation records a sample every 0.1 s and at termination. Save before resetting. Reset clears active faults and telemetry but retains scenario settings. The camera image during descent is for the operator.
7. **Sensors** shows the forward depth cameras, obstacle detection and the flight position estimate. Set a simulated GPS outage before launch to watch the estimator fall back to velocity integration and then reacquire GPS. **View PX4 flight results** opens previously recorded [PX4 software-in-the-loop trials](PX4_SITL.md) when those are available locally.

## GPS references

**GPS** accepts decimal base and destination coordinates and a pasted, checksum-checked NMEA GPGGA or GNGGA base fix. These paths work offline. Verify the age of a pasted fix separately. **Use device location** is opt-in and may require permission and network access. Browser location may come from other sources besides satellite navigation.

The two points set a spherical reference distance, orientation and scale. The displayed position is computed from the simulated track including lateral deviation. Coordinates stay in the tab. The JSON summary contains distance, bearing, source and available accuracy. Avoid sharing it if those details are sensitive. No coordinate changes the terrain, time, weather, obstacle map, battery estimate or the physical range of an aircraft.

## What is measured

- The same 138-neuron, 705-edge FlyWire-derived graph controls steering and pace. Its inputs include the next map bearing. The planner, damage estimators and thrust allocation are explicit algorithms. The forward cameras change the route through the planner. No new biological training was performed.
- With vision enabled, two 64 × 36 depth cameras sample the simulated scene at 8 Hz. The detector compares the observed depths to the known map, fits a circular obstacle to unexpected surfaces and checks for consistency across captures. The planner receives the inferred obstacle. The downward survey camera remains separate.
- The delivery controller integrates at 120 Hz. Velocity checks look for predicted contact. A stopped craft between the physical footprint and planner margin can depart only on an outward segment until clear. Energy, repeated approaches and lack of progress can trigger recall. A controller can run out of authority, collide or fail to return.
- The multirotor model observes aggregate simulated force and moment response to prior motor commands. It identifies a single changing rotor after 12 consistent samples. Multiple changes can be ambiguous. The model allocates equal opposing base thrust with a yaw differential. The quad shares one common base and the hex can redistribute across three pairs. An emergency descent can still end in water or a hard impact. Zero commanded power leaves a rotor unobservable. A fully disabled rotor can remain isolated until reset.
- The flapping model estimates the two effective lift contributions from summed force and differential moment. It adjusts paired commands within their limits. The fixed-wing point mass uses airspeed-dependent lift, limited bank, trim, a glide approach, touchdown and ground braking. It climbs over low obstacles and can route around tall ones. Its scaled crosswind and short ground roll are illustrative. Its return assumes ground turnaround at the outpost.
- The simulated receiver provides noisy position fixes at 5 Hz. A noisy, biased velocity measurement updates the estimated position between fixes and during outages. This short-range receiver is independent of the optional real-world coordinate reference above. Its error model is illustrative. Dynamics omit calibrated inertia, structural failure, motor lag, real propeller aerodynamics and terrain uncertainty. The force and moment channels are idealized, with known mass and geometry. The drone and wing tests are separate from the MuJoCo walking experiments. The simple fly modes use known actuator losses directly.

## Repeated tests

Each row below is one calm, dry trial per condition with a rockfall, paired depth cameras, a 15% relative load, 20% graph silencing, seed 7 and both graph recovery steps enabled. The actuator fault and a four-second simulated GPS blackout begin at 6 s. Each trial recorded one obstacle detection. All four compensated trials regained GPS. These are chosen demonstration conditions. Their severities differ, so they do not rank the airframes.

| Model | Loss | Rebalancing off | Rebalancing on |
| --- | --- | --- | --- |
| Hex | M2 55% | Water contact | Delivered and returned |
| Quad | M2 30% | Pine contact | Delivered and returned |
| Flapping | Left wing 35% | Hard landing | Delivered and returned |
| Fixed wing | Left wing 25% | Stopped outside pad | Delivered and returned |

The separate motor sweep repeated the 55% loss for each hex motor in turn. Six of six compensated runs returned after delivery, compared with zero of six with compensation disabled. Complete M2 loss on the quad failed in both conditions. The faults in these sweeps were injected into the simulated plant. The recovery routines receive the resulting response signals.

**Fault test** compares five neural conditions. The lesion masks silence a seeded subset throughout recurrence and remove incident edges. Rewiring takes surviving endpoints of lost two-edge paths, skips duplicate and self connections, and caps added input weight at each destination's loss. A separate two-pass ridge fit calibrates the motor decoder against intact outputs on 600 heading samples before flight. The reference controller stays out of live inference. Actuator compensation and graph adaptation are separate switches.

The **Supply fly** reference matrix with 20% silencing, seeds 1–20, no actuator faults, calm dry weather, 15% load and rockfall produced the following results. Only neuron masks varied. The intact baseline repeats the same route.

| Graph | Unloaded | Returned after unloading | Recalled | Failed |
| --- | ---: | ---: | ---: | ---: |
| Intact | 20 | 20 | 0 | 0 |
| Damaged | 2 | 1 | 10 | 9 |
| Rewired | 1 | 1 | 7 | 12 |
| Decoder refit | 20 | 20 | 0 | 0 |
| Both | 20 | 20 | 0 | 0 |

Rewiring added no demonstrated benefit to completion over refitting alone here. The study requires held-out maps, weather, damage distributions and noisy telemetry before drawing broader conclusions.

## Reproduce locally

Run in PowerShell from the repository root with the project Python environment, Node.js and Chrome installed.

~~~powershell
.\.venv\Scripts\python.exe -m neurofly.export
.\.venv\Scripts\python.exe scripts\validate_delivery.py --seeds 20 --output results\delivery-validation.json
.\.venv\Scripts\python.exe scripts\validate_delivery.py --motors --output results\rotor-validation.json
.\.venv\Scripts\python.exe scripts\validate_delivery.py --airframes --output results\airframes.json
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe scripts\verify_city.py "C:\Program Files\Google\Chrome\Application\chrome.exe"
~~~

The [PX4 experiment](PX4_SITL.md) runs in a separate simulator and uses PX4 feedback. The browser uses its own allocator. Neither experiment processes real ESC data. Measured propulsion data and independent validation of each airframe and its failsafes remain outstanding.
