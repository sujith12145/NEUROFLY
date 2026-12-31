# NEUROFLY rescue challenge

## Night Relay

![A simulated alert transfer to moving rescue car 07 in the rain](night-relay.png)

Open **Start-Dispatch.cmd** on the configured Windows machine. On a presentation laptop, extract **NEUROFLY-Expo-Kit.zip** and open **NEUROFLY-Dispatch.html** in a WebGL browser. Either portable HTML file works on its own without a server. Both include City, Dispatch, Rescue and Expo. Navigation and Research in the screenshots belong to the full workspace.

1. Ask the audience, “Can the fly get a distress location to a moving medic car and still make it home with a damaged wing?” Choose **Setup → Set up judge demo → Apply setup → Launch relay**. This selects West station, rain and gusts, and 50% loss at 2.20 s. The **Director** camera follows the intercept, transfer, return and landing. Press **H** to simplify the view and **Esc** to bring the controls back.
2. Point out the left-wing reading. The controller receives the fault magnitude and adjusts steering to offset the imbalance. The wing stays impaired. For a live audience challenge, start a separate run with **Trigger** set to **On demand**, then invite someone to press **Damage wing** after launch.
3. Watch the gap and speed difference. The link needs 360 consecutive simulation steps at 120 Hz with a horizontal gap of at most 1.8 mm, relative horizontal speed no higher than 1.1 mm/s and height 0.75–2 mm above the roof. A gap outside these limits resets the transfer.
4. The fly must also return within 35 simulated seconds and touch down within 0.95 mm of the pad center at horizontal speed no higher than 1.2 mm/s. A delivered alert alone does not count as a completed round trip.
5. Select **Review flight** after success or failure. The simulator runs a second flight with steering correction disabled, keeping the same graph, start, weather and fault tick. Compare the speed or altitude traces. Click the chart or a recorded event, then choose **Replay from here** to watch the original flight. **Replay handoff** shows the transfer when one occurred. Try the **Unit 07** or **Aerial** camera at ½×.
6. Choose **Paired JSON** to save both records. The main download button saves the original flight. Switching workspaces pauses Dispatch and retains the recording. Closing Setup without applying changes also preserves it. Save before resetting, applying a new setup, starting another flight or reloading the page.
7. Change the loss to 90% with the same timing and show why both attempts stop. Switch to **Expo** for the separate delivery experiment.

![Review of two simulated flights with 50% wing loss. Both returned. The speed traces diverge during the approach to base.](relay-review.png)

### How to interpret the comparison

Each row is one pair from West station in rain and gusts. Damage begins at 2.20 s. Times are simulated seconds since takeoff.

| Left-wing loss | Alert with correction | Alert without correction | Return with correction | Return without correction |
| --- | ---: | ---: | ---: | ---: |
| None | 7.84 | 7.84 | 16.14 | 16.14 |
| 30% | 8.26 | 8.24 | 17.53 | 17.76 |
| 50% | 8.79 | 8.98 | 19.04 | 20.18 |
| 90% | No alert | No alert | Insufficient lift | Insufficient lift |

The 50% pair finished 1.14 s earlier with correction. At 30% the corrected flight sent its alert slightly later and still got home sooner. Define which outcome matters before comparing. The healthy pair checks that the correction leaves intact flight unchanged. These examples do not establish a general advantage.

The controller uses ideal simulated vehicle positions, estimates velocity from successive observations and runs the existing graph checkpoint with simplified flight dynamics. The correction uses known damage. It does not diagnose a broken wing or repair tissue. The alert is a local simulation event. No camera recognition, radio link, emergency service or physical aircraft is involved.

## Paired flight comparison

Can a simulated aircraft deliver a medical kit and return after a rotor loses thrust? Use two matched flights to show which intervention changes the outcome. Each aircraft carries a payload equal to 15% of its unloaded mass.

![At eight simulated seconds the baseline is descending and the recovery aircraft is still outbound. The instrument strip shows the selected controller, depth images, motor commands and event history.](expo-challenge.png)

## Before presenting

Double-click **Start-Expo.cmd** in the configured project on Windows. It builds and opens `results/NEUROFLY-Expo.html`. Copy that single HTML file to the presentation laptop. Open it locally in a WebGL-capable browser. It needs no internet connection, login, server or Python installation once built. The regular arena also has an **Expo** tab.

Use full screen and select **2×** for a short demonstration. Physics still advances at 120 Hz. **Configure** pauses the experiment while the dialog is open. After a reset, preset change or new configuration, **Restore run** in the recorder brings back the last pair until you launch another. Download any evidence you want to keep before launching again or reloading.

## A 90-second presentation

