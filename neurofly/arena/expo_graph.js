// A read-only view of a recorded controller step. Array indices remain stable
// across damage masks and repairs, including the direct and mirrored runs.
function createExpoGraph(canvas,payload){
  const ctx=canvas.getContext("2d"),n=payload.neurons;
  const colors=["#61e5ce","#bbabff","#84bdff"],roles=["Sensory","Intrinsic","Motor"];
  const ink="#0a1620",muted="#a5bdcd",white="#edf8ff",coral="#ff987b",gold="#ffcf73";
  const role=new Uint8Array(n).fill(1);
  for(const i of payload.sensory)role[i]=0;
  for(const i of payload.motor)role[i]=2;
  const cells=Array.from({length:n},(_,i)=>({i,x:0,y:0,group:role[i]}));
  const groups=roles.map((_,k)=>cells.filter(p=>p.group===k));
  const inactive=new Uint8Array(n);
  const empty={silenced:[],bypass:[]};
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const indexName=i=>"#"+String(i).padStart(3,"0");
  const signal=x=>Number.isFinite(x)?(x>=0?"+":"")+x.toFixed(3):"—";
  let frame=null,info=null,renderedInfo=null,locked=null,hover=null,dead=false;
  let w=0,h=0,dpr=0,font=0,radius=0,footer=0;
  let adjacency=[],base,rewired;
  const positions=[.178,.5,.822];
  function label(text,x,y,color,align="center",weight=500,max=Infinity){
    ctx.font=weight+" "+font+"px \"Segoe UI\", Arial, sans-serif";
    ctx.textAlign=align;ctx.fillStyle=color;
    if(isFinite(max))ctx.fillText(text,x,y,max);
    else ctx.fillText(text,x,y);
  }
  function dot(x,y,r,c){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();
  }
  function cross(x,y,r){
    ctx.beginPath();ctx.moveTo(x-r,y-r);ctx.lineTo(x+r,y+r);
    ctx.moveTo(x-r,y+r);ctx.lineTo(x+r,y-r);
    ctx.strokeStyle=coral;ctx.lineWidth=Math.max(1.3,r*.55);ctx.stroke();
  }
  function layout(){
    font=clamp(Math.round(Math.min(w/34,h/19)),11,16);
    footer=Math.round(h-4.3*font);
    const top=2.75*font,bottom=footer-font,span=Math.max(20,bottom-top);
    radius=clamp(Math.min(w*.009,span*.023),1.55,6.8);
    // Symmetric, staggered columns. Layout is fixed for a given viewport,
    // so the same cell never moves when its value or health changes.
    groups.forEach((group,k)=>{
      const pattern=k===1?[6,12,6]:[9,13,16,13,9];
      const sum=pattern.reduce((a,b)=>a+b),mid=(pattern.length-1)/2;
      let count=0,start=0;
      pattern.forEach((weight,j)=>{
        count+=weight;
        const end=Math.round(group.length*count/sum);
        for(let a=start;a<end;a++){
          const v=(2*(a-start)+1)/(end-start)-1;
          const offset=v*(weight/Math.max(...pattern));
          const cell=group[a];
          cell.x=w*(positions[k]+(j-mid)*.049+(k-1)*.036*offset*offset);
          cell.y=(top+bottom)/2+span*.5*offset;
        }
        start=end;
      });
    });
  }
  function drawPath(path,e){
    const {a,b,bend}=e;
    path.moveTo(a.x,a.y);
    path.bezierCurveTo(a.x+bend,a.y,b.x+(a.group===b.group?bend:-bend),b.y,b.x,b.y);
  }
  function rebuild(){
    inactive.fill(0);
    for(const i of info.silenced)inactive[i]=1;
    base=new Path2D();rewired=new Path2D();
    adjacency=Array.from({length:n},()=>[]);
    function append([from,to],extra){
      const a=cells[from],b=cells[to];
      const bend=a.group===b.group?(from<to?1:-1)*Math.max(9,Math.abs(a.y-b.y)*.22):(b.x-a.x)*.48;
      const edge={a,b,bend,extra,lost:!!(inactive[from]||inactive[to])};
      if(!edge.lost)drawPath(extra?rewired:base,edge);
      adjacency[from].push(edge);
      if(from!==to)adjacency[to].push(edge);
    }
    for(const edge of payload.edges)append(edge,false);
    for(const edge of info.bypass)append(edge,true);
  }
  function focusLinks(i){
    const near=new Set([i]);
    for(const edge of adjacency[i]){
      const {a,b,lost,extra}=edge;
      if(lost&&!inactive[i])continue;
      near.add(a.i);near.add(b.i);
      ctx.beginPath();drawPath(ctx,edge);
      ctx.strokeStyle=lost?coral:extra?gold:a.i===i?colors[0]:colors[2];
      ctx.globalAlpha=lost ? .47 : .84;
      ctx.lineWidth=lost?1:1.35;
      if(lost)ctx.setLineDash([2,4]);
      ctx.stroke();
      if(lost)ctx.setLineDash([]);
    }
    ctx.globalAlpha=1;
    return near;
  }
  function footerText(i){
    const y=footer+font*1.18,b=footer+font*2.98;
    ctx.fillStyle="#1e3545";ctx.fillRect(10,footer,w-20,1);
    const compact=w<355;
    if(i===null){
      const values=frame?.direct;
      const mean=values?.length===n?values.reduce((total,x)=>total+Math.abs(x),0)/n:NaN;
      const left=w*.04;
      dot(left,y,radius,colors[0]);
      label((compact?"|x| ":"Mean |direct| ")+(Number.isFinite(mean)?mean.toFixed(3):"—"),
        left+9,y,white,"left",600,w*.35);
      cross(w*.437,y,radius*.8);
      label(info.silenced.length+" silent",w*.437+9,y,coral,"left",600,w*.20);
      ctx.fillStyle=gold;ctx.fillRect(w*.705,y-1,11,2);
      label(info.bypass.length+(compact?" bypass":" bypasses"),w*.705+16,y,gold,"left",600,w*.235);
      label(compact?"Size shows |direct|. Select a cell.":"Dot size shows |direct signal|. Select a neuron to inspect.",
        w/2,b,muted,"center",400,w-20);
      return;
    }
    const edges=adjacency[i],live=edges.filter(e=>!e.lost);
    const inputs=live.filter(e=>e.b.i===i).length,outputs=live.filter(e=>e.a.i===i).length;
    const bypass=live.filter(e=>e.extra).length,lost=edges.length-live.length;
    const title=roles[role[i]]+" "+indexName(i);
    label(title,12,y,inactive[i]?coral:colors[role[i]],"left",650,w*.29);
    label("Direct "+signal(frame?.direct?.[i]),w*.503,y,white,"center",600,w*.303);
    label("Mirror "+signal(frame?.mirror?.[i]),w-12,y,white,"right",600,w*.316);
    const details=inactive[i]?"Silenced  ·  "+lost+" disconnected":
      inputs+" in  ·  "+outputs+" out  ·  "+bypass+" bypass  ·  "+lost+" lost";
    const id=payload.ids?.[i];
    label((id&&w>590?"FlyWire "+id+"    /    ":"")+details,w*.5,b,inactive[i]?coral:muted,"center",500,w-18);
  }
  function paint(){
    if(dead||!info||!w||!h)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.fillStyle=ink;ctx.fillRect(0,0,w,h);ctx.textBaseline="middle";ctx.lineCap="round";
    const selected=locked??hover;
    ctx.globalAlpha=selected===null ? .39 : .14;
    ctx.strokeStyle="#456884";ctx.lineWidth=clamp(w/820,.59,1.0);ctx.stroke(base);
    ctx.strokeStyle=gold;ctx.globalAlpha=selected===null ? .32 : .1;ctx.stroke(rewired);
    ctx.globalAlpha=1;
    const near=selected===null?null:focusLinks(selected);
    for(const {x,y,i,group} of cells){
      const dim=near&&!near.has(i);
      const value=frame?.direct?.[i],valid=Number.isFinite(value);
      const power=valid?Math.min(1,Math.abs(value)):0;
      const size=radius*(.61+.56*power);
      const c=colors[group];
      ctx.globalAlpha=dim ? .3 : 1;
      dot(x,y,radius*1.36,ink);
      if(inactive[i])cross(x,y,radius*.85);
      else{
        if(power>.45&&!dim){
          ctx.globalAlpha=.18*power;dot(x,y,size*1.53,c);
        }
        ctx.globalAlpha=(dim ? .28 : 1)*(.43+.57*power);
        dot(x,y,size,c);
        if(!valid)dot(x,y,Math.max(.6,size-.95),ink);
      }
    }
    ctx.globalAlpha=1;
    if(selected!==null){
      const p=cells[selected];
      ctx.strokeStyle=white;ctx.lineWidth=1.5;ctx.beginPath();
      ctx.arc(p.x,p.y,radius*1.76,0,Math.PI*2);ctx.stroke();
    }
    groups.forEach((g,k)=>label(roles[k]+"  "+g.length,w*positions[k],font*1.25,colors[k],"center",600,w*.3));
    footerText(selected);
    if(selected!==null){
      const value=roles[role[selected]]+" neuron "+selected+(inactive[selected]?", silenced":
        ", direct "+signal(frame?.direct?.[selected])+", mirror "+signal(frame?.mirror?.[selected]));
      canvas.setAttribute("aria-valuenow",String(selected));
      canvas.setAttribute("aria-valuetext",value);
    }
  }
  function draw(nextFrame,nextInfo){
    if(dead)return;
    frame=nextFrame;info=nextInfo||empty;
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const ratio=Math.min(3,globalThis.devicePixelRatio||1);
    const resize=rect.width!==w||rect.height!==h||dpr!==ratio;
    if(resize){
      w=rect.width;h=rect.height;dpr=ratio;
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);layout();
    }
    if(resize||renderedInfo!==info){rebuild();renderedInfo=info}
    paint();
  }
  function select(i){
    locked=Number.isInteger(i)&&i>=0&&i<n?i:null;hover=null;
    if(locked===null){
      canvas.setAttribute("aria-valuenow","0");
      canvas.setAttribute("aria-valuetext","No neuron selected");
    }
    paint();
  }
  function hit(event){
    const rect=canvas.getBoundingClientRect();
    const x=event.clientX-rect.left,y=event.clientY-rect.top;
    let nearest=null,r2=Math.max(9,radius*1.92)**2;
    for(const p of cells){
      const dist=(p.x-x)**2+(p.y-y)**2;
      if(dist<r2){nearest=p.i;r2=dist}
    }
    return nearest;
  }
  function pointer(event){
    const i=event.type==="pointerleave"?null:hit(event);
    canvas.style.cursor=i===null?"default":"pointer";
    if(locked===null&&hover!==i){
      hover=i;
      if(i===null)select(null);
      else paint();
    }
  }
  function click(e){
    const i=hit(e);select(locked===i?null:i);
  }
  function key(e){
    const i=locked??hover;
    if(e.key==="Escape")select(null);
    else if(e.key==="Home")select(0);
    else if(e.key==="End")select(n-1);
    else if(["ArrowUp","ArrowRight","ArrowDown","ArrowLeft"].includes(e.key)){
      const delta=e.key==="ArrowRight"||e.key==="ArrowUp"?1:-1;
      select(i===null?0:clamp(i+delta,0,n-1));
    }else return;
    e.preventDefault();e.stopPropagation();
  }
  canvas.tabIndex=0;
  canvas.setAttribute("role","slider");
  canvas.setAttribute("aria-label","Inspect neuron index. Use arrow keys to change cells, Escape to clear.");
  canvas.setAttribute("aria-valuemin","0");canvas.setAttribute("aria-valuemax",String(n-1));
  select(null);
  const handlers={pointermove:pointer,pointerleave:pointer,click,keydown:key};
  for(const [type,handler] of Object.entries(handlers))canvas.addEventListener(type,handler);
  const observer=typeof ResizeObserver==="function"?new ResizeObserver(()=>draw(frame,info)):null;
  observer?.observe(canvas);
  return {draw,select,get selected(){return locked??hover},clear(){select(null)},destroy(){
    dead=true;observer?.disconnect();
    for(const [type,handler] of Object.entries(handlers))canvas.removeEventListener(type,handler);
  }};
}
