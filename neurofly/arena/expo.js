// A single simulation clock and a separate, read-only replay cursor.
function createExpoDesk(){
  const course=makeRescueCourse(),payload=ASSETS.brain;
  const view3D=createExpoView(course,ui("xpViews"));
  const graph=createExpoGraph(ui("xpGraph"),payload);
  const config=ui("xpConfig"),form=ui("xpForm"),fields=form.elements;
  const focusGraph=ui("xpFocus"),seek=ui("xpSeek"),go=ui("xpGo");
  const panel=ui("xpEvents"),ticks=ui("xpTicks"),hint=ui("xpHint"),inspect=ui("xpInspect");
  const presets={
    motor:{},neural:{mode:"neural",motorLoss:0,blackout:0},
    manual:{manual:true},control:{loss:0,motorLoss:0,blackout:0,rockfall:false}
  };
  const phases={ready:"On launch pad",ascent:"Climbing",cruise:"Outbound",braking:"Braking",
    unloading:"Unloading kit",descent:"Landing",holding:"Holding",diverting:"Emergency descent",
    recalled:"Recalled",failed:"Stopped",returned:"Back at base"};
  const terminal=s=>["recalled","failed","returned"].includes(s.phase);
  const success=s=>s.phase==="returned"&&s.payload==="delivered";
  const percent=n=>Math.round(n*100)+"%";
  const stamp=t=>t.toFixed(2)+" s";
  const text=(id,value)=>{const el=ui(id);if(el.textContent!==value)el.textContent=value};
  const motors=Array.from({length:6},(_,i)=>{
    const el=document.createElement("div"),bar=document.createElement("progress"),value=document.createElement("span");
    bar.max=1;bar.setAttribute("aria-label","Motor "+(i+1)+" power");
    el.append("M"+(i+1),bar,value);ui("xpMotors").append(el);
    return {el,bar,value};
  });
  let exp,active=false,playing=false,prev=0,cursor=null,nextUpdate=0,lastEvents="",lastAction="";
  let previous=null,preset="motor",moments=[],highlight=null;
  const eventRows=new Map();
  function reset(options,restore=null){
    // A missed click should not throw away a run. Retain one recording only
    // until the next pair launches, and always restore into a paused state.
    if(exp?.started)previous={exp,preset,cursor,arm:inspect.value};
    exp=restore?.exp??createExpoExperiment(course,payload,options);
    if(restore){
      ui("xpPreset").value=restore.preset;inspect.value=restore.arm;previous=null;
    }
    preset=ui("xpPreset").value;
    playing=false;cursor=restore?.cursor??null;lastEvents="";graph.clear();
    moments=[];eventRows.clear();highlight=null;ticks.replaceChildren();hint.hidden=true;
    panel.replaceChildren();panel.scrollTop=0;
    const p=exp.settings,neural=p.mode==="neural";
    const parts=["Deliver the kit and return",p.loss?p.loss+"% neurons silenced":"intact graph"];
    if(p.rockfall)parts.push("rockfall");
    if(p.wind)parts.push("wind "+p.wind+" u/s");
    const faults=[];
    if(p.motorLoss)faults.push("M"+p.motor+" −"+p.motorLoss+"%");
    if(p.blackout)faults.push(p.blackout+" s GPS outage");
    if(faults.length)parts.push(faults.join(" + ")+(p.manual?" on demand":" at "+p.faultAt+" s"));
    text("xpBrief",parts.join(" · "));
    text("xpATest",neural?p.loss?"No graph repair":"Intact graph":"Fixed allocation");
    text("xpBTest",neural?p.loss?"Bypasses + refit":"Intact graph":"Adaptive allocation");
    ui("xpInject").hidden=!p.manual||!faults.length;
    refresh();
  }
  function phase(s){
    if(s.phase==="failed")return s.reason||"Flight stopped";
    if(success(s))return "Delivered & returned";
    if(s.phase==="cruise"&&s.inbound)return s.recallReason?"Recall in progress":"Returning home";
    return phases[s.phase]||s.phase;
  }
  function telemetry(s,arm){
    const tag=arm?"B":"A",info=exp.arms[arm].info;
    graph.draw(s,info);
    text("xpFocusTitle",tag+" · "+exp.arms[arm].name+" at "+stamp(s.t));
    const label=s.signal?"Turn "+s.signal.turn.toFixed(2)+" · Pace "+s.signal.pace.toFixed(2):"Awaiting controller output";
    text("xpGraphStats",info.live+" / "+payload.neurons+" available · "+label);
    text("xpEyeTitle",tag+" · Depth & power");
    const lost=s.gps.mode==="dead_reckoning"&&s.t>0;
    ui("xpGPS").classList.toggle("weak",lost);
    text("xpGPS",lost?"No fix · "+s.gps.age_s.toFixed(1)+" s":s.gps.fixes?"GPS fix":"Awaiting GPS");
    const {width,height}=s.vision;
    for(const side of ["Left","Right"]){
      ui("xp"+side).getContext("2d").putImageData(new ImageData(s[side.toLowerCase()],width,height),0,0);
    }
    let health="";
    s.rotors.forEach(({power,health:h},i)=>{
      const {el,bar,value}=motors[i];
      el.classList.toggle("weak",h<.99);
      el.title="M"+(i+1)+" estimated health "+percent(h);
      if(h<.99)health="M"+(i+1)+" health "+percent(h)+" · ";
      bar.value=power;value.textContent=percent(power);
    });
    text("xpBalance",health+"Imbalance "+(s.imbalance*180/Math.PI).toFixed(1)+"° · "+(terminal(s)?"Stopped at "+stamp(s.t):s.vision.hz+" Hz depth"));
  }
  function describe(e){
    if(e.text)return e.text;
    if(e.type==="rockfall")return "Rockfall on course";
    if(e.type==="vision_detection")return "Depth detection at "+e.range.toFixed(1)+" u";
    if(e.type==="plan")return e.inbound?"Return route planned":"Outbound route planned";
    if(e.phase==="cruise"&&e.inbound)return "Flying home";
    return e.reason||phases[e.phase]||e.phase||e.type;
  }
  function log(){
    const key=exp.arms.map(a=>a.events.length).join("/");
    if(key===lastEvents)return;
    lastEvents=key;
    const oldHeight=panel.scrollHeight,oldScroll=panel.scrollTop;
    const items=new Map();
    exp.arms.forEach((arm,i)=>arm.events.forEach(e=>{
      const title=describe(e),id=e.time_s+"|"+title;
      const entry=items.get(id)||{id,time:e.time_s,title,tag:"",fault:e.type==="fault"};
      const tag=i?"B":"A";
      if(!entry.tag.includes(tag))entry.tag+=tag;
      items.set(id,entry);
    }));
    text("xpEventCount",items.size?items.size+(items.size===1?" event":" events"):"");
    if(!items.size){
      const empty=document.createElement("div");empty.className="xp-empty";
      const heading=document.createElement("strong");
      heading.textContent=previous?"Your previous run is available":"Ready to record";
      empty.append(heading,previous?"Restore it before launching a new pair.":"Launch both flights. Select A or B for telemetry, then choose a recorded event to review it.");
      panel.replaceChildren(empty);
      return;
    }
    panel.querySelector(".xp-empty")?.remove();
    // Simultaneous decisions in both arms share one time marker. Keep
    // existing buttons mounted so incoming data cannot steal keyboard focus.
    const groups=new Map();
    const entries=Array.from(items.values()).sort((a,b)=>b.time-a.time);
    for(const [i,entry] of entries.entries()){
      const {id,time,title,tag,fault}=entry;
      let button=eventRows.get(id);
      if(!button){
        button=document.createElement("button");
        const t=document.createElement("time"),who=document.createElement("b");
        t.textContent=time.toFixed(2);who.textContent=tag;who.dataset.arm=tag;
        button.append(t,who,title);button.classList.toggle("fault",fault);
        button.setAttribute("aria-label",stamp(time)+" · "+(tag==="AB"?"Both":tag)+" · "+title);
        button.onclick=()=>{
          if(tag!=="AB")inspect.value=tag==="A"?"0":"1";
          scrub(time);
        };
        panel.insertBefore(button,panel.children[i]||null);
        eventRows.set(id,button);
      }
      if(!groups.has(time)){
        const mark=document.createElement("i");
        groups.set(time,{time,mark,buttons:[],titles:[]});
      }
      const group=groups.get(time);
      group.buttons.push(button);group.titles.push(title);
      if(fault)group.mark.classList.add("fault");
    }
    moments=Array.from(groups.values()).reverse();
    ticks.replaceChildren(...moments.map(m=>m.mark));
    if(oldScroll>1)panel.scrollTop=oldScroll+panel.scrollHeight-oldHeight;
  }
  function syncTimeline(time){
    const current=moments.findLast(m=>m.time<=time+1e-8);
    ui("xpPrev").disabled=!moments.some(m=>m.time<time-1e-8);
    ui("xpNext").disabled=!moments.some(m=>m.time>time+1e-8);
    for(const m of moments){
      m.mark.style.left=100*(m.time/(exp.time||1))+"%";
      m.mark.classList.toggle("current",m===current);
    }
    if(current===highlight)return;
    for(const button of highlight?.buttons||[])button.removeAttribute("aria-current");
    highlight=current;
    if(!current)return;
    for(const b of current.buttons)b.setAttribute("aria-current","time");
    if(cursor!==null||!playing){
      const first=current.buttons[0];
      panel.scrollTop=first.offsetTop-6;
    }
  }
  function jump(dir){
    const time=cursor??exp.time;
    const m=dir<0?moments.findLast(m=>m.time<time-1e-8):moments.find(m=>m.time>time+1e-8);
    if(m)scrub(m.time);
  }
  function verdict(frames){
    if(cursor!==null)return "Replay · "+stamp(cursor)+" of "+stamp(exp.time)+" · Exports include the full recording.";
    if(exp.done){
      const [a,b]=frames.map(success);
      if(a&&b)return "Both flights delivered and returned.";
      if(!a&&!b)return "Neither flight completed delivery and return.";
      return (b?"Only B":"Only A")+" completed delivery and return in this pair.";
    }
    if(exp.settings.manual&&exp.faultTime===null&&(exp.settings.blackout||exp.settings.motorLoss))
      return frames.some(terminal)?"Fault window closed. One flight has stopped.":"Trigger the fault while both aircraft are flying.";
    if(exp.faultTime!==null)return "Fault applied at "+stamp(exp.faultTime)+". Select an event to inspect it.";
    if(exp.settings.mode==="neural")return exp.settings.loss?"B gets preflight graph repair. Both use adaptive rotor control.":"Both graphs are intact. No neural repair is needed.";
    return exp.settings.motorLoss?"Only B can redistribute thrust. Both use the same neural settings.":
      "Both use the same graph. No motor impairment is scheduled.";
  }
  function controls(frames){
    const replay=cursor!==null,ended=exp.done&&!replay;
    const label=!exp.started?"Launch pair":playing?"Pause":ended?"Replay":replay?"Play replay":"Resume";
    if(label!==lastAction){go.replaceChildren(icon(playing?"pause":"play"),label);lastAction=label}
    const status=!exp.started?"Ready":replay?"Replay":ended?"Complete":playing?"Live":"Paused";
    text("xpStatus",status);ui("xpStatus").dataset.state=status;
    const expired=exp.faultTime===null&&exp.arms.some(a=>terminal(a.s));
    ui("xpInject").disabled=!exp.started||replay||exp.faultTime!==null||expired;
    text("xpInject",expired?"Window closed":exp.faultTime===null?"Trigger fault":"Fault applied");
    ui("xpReset").disabled=!exp.started;
    ui("xpUndo").hidden=!previous;
    ui("xpReport").disabled=ui("xpJSON").disabled=!exp.started;
    seek.max=exp.time||1;seek.value=cursor??exp.time;seek.disabled=!exp.time;fillSlider(seek);
    text("xpTime",stamp(cursor??exp.time));
    seek.setAttribute("aria-valuetext",stamp(cursor??exp.time)+" of "+stamp(exp.time));
    ui("xpLive").disabled=!replay;
    text("xpLive",exp.done?"End":replay?"Go live":"Live");
    ui("xpLive").title=exp.done?"Show the final result":"Return to the latest frame and resume";
    ["xpA","xpB"].forEach((id,i)=>{
      const s=frames[i];
      ui("xpChoose"+(i?"B":"A")).setAttribute("aria-pressed",String(i===+inspect.value));
      text(id+"Phase",phase(s));
      const speed=Math.hypot(s.vx,s.vy,s.vz);
      const motion=terminal(s)?"Stopped at "+stamp(s.t):speed.toFixed(1)+" u/s";
      text(id+"Stats",motion+" · "+(s.payload==="delivered"?"Kit delivered":"Kit aboard"));
      text(id+"Energy",percent(s.charge));
      const energy=ui(id+"Energy");
      energy.style.setProperty("--charge",percent(s.charge));
      energy.classList.toggle("low",s.charge<.2);
      energy.title=percent(s.charge)+" energy remaining";
      energy.setAttribute("aria-label",energy.title);
    });
    log();syncTimeline(cursor??exp.time);text("xpVerdict",verdict(frames));
    telemetry(frames[+inspect.value],+inspect.value);
  }
  function frame(now){
    const dt=clamp((now-prev)/1000,0,.2)*Number(ui("xpSpeed").value);
    prev=now;
    if(playing&&!config.open&&!document.hidden){
      if(cursor!==null){
        cursor+=dt;
        if(cursor>=exp.time){cursor=null;panel.scrollTop=0}
      }else exp.advance(dt);
      if(exp.done&&cursor===null){playing=false;nextUpdate=0}
    }
    const time=cursor??exp.time;
    const frames=[exp.at(0,time),exp.at(1,time)];
    view3D.draw(frames,ui("xpCamera").value);
    if(now>=nextUpdate){controls(frames);nextUpdate=playing?now+80:Infinity}
  }
  function refresh(){
    nextUpdate=0;
    if(active){prev=performance.now();frame(prev)}
  }
  function scrub(time){
    playing=false;
    cursor=time>=exp.time?null:Math.max(0,time);
    refresh();
  }
  go.onclick=()=>{
    if(!exp.started){previous=null;exp.launch()}
    else if(exp.done&&cursor===null)cursor=0;
    playing=!playing;refresh();
  };
  ui("xpReset").onclick=()=>reset(exp.settings);
  ui("xpUndo").onclick=()=>{if(previous)reset(null,previous)};
  ui("xpPreset").onchange=e=>reset(presets[e.target.value]);
  ui("xpInject").onclick=()=>{if(cursor===null&&!exp.arms.some(a=>terminal(a.s)))exp.inject();refresh()};
  ui("xpPrev").onclick=()=>jump(-1);
  ui("xpNext").onclick=()=>jump(1);
  seek.onkeydown=e=>{
    if(["ArrowLeft","ArrowRight"].includes(e.key)){
      e.preventDefault();jump(e.key==="ArrowLeft"?-1:1);
    }
  };
  seek.onpointerdown=()=>{playing=false;refresh()};
  seek.onpointermove=e=>{
    if(seek.disabled||e.pointerType!=="mouse")return;
    const rect=seek.getBoundingClientRect();
    const fraction=clamp((e.clientX-rect.left-7)/Math.max(1,rect.width-14),0,1);
    const time=fraction*exp.time;
    const m=moments.findLast(m=>m.time<=time+1e-8);
    hint.hidden=false;
    hint.textContent=stamp(time)+(m?" · "+m.titles[0]:"");
    const half=hint.offsetWidth/2;
    hint.style.left=clamp(fraction*rect.width,half,rect.width-half)+"px";
  };
  seek.onpointerleave=()=>{hint.hidden=true};
  seek.oninput=()=>scrub(+seek.value);
  ui("xpLive").onclick=()=>{cursor=null;playing=!exp.done;panel.scrollTop=0;refresh()};
  ui("xpCamera").onchange=inspect.onchange=refresh;
  for(const [arm,tag] of ["A","B"].entries()){
    ui("xpChoose"+tag).onclick=()=>{inspect.value=String(arm);refresh()};
  }
  function configState(){
    text("xpMethod",fields.mode.value==="motor"?
      "Both use the same graph, with preflight repair if damaged. A keeps its fixed allocation. B estimates rotor health and redistributes thrust.":
      "Both use adaptive thrust. A keeps the damaged graph. B adds bypasses and refits its decoder before flight.");
    fields.faultAt.disabled=fields.trigger.value==="manual";
  }
  fields.mode.onchange=fields.trigger.onchange=configState;
  ui("xpEdit").onclick=()=>{
    for(const [key,value] of Object.entries(exp.settings)){
      if(key==="manual")fields.trigger.value=value?"manual":"auto";
      else if(key==="rockfall")fields.rockfall.checked=value;
      else fields[key].value=value;
    }
    configState();config.showModal();
  };
  ui("xpCancel").onclick=()=>config.close();
  form.onsubmit=e=>{
    e.preventDefault();
    const options={mode:fields.mode.value,manual:fields.trigger.value==="manual",rockfall:fields.rockfall.checked};
    for(const key of ["seed","loss","motorLoss","motor","faultAt","blackout","wind"])options[key]=+fields[key].value;
    if(options.manual)options.faultAt=0;
    config.close();ui("xpPreset").value="custom";reset(options);
  };
  ui("xpExpand").onclick=()=>{
    ui("xpBigGraph").append(ui("xpGraph"));focusGraph.showModal();ui("xpGraph").focus();refresh();
  };
  ui("xpClose").onclick=()=>focusGraph.close();
  focusGraph.addEventListener("close",()=>{ui("xpGraphSlot").append(ui("xpGraph"));refresh()});
  function save(html){
    const report=exp.summary();
    const content=html?expoReportHTML(report):JSON.stringify(report,null,2);
    const name="NEUROFLY-"+report.settings.mode+"-seed"+report.settings.seed+(report.done?"":"-partial");
    download(new Blob([content],{type:html?"text/html;charset=utf-8":"application/json"}),name+(html?".html":".json"));
  }
  ui("xpReport").onclick=()=>save(true);
  ui("xpJSON").onclick=()=>save(false);
  function enter(){
    if(active)return;
    active=true;keys.clear();
    if(ui("drawer").open)ui("drawer").close();
    document.body.classList.remove("clean");
    document.body.classList.add("showExpo");
    document.title="NEUROFLY · Rescue challenge";
    ui("cityLink").removeAttribute("aria-current");
    ui("expoLink").setAttribute("aria-current","page");
    ui("expo").hidden=false;
    view3D.enter();
    if(!exp)reset(presets.motor);
    else refresh();
  }
  function exit(){
    active=false;playing=false;
    config.close();focusGraph.close();
    view3D.exit();
    ui("expo").hidden=true;
    document.body.classList.remove("showExpo");
    ui("expoLink").removeAttribute("aria-current");
    if(!rescue.enabled){
      ui("cityLink").setAttribute("aria-current","page");
      document.title="NEUROFLY · City arena";
    }
    last=performance.now();cameraReady=false;
  }
  return {enter,exit,frame,get active(){return active}};
}
function switchExpo(){
  if(location.hash==="#expo"||(!location.hash&&document.body.dataset?.expoEntry!==undefined)){
    expoDesk??=createExpoDesk();
    expoDesk.enter();
  }else if(expoDesk?.active)expoDesk.exit();
}
addEventListener("hashchange",switchExpo);
switchExpo();