1. **Set the question.** “We are testing whether a damaged aircraft can complete an out-and-back delivery. The aircraft share a controller checkpoint, course, sensor model, neuron mask and fault schedule. We change one intervention.”
2. **Run Rotor failure.** Select **Launch pair**. A uses fixed motor allocation. B estimates rotor health and redistributes thrust. The simulated GPS interruption coincides with a 55% loss on motor 2 at six seconds. A rockfall also challenges the route planner.
3. **Rewind to the decision.** Select the motor estimate at 6.10 s in **Flight recorder**. The timeline arrows step between event times. Decisions made simultaneously are highlighted together. Select the **A** or **B** label on the flight views to change the instruments. The bars show commanded power. Estimated health appears separately. A high command on a weakened rotor does not imply high delivered thrust. Select **Go live** or **End** to return to the latest recorded instant.
4. **Invite a judge.** Choose **Judge takeover**, launch again and let someone press **Trigger fault** while both aircraft are active. The button is single use. Timing can change the outcome. A run without a trigger applies no motor fault or GPS outage.
5. **Show the evidence.** Save **Judge report** and **JSON**. Open the HTML report offline and use the browser print dialog to save a PDF. The HTML and JSON cover the entire recorded run up to export, including when the display is rewound. Partial trials are labeled.

## Demonstrate the neuroscience separately

Choose **Neural repair**. Both aircraft have adaptive motor allocation and the same seeded mask. A runs the damaged graph. B adds surviving two-hop bypasses and refits its motor decoder against intact heading probes before takeoff. The preset disables motor loss and GPS blackout. Comparing A and B evaluates the combined intervention. To isolate the effect of bypasses from decoder refitting, use the separate graph comparisons under **Rescue**.

Expand **Neural activity** and choose a neuron by pointer or arrow keys. Crosses mark silenced indices. Gold links are bypasses. The two values are the direct and mirrored recurrent states for the same model index. They come from a simulated 138-neuron fly subgraph. The graph controls turn and pace. Separate algorithms handle the route, local depth detection, position estimation, rotor control and landing.

## Reproduce the reference runs

These are individual executions in the fictional valley, with the default seed 7 and no wind. Times are simulated seconds from launch. A mission succeeds only after unloading the kit and returning to base.

| Trial | Baseline A | Recovery B |
| --- | --- | --- |
| Rotor failure | Water contact at 9.44 s | Delivered and returned at 33.20 s |
| Neural repair | Recalled for lack of progress at 9.92 s | Delivered and returned at 32.98 s |
| No-fault control | Delivered and returned at 31.88 s | Delivered and returned at 31.88 s |
| Complete M1 loss at launch | Hard impact at 0.575 s | Local landing at 0.77 s, no delivery |

For the last row start from **Rotor failure**. In **Configure**, set neuron loss to 0%, motor to 1, motor loss to 100%, GPS outage to 0 s and onset to 0 s. Keep the rockfall enabled. This is a useful limitation to demonstrate. A local landing still counts as a failed delivery.

The simulation uses stereo depth at 64 × 36 per eye and 8 Hz, synthetic GPS at 5 Hz, a graph update rate of 50 Hz, and a flight step of 1/120 s. Replay stores poses and states at 30 Hz plus events and stops. Downloads contain settings, outcome measures, event logs, graph and checkpoint hashes, and 10 Hz numeric traces with terminal samples. The JSON omits camera buffers and per-frame recurrent arrays. A finished aircraft holds its own last state. Single pairs cannot establish reliability, biological recovery or aircraft safety. This workspace uses a simplified hexacopter model without PX4 or physical hardware.

## Developer verification

From the repository root in the configured Windows environment, run the following. Node.js runs the paired experiment tests. The browser probe uses a temporary profile.

```powershell
.venv\Scripts\python.exe -m pytest -q tests/test_expo.py
.venv\Scripts\python.exe -c "from neurofly.export import export_expo; export_expo()"
.venv\Scripts\python.exe scripts/verify_expo.py "C:\Program Files\Google\Chrome\Application\chrome.exe" --portable
.venv\Scripts\python.exe -m pytest -q tests/test_dispatch.py tests/test_city_pilot.py
.venv\Scripts\python.exe -c "from neurofly.export import export_expo; export_expo(dispatch=True)"
.venv\Scripts\python.exe scripts/verify_expo.py "C:\Program Files\Google\Chrome\Application\chrome.exe" --dispatch
```

To verify the regular arena, run `python -m neurofly.export` and omit `--portable` from the browser probe. Run `python -m scripts.build_expo_kit` with Node.js available to rebuild both portable apps, execute all eight reference pairs, and verify the archive in `results/NEUROFLY-Expo-Kit.zip`. The guide images are screenshots from Chrome.
