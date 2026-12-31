// Run the matched condition only when requested. A cancelled comparison
// cannot populate a later flight's review or change the live recorder.
function createDispatchReview(watch){
  const dialog=ui("drDebrief"),seek=ui("drSeek"),chart=ui("drChart");
  let record,other,job,scaleTime=1;
  const seconds=x=>x.toFixed(2)+" s";
  const clean=n=>n.toFixed(2);
  function result(a){
    if(a.phase==="complete")return "Returned";
    return a.reason||"Stopped";
  }
  function conclusion(a,b){
    const on=a.phase==="complete",off=b.phase==="complete";
    if(!a.events.some(e=>e.type==="left_wing_loss"))
      return "No wing damage was applied. This control pair tests whether the two settings agree during healthy flight.";
    if(on!==off)return "Only the flight with correction "+(on?"on":"off")+" completed the round trip.";
    if(!on)return "Neither flight completed the round trip. Compare the stopping reasons and alert times below.";
    const delta=b.time_s-a.time_s;
    if(Math.abs(delta)<1e-6)return "Both flights delivered the alert and returned at the same time.";
    return "Both flights returned. With correction on, the fly landed "+seconds(Math.abs(delta))+(delta>0?" earlier.":" later.");
  }
  function table(a,b){
    const host=ui("drTable"),t=document.createElement("table");
    const head=t.createTHead().insertRow();
    for(const value of ["Outcome","Correction on","Correction off"]){
      const th=document.createElement("th");th.scope="col";th.textContent=value;head.append(th);
    }
    const body=t.createTBody();
    for(const [label,format] of [
      ["Final state",result],["Alert sent",r=>r.packet?seconds(r.packet.time_s):"No alert"],
      ["Elapsed",r=>seconds(r.time_s)],["Distance",r=>r.distance_mm.toFixed(1)+" mm"],["Contacts",r=>r.collisions]
    ]){
      const row=body.insertRow(),th=document.createElement("th");
      th.textContent=label;th.scope="row";row.append(th);
      for(const arm of [a,b])row.insertCell().textContent=format(arm);
    }
    host.replaceChildren(t);
  }
  const metric=ui("drMetric");
  const value=p=>metric.value==="height"?p.z:Math.hypot(p.vx,p.vy);
  function plot(){
    const a=record,b=other,fault=a.events.find(e=>e.type==="left_wing_loss");
    const height=metric.value==="height";
    scaleTime=Math.max(a.time_s,b.time_s,.01);
    const step=height?1:5;
    const top=step*2*Math.ceil(Math.max(step*2,...a.trace.map(value),...b.trace.map(value))/(step*2));
    const X=t=>34+t/scaleTime*578;
    const Y=z=>105-88*z/top;
    const line=(r,color,dash)=>'<polyline stroke="'+color+'" stroke-width="2.6" stroke-dasharray="'+dash+'" fill="none" points="'+
      r.trace.map(p=>clean(X(p.time_s))+","+clean(Y(value(p)))).join(" ")+'"/>';
    let content="";
    for(const z of [0,top/2,top]){
      content+='<line x1="34" y1="'+Y(z)+'" x2="612" y2="'+Y(z)+'" stroke="#29404d"/>'+
        '<text x="21" y="'+(Y(z)+4)+'" text-anchor="end">'+z+'</text>';
    }
    for(let i=0;i<=4;i++){
      const time=scaleTime*i/4;
      content+='<text x="'+X(time)+'" y="126" text-anchor="middle">'+time.toFixed(scaleTime<1?2:1)+'s</text>';
    }
    if(fault)content+='<path d="M'+X(fault.time_s)+' 8V105" stroke="#ffcb78" stroke-dasharray="3 4"/>';
    content+=line(a,"#5ae4cc","none")+line(b,"#ff987b","5 5");
    const label=height?"Altitude in millimeters":"Horizontal speed in millimeters per second";
    chart.innerHTML='<svg role="img" aria-label="'+label+' over flight time for both conditions" viewBox="0 0 640 135">'+
      content+'<path id="drNow" d="M0 6V107" stroke="#fafcff" opacity=".85"/></svg>';
    locate(+seek.value);
  }
  metric.onchange=plot;
  chart.onclick=e=>{
    const rect=chart.getBoundingClientRect();
    const t=((e.clientX-rect.left)*640/rect.width-34)*scaleTime/578;
    locate(Math.round(clamp(t,0,record.time_s)*record.model.flight_hz)/record.model.flight_hz);
  };
  function sampleAt(r,t){
    if(t>r.time_s+1e-8)return "ended";
    let i=r.trace.length-1;
    while(i&&r.trace[i].time_s>t+1e-8)i--;
    return clean(value(r.trace[i]));
  }
  function locate(time){
    seek.value=time;fillSlider(seek);
    ui("drAt").textContent=seconds(+seek.value);
    seek.setAttribute("aria-valuetext",seconds(+seek.value));
    if(other){
      ui("drOnSample").textContent="On "+sampleAt(record,+seek.value);
      ui("drOffSample").textContent="Off "+sampleAt(other,+seek.value);
    }
    ui("drNow")?.setAttribute("transform","translate("+(34+578*seek.value/scaleTime)+",0)");
    for(const el of ui("drEvents").children)
      el.setAttribute("aria-pressed",Math.abs(el.dataset.time-seek.value)<1/240);
  }
  seek.oninput=()=>locate(+seek.value);
  function chapters(a){
    const titles={outbound:"Takeoff",left_wing_loss:"Wing loss",linking:"Link started",link_lost:"Link lost",
      alert_transferred:"Alert sent",landing:"Descent",complete:"Touchdown",failed:"Stopped"};
    const host=ui("drEvents");host.replaceChildren();
    for(const e of a.events){
      if(!titles[e.type]||(e.type==="outbound"&&e.time_s>0))continue;
      const button=document.createElement("button");
      button.dataset.time=e.time_s;
      button.textContent=titles[e.type]+" · "+seconds(e.time_s);
      button.onclick=()=>locate(e.time_s);
      host.append(button);
    }
    seek.max=a.time_s;
  }
  function show(){
    const fault=record.events.find(e=>e.type==="left_wing_loss");
    ui("drSummary").textContent=conclusion(record,other);
    table(record,other);plot();
    ui("drReviewNote").textContent=(fault?
      "The amber line marks "+Math.round(fault.fraction*100)+"% left-wing loss at "+seconds(fault.time_s)+". ":"")+
      "Both runs use the same graph, weather, route and fault timing. Only steering correction for known wing loss changes. This is one simulated pair.";
    ui("drComparison").hidden=false;ui("drPairExport").disabled=false;
  }
  async function open(live){
    if(!live.done||dialog.open)return;
    record=live.report();
    chapters(record);locate(record.events.find(e=>e.type==="left_wing_loss")?.time_s||0);
    ui("drSummary").textContent="Simulating the same flight without steering correction…";
    ui("drComparison").hidden=true;ui("drPairExport").disabled=true;
    dialog.showModal();dialog.scrollTop=0;
    if(other){show();return}
    const active=new AbortController();job=active;
    try{
      const answer=await compareDispatchAsync(record,active.signal);
      if(job!==active||!dialog.open)return;
      other=answer;show();
    }catch(e){
      if(!active.signal.aborted){
        ui("drSummary").textContent="The second simulation could not finish. You can still replay the original recording.";
        console.error(e);
      }
    }
  }
  function cancel(){job?.abort();job=null}
  function close(){cancel();dialog.close()}
  ui("drReviewClose").onclick=close;
  dialog.addEventListener("cancel",cancel);
  ui("drWatch").onclick=()=>{close();watch(Math.min(+seek.value,Math.max(0,record.time_s-.75)))};
  ui("drPairExport").onclick=()=>{
    if(!other)return;
    const pair={schema:"neurofly-dispatch-pair-v1",recorded:record,comparison:other};
    download(new Blob([JSON.stringify(pair,null,2)],{type:"application/json"}),"NEUROFLY-relay-pair.json");
  };
  return {open,close,reset(){close();record=other=null;chart.replaceChildren()}};
}
