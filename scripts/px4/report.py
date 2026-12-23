"""Build a standalone offline viewer from one or more PX4 SITL report.json files."""
import argparse
from html import escape
import json
import math
from pathlib import Path


DEFAULT = Path(__file__).resolve().parents[2] / "results" / "px4"
MODELS = {"quad": "Quadrotor", "hex": "Hexacopter", "plane": "Fixed wing",
          "flapping": "Flapping proxy"}


def load(inputs):
    paths = {}
    for item in map(Path, inputs):
        files = sorted(item.rglob("report.json")) if item.is_dir() else [item]
        if not files:
            raise ValueError(f"{item} contains no report.json files")
        for file in files:
            path = file.resolve()
            if path in paths:
                continue
            try:
                data = json.loads(path.read_text(encoding="utf-8-sig"), parse_constant=invalid)
                if data["model"] not in MODELS or not 0 <= data["loss"] <= 1:
                    raise ValueError("unknown aircraft or invalid loss")
                if not isinstance(data["passed"], bool):
                    raise ValueError("expected a boolean passed flag")
                paths[path] = data
            except (ValueError, KeyError, TypeError) as exc:
                raise ValueError(f"{path}: {exc}") from exc
    if not paths:
        raise ValueError("No trials supplied")
    return paths


def invalid(value):
    raise ValueError(f"Invalid numeric value {value}")


def line(points, style):
    coords = " ".join(f"{x:.2f},{y:.2f}" for x, y in points)
    return f'<polyline class="{style}" points="{coords}"/>' if coords else ""


def track(report, events, trace, scale):
    # Legacy reports predate geometry metadata. These SIH constants match
    # mission.py. Keep this reader independent of PX4 and its runtime modules.
    zone = report.get("zone", {"x": 18, "y": 0, "r": 4})
    n, e, r = (scale * zone[k] for k in ("x", "y", "r"))
    scan = next((ev for ev in events if ev["event"] == "scan"), {})
    plans = [[(p["x"] * scale, p["y"] * scale) for p in scan.get("plan", [])]]
    # Only spatial navigation commands have destinations. In particular,
    # DO_LAND_START has zeros in the location fields and is not a waypoint.
    uploads = [[(x, y) for cmd, x, y, _ in ev["items"] if cmd in (16, 21, 22)]
               for ev in events if ev["event"] == "uploaded"]
    positions = [(p["n"], p["e"]) for p in trace]
    bounds = positions + [(n-r, e-r), (n+r, e+r)] + sum(plans + uploads, [])
    xs, ys = zip(*bounds)
    ratio = min(632 / (max(xs)-min(xs)), 204 / (max(ys)-min(ys)))
    mid_n, mid_e = (max(xs)+min(xs))/2, (max(ys)+min(ys))/2

    def project(x, y):
        return 360 + (x-mid_n)*ratio, 141 + (y-mid_e)*ratio

    # Rotate the axes together, keeping one scale for both directions.
    cx, cy = project(n, e)
    bar = 10 ** math.floor(math.log10(105 / ratio))
    bar *= max(k for k in (1, 2, 5) if k*bar*ratio <= 105.001)
    svg = [f'<svg class="track" viewBox="0 0 720 290" role="img" aria-label="Local ground track in metres">'
           f'<circle class="zone" cx="{cx:.2f}" cy="{cy:.2f}" r="{r*ratio:.2f}">'
           f'<title>Keep-out radius {r:g} m</title></circle>'
           f'<path d="M20 261v6h{bar*ratio:.2f}v-6" stroke="currentColor" fill="none"/>'
           f'<text x="20" y="255">{bar:g} m</text><text x="626" y="270">N →  E ↓</text>']
    for path in plans:
        svg.append(line([project(*xy) for xy in path], "plan"))
    for path in uploads:
        svg.append(line([project(*xy) for xy in path], "uploaded"))
    points = [project(*xy) for xy in positions]
    unload = next((ev["t"] for ev in events if ev["event"] == "virtual_unload"), None)
    split = next((i for i, p in enumerate(trace) if unload is not None and p["t"] >= unload), len(trace))
    svg.extend([line(points[:split], "outbound"), line(points[split:], "inbound")])
    for (x, y), p in zip(points, trace):
        fix = p.get("fix")
        label = f"GPS fix {fix:d}" if fix is not None else "No fix data"
        svg.append(f'<circle class="{"gps" if (fix or 0) >= 3 else "weak"}" cx="{x:.2f}" cy="{y:.2f}" r="1.6">'
                   f'<title>{p["t"]:.2f} s · {label} · {p["h"]:.2f} m altitude</title></circle>')
    if len(plans[0]) >= 2:
        for name, pos in (("Base", plans[0][0]), ("Drop", plans[0][-1])):
            x, y = project(*pos)
            svg.append(f'<circle class="pad" cx="{x:.2f}" cy="{y:.2f}" r="6"/>'
                       f'<text text-anchor="middle" x="{x:.2f}" y="{y-15:.2f}">{name}</text>')
    svg.append('</svg>')
    return "".join(svg)


