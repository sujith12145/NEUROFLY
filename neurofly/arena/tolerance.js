// Same neuron mask for the lesion and recovery arms. Each run owns its
// graph and its two recurrent histories. Never modify the verified checkpoint.
function missionBrain(payload,{loss=0,seed=1,adapt=false,rewire=adapt,refit=adapt}={}){
  const {neurons:n,edges}=payload;
  const order=Array.from({length:n},(_,i)=>i);
  let rng=seed>>>0;
  for(let i=n-1;i>0;i--){
    rng=(Math.imul(1664525,rng)+1013904223)>>>0;
    const j=Math.floor((i+1)*rng/4294967296);
    [order[i],order[j]]=[order[j],order[i]];
  }
  const silenced=order.slice(0,Math.round(n*Math.min(100,Math.max(0,loss))/100));
  const disabled=new Uint8Array(n);
  for(const i of silenced)disabled[i]=1;
  const live=edges.filter(([a,b])=>!disabled[a]&&!disabled[b]);
  const bypass=[];
  if(rewire&&silenced.length){
    // Replace a lost two-hop connection with its path product. Only
    // surviving endpoints, no self-loops or duplicate edges. Cap the new
    // incoming weight at the original input lost by each destination.
    const occupied=new Set(live.map(([a,b])=>a*n+b));
    const lost=new Float64Array(n),total=new Float64Array(n),proposals=new Map();
    for(const v of silenced){
      const incoming=edges.filter(([a,b])=>b===v&&!disabled[a]);
      for(const [i,b,w] of edges){
        if(i!==v||disabled[b])continue;
        lost[b]+=w;
        for(const [a,,u] of incoming){
          const key=a*n+b;
          if(a===b||occupied.has(key))continue;
          proposals.set(key,(proposals.get(key)||0)+u*w);
          total[b]+=u*w;
        }
      }
    }
    for(const [key,w] of proposals){
      const a=Math.floor(key/n),b=key%n;
      bypass.push([a,b,w*Math.min(1,lost[b]/total[b])]);
    }
  }
  const graph={...payload,edges:live.concat(bypass),decoder:payload.decoder.map(row=>row.slice())};
  const calibration=refit&&silenced.length?refitMissionDecoder(payload,graph,disabled):null;
  const brain=createArenaBrain(graph,disabled);
  return {
    reset:brain.reset,
    snapshot:brain.snapshot,
    step(bearing,dt,risk){
      const raw=brain.step(bearing,dt,risk);
      return {...raw,pace:Math.max(0,raw.pace)};
    },
    info:{loss,seed,rewire,refit,silenced,live:n-silenced.length,removedEdges:edges.length-live.length,
          bypass,calibration}
  };
}

// Preflight distillation. Fit a ridge correction to the remaining motor
// readouts on the same heading probes used for an intact reference graph.
// The teacher and calibration samples are discarded before flight.
function refitMissionDecoder(original,graph,disabled){
  const n=graph.motor.length,teacher=createArenaBrain(original);
  const dot=(a,b)=>a.reduce((t,v,i)=>t+v*b[i],0);
  const ridge=.02;
  let samples=0;
  for(let pass=0;pass<2;pass++){
    const pupil=createArenaBrain(graph,disabled);
    const normal=Array.from({length:n},(_,i)=>{
      const row=new Float64Array(n+2);row[i]=ridge;return row;
    });
    for(let cue=-12;cue<=12;cue++){
      teacher.reset();pupil.reset();
      for(let t=0;t<12;t++){
        const bearing=cue*Math.PI/24*(t<6?1:(11-t)/6);
        teacher.step(bearing,.02);pupil.step(bearing,.02);
        const x=pupil.motorSample(),ref=teacher.motorSample();
        for(let i=0;i<n;i++)for(let j=0;j<n;j++)normal[i][j]+=x[i]*x[j];
        for(let k=0;k<2;k++){
          const residual=dot(original.decoder[k],ref)-dot(graph.decoder[k],x);
          for(let i=0;i<n;i++)normal[i][n+k]+=x[i]*residual;
        }
        samples++;
      }
    }
    // Positive regularization keeps the system nonsingular even when
    // all motor neurons are disabled, in which case every update is zero.
    for(let i=0;i<n;i++){
      const pivot=normal[i][i];
      for(let j=i;j<n+2;j++)normal[i][j]/=pivot;
      for(let k=0;k<n;k++){
        if(k===i)continue;
        const scale=normal[k][i];
        for(let j=i;j<n+2;j++)normal[k][j]-=scale*normal[i][j];
      }
    }
    for(let k=0;k<2;k++)for(let i=0;i<n;i++)graph.decoder[k][i]+=normal[i][n+k];
  }
  return {method:"preflight teacher distillation",samples,ridge};
}

// Evaluate one arm of a paired simulated delivery without touching
// the live fly, elapsed time, settings, or browser GPS location.
function evaluateDelivery(course,payload,config,input){
  const brain=missionBrain(payload,config);
  const flight=createRescueFlight(course,brain,{...config,delivery:true});
  const {s}=flight;
  flight.launch();
  for(let i=0;flight.active()&&i<920;i++){
    const effective={};
    for(const [k,v] of Object.entries(input.faults)){
      if(input.durations?.[k]==null||s.t+1e-9<input.durations[k])effective[k]=v;
    }
    const demo=config.demo;
    if(demo&&!input.faults[demo.key]&&s.t>=demo.at)effective[demo.key]=demo.loss;
    flight.advance(.1,{...input,faults:effective});
  }
  return {neural:brain.info,result:s.phase,reason:s.reason,delivered:!!s.droppedAt,
    ...(s.vision?{vision:{...s.vision}}:{}),
    ...(s.gps?{gps:{fixes:s.gps.fixes,mode:s.gps.mode,
      maxFixAge_s:Math.max(0,...s.trace.map(p=>p.gps.age_s)),
      deadReckoningSamples:s.trace.filter(p=>p.gps.mode==="dead_reckoning").length}}:{}),
    returned:s.phase==="returned",time_s:s.t,remainingEnergy:s.charge,replans:s.replans,
    distance:s.distance,minGap:s.minGap,events:s.events,recallReason:s.recallReason};
}

function deliveryComparison(course,payload,settings,input){
  const arms=[
    ["Healthy",0,false,false],
    ["Damage",settings.loss,false,false],
    ["Rewire only",settings.loss,true,false],
    ["Refit only",settings.loss,false,true],
    ["Both",settings.loss,true,true],
  ];
  return arms.map(([name,loss,rewire,refit])=>({name,...evaluateDelivery(
    course,payload,{...settings,loss,rewire,refit},input)}));
}
