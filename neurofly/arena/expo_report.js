// Standalone evidence sheets. Only the recorded pair is consulted, so a saved
// report cannot silently pick up new controls, trajectories or checkpoints.
function expoReportHTML(summary){
  const {settings:s,provenance:p,course,arms,faultTime}=summary;
  const [base,recovery]=arms,neural=s.mode==="neural",finite=Number.isFinite;
  const esc=value=>String(value??"—").replace(/[&<>"']/g,c=>({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[c]);
  const fmt=(x,places=0,unit="")=>finite(x)?x.toFixed(places)+unit:"—";
  const sec=t=>fmt(t,2," s");
  const percent=x=>fmt(x,0,"%");
  const complete=a=>a.delivered&&a.returned;
  const outcome=a=>complete(a)?"Delivered & returned":a.recallReason&&a.result==="recalled"
    ?"Recalled · "+a.recallReason:a.reason||a.result;
  const title=neural?"Neural recovery":"Motor compensation";
  const conclusion=!summary.done?"Partial trial. The final outcome is still open.":
    complete(base)===complete(recovery)
      ?(complete(base)?"Both aircraft delivered the kit and returned.":"Neither aircraft completed the round trip.")
      :"Only the "+(complete(base)?"baseline":"recovery")+" aircraft delivered the kit and returned.";
  const hardware=finite(faultTime)?"Trigger at "+sec(faultTime):"No in-flight trigger recorded";
  const calibration=recovery.neural.calibration;
  const notes=neural?(calibration
    ?"Both aircraft compensate for thrust loss. Recovery adds available bypasses and refits the decoder before launch."
    :"Both aircraft compensate for thrust loss. With no silenced neurons, the recovery controller skips the decoder refit.")
    :"Both aircraft estimate motor health. Only the recovery aircraft uses those estimates to redistribute thrust.";
  const pair=(label,fn)=>`<tr><th scope="row">${label}</th>`+arms.map(a=>`<td>${esc(fn(a))}</td>`).join("")+"</tr>";
  const rows=(label,content)=>`<table><thead><tr><th scope="col">${label}</th><th class="b" scope="col">Baseline</th><th class="r" scope="col">Recovery</th></tr></thead><tbody>${content}</tbody></table>`;
  const validPose=q=>finite(q?.x)&&finite(q?.y);
  const traces=arms.map(a=>a.trace.filter(q=>validPose(q)&&finite(q.z)&&finite(q.time_s)));
  const samples=traces.flat();
  // Equal x/y scale on the route map. Altitude uses a shared time and z
  // range. Each path ends with its own last sample, including early stops.
  function chart(map){
    if(!samples.length)return '<p>No trajectory samples recorded.</p>';
    const x=q=>map?q.x:q.time_s,y=q=>map?q.y:q.z;
    const left=39,top=15,w=619,h=map?198:124;
    let xmin=0,xmax=1,ymin=0,ymax=1;
    const anchors=[course.start,course.target].filter(validPose);
    for(const q of map?samples.concat(anchors):samples){
      xmin=Math.min(xmin,x(q));xmax=Math.max(xmax,x(q));
      ymin=Math.min(ymin,y(q));ymax=Math.max(ymax,y(q));
    }
    if(map){
      const scale=Math.max((xmax-xmin+10)/w,(ymax-ymin+8)/h);
      xmin=(xmin+xmax-w*scale)/2;ymin=(ymin+ymax-h*scale)/2;
      xmax=xmin+w*scale;ymax=ymin+h*scale;
    }else{
      ymax=2*Math.ceil((ymax+.4)/2);ymin=Math.floor(ymin);xmax=Math.ceil(xmax);
    }
    const X=v=>+(left+w*(v-xmin)/(xmax-xmin)).toFixed(2);
    const Y=v=>+(top+h*(ymax-v)/(ymax-ymin)).toFixed(2);
    const label=map?"Plan view of both flight paths in local x and y coordinates":"Recorded altitude by elapsed simulation time";
    let svg=`<svg role="img" aria-label="${label}" viewBox="0 0 680 ${h+41}"><title>${label}</title>
      <rect x="${left}" y="${top}" width="${w}" height="${h}" rx="4" fill="#f7fafc"/>`;
    function grid(lo,hi,n,vertical){
      const raw=(hi-lo)/n,unit=10**Math.floor(Math.log10(raw));
      const step=[1,2,5,10].find(v=>v*unit>=raw)*unit;
      for(let i=Math.ceil(lo/step);i<=Math.floor(hi/step);i++){
        const v=i*step,tick=+v.toFixed(2);
        svg+=vertical?`<path d="M${X(v)} ${top}v${h}" class="grid"/><text x="${X(v)}" y="${top+h+17}" text-anchor="middle">${tick}</text>`
          :`<path d="M${left} ${Y(v)}h${w}" class="grid"/><text x="${left-9}" y="${Y(v)+4}" text-anchor="end">${tick}</text>`;
      }
    }
    grid(xmin,xmax,9,true);grid(ymin,ymax,6,false);
    if(!map&&finite(faultTime)&&faultTime<=xmax){
      const at=X(faultTime),until=X(Math.min(xmax,faultTime+(s.blackout||0)));
      svg+=`<rect x="${at}" y="${top}" width="${until-at}" height="${h}" fill="#fa8065" opacity=".18"/>
        <path d="M${at} ${top}v${h}" stroke="#cf5034" stroke-width="2" stroke-dasharray="3 3"/>`;
    }
    // Baseline dashes sit on top to preserve both colors where routes overlap.
    for(const k of [1,0]){
      const trace=traces[k];
      if(!trace.length)continue;
      const color=k?"#008578":"#4b49bc",last=trace[trace.length-1];
      const points=trace.map(q=>X(x(q))+","+Y(y(q))).join(" ");
      svg+=`<polyline points="${points}" fill="none" stroke="${color}" stroke-linejoin="round" stroke-width="${k?3.8:2.7}" ${k?"":'stroke-dasharray="7 5"'}/>
        <circle cx="${X(x(last))}" cy="${Y(y(last))}" r="4" fill="${color}" stroke="white" stroke-width="1.5"/>`;
    }
    if(map)for(const q of anchors){
      const px=X(q.x),py=Y(q.y),name=q===course.start?"Base":"Outpost";
      svg+=`<circle cx="${px}" cy="${py}" r="7" fill="none" stroke="#19283d" stroke-width="1.5"/>
        <text x="${px}" y="${py<top+27?py+22:py-13}" text-anchor="middle" class="poi">${name}</text>`;
    }
    return svg+"</svg>";
  }
  const first=(a,test)=>a.events.find(test)?.time_s;
  const milestones=[
    ["Launch",a=>first(a,e=>e.phase==="ascent")],
    ["Rockfall appeared",a=>first(a,e=>e.type==="rockfall")],
    ["First obstacle detection",a=>a.vision?.firstDetection],
    ["First braking command",a=>first(a,e=>e.phase==="braking")],
    ["First revised route",a=>first(a,e=>e.type==="plan"&&!e.inbound&&e.time_s>0)],
    ["Fault trigger",a=>first(a,e=>e.type==="fault")],
    ["Motor change identified",a=>a.detectedAt_s],
    ["GPS fix reacquired",a=>first(a,e=>e.type==="gps_restored")],
    ["Payload released",a=>a.droppedAt?.time_s],
    ["Flight ended",a=>first(a,e=>["failed","recalled","returned"].includes(e.phase))]
  ].map(([label,fn])=>({label,fn,t:Math.min(...arms.map(fn).filter(finite))}))
    .filter(row=>finite(row.t)).sort((a,b)=>a.t-b.t);
  const settings=[
    ["Neuron loss",percent(s.loss)+" · seed "+fmt(s.seed)],
    ["Motor loss","M"+fmt(s.motor)+" · "+percent(s.motorLoss)],
    ["GPS blackout",fmt(s.blackout,1," s")],
    ["Trigger",!s.blackout&&!s.motorLoss?"Disabled":s.manual?"Manual":fmt(s.faultAt,1," s")+" scheduled"],
    ["Rockfall",s.rockfall?"Enabled":"Disabled"],["Crosswind",fmt(s.wind,1," u/s")],
    ["Payload",percent(p.mass*100)+" of body mass"],["GPS seed",fmt(p.gpsSeed)]
  ];
  const header=page=>`<header><div class="word"><svg viewBox="0 0 42 30" aria-hidden="true"><path fill="#5149b5" d="M20 15Q0 -10 1 8Q1 18 20 15M22 15Q42 -10 41 8Q41 18 22 15"/><path fill="#008578" d="M20 16Q4 16 6 25Q10 31 20 16M22 16Q38 16 36 25Q32 31 22 16"/><path d="M21 6V23" stroke="#19283d" stroke-width="5" stroke-linecap="round"/></svg>NEUROFLY</div>
    <span>Simulation&nbsp; / &nbsp;Paired trial&nbsp; / &nbsp;0${page}</span></header>`;
  const footer=page=>`<footer><span>${esc(summary.schema)} &nbsp;·&nbsp; ${title} &nbsp;·&nbsp; Seed ${fmt(s.seed)}</span><b>0${page} &nbsp;/&nbsp; 02</b></footer>`;
  // Escape document boundaries inside the host page's inline script. The
  // offline browser probes inject their own scripts at these boundaries.
  return `\x3c!doctype html>\x3chtml lang="en">\x3chead><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>NEUROFLY · ${title} · Trial report</title>
<style>
*{box-sizing:border-box}
body{background:#e9eff4;color:#17283d;font:13px/1.42 "Segoe UI",Arial,sans-serif;margin:0;font-variant-numeric:tabular-nums}
main{width:min(210mm,100%);margin:20px auto}
article{background:white;padding:11mm 13mm;min-height:297mm;margin-bottom:20px;display:flex;flex-direction:column;box-shadow:0 4px 22px #14274314}
header,footer,.fig{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
header,.tag,dt{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:1.25px;color:#50627b}
header{border-bottom:1px solid #c7d7df;padding-bottom:12px;margin-bottom:17px}
.word{display:flex;align-items:center;gap:10px;font-size:16px;letter-spacing:2.2px;color:#16253b}
.word svg{width:35px}
h1{font-size:34px;font-weight:650;letter-spacing:-1.1px;line-height:1.1;margin:4px 0 8px}
h2{font-size:16px;line-height:1.2;letter-spacing:-.2px;margin:0}
p{margin:5px 0 0;color:#425470}
.lead{font-size:16px;color:#15283e;font-weight:600}
.b{color:#4946b6}.r,.tag{color:#007669}
table{margin:14px 0 0;border-collapse:collapse;width:100%;table-layout:fixed;font-size:12.5px;text-align:left}
td,th{padding:5px 10px;border-bottom:1px solid #dce4ed;overflow-wrap:anywhere}
thead{background:#f1f5f9}thead th:first-child{width:35%}
tbody th{color:#415470;font-weight:500}
.outcomes tbody tr:first-child td{font-weight:700}
.fig{margin:17px 0 0}
.key,figcaption,.small,footer{font-size:11.5px;color:#52647a}
.key{display:flex;gap:14px;align-items:center}
.key span:before{content:"";display:inline-block;vertical-align:middle;width:23px;margin-right:6px;border-top:3px solid}
.key .b:before{border-top-style:dashed}
.key .fault:before{height:10px;border:none;border-left:2px dashed #cf5034;background:#ffe7df}
figure{margin:0}
svg{display:block;width:100%;overflow:visible}
text{fill:#50627b;font-size:11.5px}
.grid{stroke:#dbe6ef;stroke-width:1}
.poi{fill:#18283f;font-size:12.5px;font-weight:700;paint-order:stroke;stroke:white;stroke-width:4}
footer{border-top:1px solid #c7d7df;padding-top:9px}
.spacer{flex:1 0 16px}
dl{display:grid;grid-template-columns:repeat(4,1fr);gap:12px 8px;margin:15px 0 17px;padding:13px 11px;border-left:3px solid #008578;background:#f2f8f8}
dd{margin:2px 0 0;font-weight:600}
.timing table{margin-top:8px}
.timing td,.timing th{padding:4px 10px}
.methods{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:17px 0;font-size:12.5px}
.source{font-size:12.5px;overflow-wrap:anywhere}
code{display:block;white-space:normal;font:11.5px/1.5 Consolas,monospace}
aside{margin-top:14px;background:#fff4ef;border-left:3px solid #dc6449;padding:10px 12px;font-size:12.5px}
@media screen and (max-width:680px){
main{margin:0}article{padding:20px 14px;min-height:auto}dl{grid-template-columns:1fr 1fr}
.methods{grid-template-columns:1fr}td,th,.timing td,.timing th{padding:5px 4px}table{font-size:12px}h1{font-size:28px}
}
@page{size:A4 portrait;margin:11mm 13mm}
@media print{
*{print-color-adjust:exact;-webkit-print-color-adjust:exact}
main{width:auto;margin:0}body{background:white}
article{margin:0;padding:0;min-height:273mm;box-shadow:none}
article+article{break-before:page}
table,figure,.methods,.source,aside{break-inside:avoid}
}
</style>\x3c/head>\x3cbody><main>
<article>${header(1)}
<div class="tag">${summary.done?"Completed trial":"Partial recording"} &nbsp; / &nbsp; ${hardware}</div>
<h1>${title}</h1>
<p class="lead">${conclusion}</p>
<p>${notes}</p>
<div class="outcomes">${rows("Mission outcome",
    pair("Last state",outcome)+pair("Kit delivered",a=>a.delivered?"Yes":"No")+
    pair("Elapsed time",a=>sec(a.time_s))+pair("Distance flown",a=>fmt(a.distance,1," u"))+
    pair("Charge left",a=>fmt(a.remainingEnergy*100,1,"%"))+
    pair("Closest obstacle gap",a=>fmt(a.minGap,2," u"))+
    pair("Peak tilt imbalance",a=>fmt(a.peakImbalance*180/Math.PI,2,"°"))+
    pair("Route replans",a=>fmt(a.replans)))}</div>
<figure><div class="fig"><h2>Flight paths &nbsp;·&nbsp; x / y</h2><div class="key"><span class="b">Baseline</span><span class="r">Recovery</span></div></div>
${chart(true)}
<figcaption>Top view in local simulation units (u). Each dot marks the final recorded position. Dashes reveal overlapping paths.</figcaption></figure>
<figure><div class="fig"><h2>Altitude &nbsp;·&nbsp; z (u) over time (s)</h2><div class="key">${finite(faultTime)?'<span class="fault">Trigger'+(s.blackout>0?" and GPS blackout":"")+'</span>':""}</div></div>
${chart(false)}
<figcaption>Height above the valley datum. Each line stops at its own last sample. Success requires delivery and a return landing.</figcaption></figure>
<div class="spacer"></div>${footer(1)}</article>
<article>${header(2)}
<div class="tag">${title} &nbsp; / &nbsp; ${fmt(p.rotors)} rotors</div><h1>Trial record</h1>
<dl>${settings.map(([label,val])=>`<div><dt>${label}</dt><dd>${esc(val)}</dd></div>`).join("")}</dl>
<section class="timing"><h2>Event timeline</h2>
${rows("Milestone",milestones.map(({label,fn})=>pair(label,a=>sec(fn(a)))).join(""))}
<p class="small">Events are ordered by first occurrence. A dash means the event was absent from that flight’s recording.</p></section>
<div class="methods"><section><h2>Navigation and sensing</h2>
<p>A grid planner selects a waypoint. The recurrent graph converts its relative bearing to turn and pace. Stereo depth can reveal unmapped obstacles. Between GPS fixes the aircraft estimates position from velocity.</p>
<p class="small">Physics ${fmt(p.physicsHz)} Hz · Brain ${fmt(p.brainHz)} Hz · Vision ${fmt(p.visionHz)} Hz<br>GPS ${fmt(p.gpsHz)} Hz · Traces ${fmt(p.traceHz)} Hz</p></section>
<section><h2>Paired comparison</h2>
<p>Before launch, each graph loses ${fmt(base.neural.silenced.length)} neurons and ${fmt(base.neural.removedEdges)} edges under the same mask. ${neural?
    (calibration?"This pair tests bypasses and decoder refitting together. It cannot isolate either contribution.":"The two controllers share identical weights and connections. This pair serves as a control."):
    "Both use the same graph. The observer estimates motor changes from differences between expected and measured forces and moments."}</p>
<p class="small">Bypasses · baseline ${fmt(base.neural.bypass.length)} / recovery ${fmt(recovery.neural.bypass.length)}<br>
${calibration?"Decoder fit · "+fmt(calibration.samples)+" teacher samples · ridge "+fmt(calibration.ridge,2):"No decoder refit recorded"}</p></section></div>
<section class="source"><h2>Graph and checkpoint</h2>
<p>${esc(p.dataset)} &nbsp;·&nbsp; ${fmt(p.neurons)} neurons &nbsp;·&nbsp; ${fmt(p.edges)} directed edges<br>${esc(p.checkpoint)}</p>
<p><code>Graph SHA-256 &nbsp;${esc(p.graph_sha256)}</code><code>Model SHA-256 &nbsp;${esc(p.checkpoint_sha256)}</code></p></section>
<aside><b>Scope of evidence.</b> This single pair uses a simplified aircraft, simulated sensors and a selected fruit fly subgraph. It cannot establish a success rate, biological recovery or flight safety. No PX4 or physical aircraft ran in this comparison.</aside>
<div class="spacer"></div>${footer(2)}</article></main>\x3c/body>\x3c/html>`;
}