def altitude(trace, events):
    if len(trace) < 2 or trace[-1]["t"] <= trace[0]["t"]:
        return '<p>Insufficient samples for an altitude profile.</p>'
    t0, t1 = trace[0]["t"], trace[-1]["t"]
    low, high = min(0, min(p["h"] for p in trace)), max(1, max(p["h"] for p in trace))

    def x(t):
        return 60 + 636*(t-t0)/(t1-t0)

    points = [(x(p["t"]), 68-51*(p["h"]-low)/(high-low)) for p in trace]
    svg = [f'<svg viewBox="0 0 720 100" role="img" aria-label="Relative altitude versus PX4 boot time">'
           f'<text x="8" y="22">{high:.1f}</text><text x="8" y="73">{low:.1f}</text>'
           f'<text x="60" y="92">{t0:.1f} s</text><text x="696" text-anchor="end" y="92">{t1:.1f} s</text>',
           line(points, "alt")]
    for ev in events:
        tag = {"injected": "Loss", "virtual_unload": "Unload"}.get(ev["event"])
        if tag and t0 <= ev["t"] <= t1:
            u = x(ev["t"])
            svg.append(f'<path class="event" d="M{u:.2f} 17v52"/>'
                       f'<text x="{u:.2f}" text-anchor="middle" y="14">{tag}</text>')
    return "".join(svg) + "</svg>"


def describe(ev, scale):
    kind = ev["event"]
    if kind == "scan":
        scan, hit = ev.get("summary", {}), ev.get("detection")
        text = f'Depth scan · {scan.get("frames", "—")} frames'
        if ev.get("in_flight"):
            text += f' at {ev["height_m"]:.1f} m altitude'
        return text + (f' · {hit["range"]*scale:.1f} m to obstacle' if hit else " · No detection")
    if kind == "inflight_update":
        return "Detour uploaded during flight"
    if kind == "runway_update":
        return (f'Return aim adjusted from {ev["prior_m"]:.1f} to {ev["return_aim_m"]:.1f} m'
                f' · Outbound stop error {ev["error_m"]:+.2f} m')
    if kind == "touchdown":
        fix = f' · GPS fix {ev["fix"]}' if "fix" in ev else ""
        return ("Base" if ev["inbound"] else "Drop") + (
            f' touchdown · {ev["distance_m"]:.3f} m horizontal error · {ev["altitude"]:+.3f} m height{fix}')
    if kind == "airborne":
        return "Airborne · " + ("Return" if ev["inbound"] else "Outbound")
    if kind == "uploaded":
        return f'Mission uploaded · {len(ev["items"])} commands'
    if kind == "injected":
        return f'Loss injected · {ev["loss"]:.2%}'
    if kind == "waypoint":
        return f'Waypoint {ev["seq"]}'
    if kind == "ack":
        return f'Command {ev["command"]} · Result {ev["result"]}'
    detail = ev.get("reason") or ev.get("message") or ev.get("mode")
    return kind.replace("_", " ").capitalize() + (f" · {detail}" if detail else "")


def trial(report, key, title, source):
    events, trace = report.get("events", []), report.get("trace", [])
    scale = report.get("scale", 45 if report["model"] == "plane" else 2)
    passed = report["passed"]
    gap = report.get("minimum_gap_m")
    error = report.get("error") or next((e.get("reason") for e in events if e["event"] == "failed"), "")
    if error == "Outside destination tolerance" and trace and trace[-1].get("fix", 3) < 3:
        error += f' · Last recorded GPS fix type {trace[-1]["fix"]} (3 or higher required)'
    note = f'<p class="error">{escape(error)}</p>' if error else ""
    metrics = [("Minimum gap", f"{gap:.2f} m" if gap is not None else "—"),
               ("GPS fixes ≥ 3", f'{report["gps_fixes"]:,}' if "gps_fixes" in report else "—"),
               ("Position samples", f"{len(trace):,}")]
    if "landed_missions" in report:
        metrics.append(("Landings logged", f'{report["landed_missions"]:d}'))
    if "tolerance_m" in report:
        metrics.append(("Landing radius", f'{report["tolerance_m"]:g} m'))
    for label, field in (("Plant verified", "fault_verified"), ("Delivered", "delivered"), ("Returned", "returned")):
        metrics.append((label, {True: "Yes", False: "No", None: "—"}[report.get(field)]))
    stats = "".join(f"<div>{label}<b>{value}</b></div>" for label, value in metrics)
    rows = []
    for model, loss, command, effective in report.get("plant", []):
        loss, cmd, eff = map(float, (loss, command, effective))
        rows.append(f'<tr><td>{escape(model)}</td><td>{loss:.1%}</td><td>{cmd:.4f}</td>'
                    f'<td>{eff:.4f}</td><td>{cmd-eff:+.4f}</td><td>{eff-cmd*(1-loss):+.5f}</td></tr>')
    plant = (f'<table><thead><tr><th>Model</th><th>Loss</th><th>Cmd</th><th>Eff</th>'
             f'<th>Δ</th><th>Residual</th></tr></thead><tbody>{"".join(rows)}</tbody></table>' if rows
             else "<p>No plant measurements recorded.</p>")
    timeline = "".join(f'<li><time>{ev["t"]:.2f} s</time>{escape(describe(ev, scale))}</li>'
                       for ev in events if ev["event"] not in ("waypoint", "ack", "mode"))
    warnings = report.get("warnings", [])
    log = (f'<details><summary>PX4 warnings and errors ({len(warnings)})</summary>'
           '<pre>' + escape("\n".join(warnings)) + '</pre></details>') if warnings else ""
    legend = "".join(f'<span class="{style}">{label}</span>' for style, label in (
        ("plan", "Depth plan"), ("uploaded", "Uploaded"), ("outbound", "Outbound"),
        ("inbound", "Return"), ("zone", "Keep-out"), ("gps", "Fix ≥ 3"), ("weak", "Low or missing fix")))
    info = " · ".join(escape(str(report[k])) for k in ("simulator", "network", "px4") if k in report)
    return f"""<article id="{key}"><header><div><small>{escape(source)}</small><h2>{title}</h2></div>
    <strong class="{'ok' if passed else 'bad'}">{'Passed' if passed else 'Failed'}</strong></header>
    {note}<div class="metrics">{stats}</div><div class="layout"><div>
    <h3>Ground track <small>Local metres</small></h3>{track(report, events, trace, scale)}
    <div class="legend">{legend}</div><h3>Relative altitude <small>Metres / boot time</small></h3>
    {altitude(trace, events)}</div><div><h3>Actuator response</h3><div class="scroll">{plant}</div>
    <h3>Key events <small>PX4 boot time</small></h3><ol>{timeline or '<li>No events recorded.</li>'}</ol>
    </div></div>{log}<footer>{info}<a href="#top">Trials ↑</a></footer></article>"""


STYLE = """
*{box-sizing:border-box}body{margin:0;color:#e4edf5;background:#09121a;font:14px/1.5 "Segoe UI",Arial,sans-serif;
font-variant-numeric:tabular-nums}main{max-width:1230px;margin:auto;padding:42px 4%}small,footer,p{color:#9eb2c3}
header,footer,h3{display:flex;align-items:center;justify-content:space-between;gap:12px}
h1,h2,h3,p{margin:0}h1{font-size:clamp(31px,4vw,52px);letter-spacing:-.05em;line-height:1.15;margin:8px 0}
h2{font-size:24px;letter-spacing:-.03em}h3{font-size:15px;font-weight:600;margin:20px 0 10px}
small{font-size:12px;font-weight:500}.brand{letter-spacing:.2em;font-weight:700;color:#63e9c0}
nav,.legend{display:flex;flex-wrap:wrap;gap:9px;margin:18px 0}a{color:inherit;text-decoration:none}
nav a,strong{padding:6px 12px;border:1px solid;border-radius:20px;font-size:13px}.ok{color:#63e9c0}
.bad,.error{color:#ffac91}.error{margin:10px 0}a:hover{text-decoration:underline}
article{background:#101f2b;border:1px solid #263845;border-radius:20px;padding:2.5%;margin:24px 0;
scroll-margin-top:12px;overflow-wrap:anywhere}article:target{border-color:#78a4b9}
.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:1px;background:#293c49;
border:1px solid #293c49;border-radius:12px;overflow:hidden;margin-top:18px}
.metrics div{background:#142735;font-size:12px;color:#adbfca;padding:10px 14px}
b{display:block;font-size:18px;color:#fcfcfc;font-weight:600}
.layout{display:grid;grid-template-columns:minmax(0,1.62fr) minmax(370px,1fr);gap:3%}
svg{display:block;width:100%;border-radius:10px;background-color:#0a1720;color:#91adbf}
.track{background-image:linear-gradient(#789abc12 1px,transparent 1px),linear-gradient(90deg,#789abc12 1px,transparent 1px);background-size:28px 28px}
text{fill:currentColor;font:15px "Segoe UI",sans-serif}polyline{fill:none;stroke:currentColor;stroke-width:3;stroke-linejoin:round}
.zone{color:#f38366;fill:#ed684625;stroke:currentColor;stroke-width:2;stroke-dasharray:5 4}
.plan{color:#b495fe;stroke-width:8;stroke-opacity:.55}.uploaded{color:#f5da9d;stroke-dasharray:8 6;stroke-width:6}
.outbound,.alt{color:#56e3c1}.inbound{color:#60afff}.gps{color:#ecfaff;fill-opacity:.45}.weak,.event{color:#ffac52}
circle{fill:currentColor}circle:hover:not(.zone){stroke:white;stroke-width:4}.pad{color:#07141d;stroke:#fff;stroke-width:2}
.event{stroke:currentColor;stroke-dasharray:4 3}.legend{font-size:12px;margin:10px 0;gap:6px 14px}
.legend span:before{content:"";display:inline-block;background:currentColor;width:8px;height:8px;border-radius:50%;margin-right:5px}
.scroll,ol{overflow:auto;scrollbar-width:thin}ol{max-height:292px;margin:0;padding:0}
li{list-style:none;padding:6px 0;display:grid;grid-template-columns:74px 1fr;font-size:13px;gap:4px}
time{color:#7cd8cb}table{border-collapse:collapse;width:100%;font-size:12px;text-align:right}
th,td,li{border-bottom:1px solid #273846}th,td{padding:6px 3px}th{color:#adbfca}th:first-child,td:first-child{text-align:left}
footer{margin-top:20px;font-size:12px}footer a{white-space:nowrap;color:#63e9c0}
summary{color:#ffca89;cursor:pointer;margin-top:14px}pre{white-space:pre-wrap;font-size:12px}
@media(max-width:900px){.layout{display:block}.metrics{grid-template-columns:repeat(2,1fr)}article{padding:16px}h2{font-size:20px}}
@media print{ol{max-height:none}article{break-inside:avoid}body{print-color-adjust:exact}}
"""


def generate(inputs, output=DEFAULT / "index.html"):
    reports = load(inputs)
    if output.resolve() in reports:
        raise ValueError("Output would overwrite an input")
    links, cards, attempts = [], [], {}
    passed = sum(r["passed"] for r in reports.values())
    for path, r in reports.items():
        key = f'{r["model"]}-{r["loss"]:g}'
        attempts[key] = attempts.get(key, 0) + 1
        number = attempts[key]
        title = f'{MODELS[r["model"]]} · {r["loss"]*100:g}% requested loss'
        if number > 1:
            key += f"-{number}"
            title += f" · Attempt {number}"
        outcome = "Passed" if r["passed"] else "Failed"
        links.append(f'<a href="#{key}" class="{"ok" if r["passed"] else "bad"}">{title} · {outcome}</a>')
        cards.append(trial(r, key, title, "/".join(path.parts[-3:])))
    html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>NEUROFLY · PX4 delivery trials</title><style>{STYLE}</style></head><body><main id="top">
    <div class="brand">NEUROFLY / PX4 SITL</div><h1>Delivery trials</h1>
    <p>{len(reports)} attempts · {passed} passed · {len(reports)-passed} failed · Offline simulation</p>
    <nav>{"".join(links)}</nav><p>Each attempt keeps its recorded verdict. Delivery means a simulated unload.
    Dots show position samples with the current GPS fix type. Gap is horizontal clearance to the keep-out circle.</p>
    <p>Δ is command minus effective output. Residual is effective output minus command × (1 − logged loss).
    Measurements are snapshots from the simulated actuators.</p>{"".join(cards)}</main></body></html>"""
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(html, encoding="utf-8")
    return len(reports)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path, nargs="*", help="Trial directories or report.json paths")
    parser.add_argument("-o", "--output", type=Path, default=DEFAULT / "index.html")
    args = parser.parse_args()
    count = generate(args.inputs or [DEFAULT], args.output)
    print(f"{count} trials in {args.output}")
