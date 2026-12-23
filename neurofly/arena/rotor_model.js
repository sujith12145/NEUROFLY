// Normalized simulation only. The plant sees injected losses. The observer
// sees only the prior commands and aggregate force / angular acceleration.
// Colocated sensor axes, known mass/inertia and a single changing motor
// are assumptions of this experiment, not an aircraft interface.
function createRotorModel(count,recover=true){
  if(![4,6].includes(count))throw Error("Unsupported rotor layout");
  const clip=(v,min=0,max=1)=>Math.min(max,Math.max(min,v));
  const arms=Array.from({length:count},(_,i)=>{
    const theta=2*Math.PI*i/count;
    return [1,Math.sin(theta),-Math.cos(theta),i%2?-1:1];
  });
  const rotors=arms.map(()=>({health:1,power:0,angle:0}));
  const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
  function response(thrust){
    return [0,1,2,3].map(j=>thrust.reduce((sum,v,i)=>sum+v*arms[i][j],0));
  }
  // In this normalized plant motor force is linear in the power command.
  // Integrate the resulting acceleration, not the requested one.
  function plant(power,faults,dt){
    const actual=power.map((cmd,i)=>{
      const output=cmd*clip(1-(faults["M"+(i+1)]||0));
      const rotor=rotors[i];
      rotor.power=cmd;
      rotor.angle=(rotor.angle+arms[i][3]*dt*145*Math.sqrt(output))%(Math.PI*2);
      return output;
    });
    return response(actual);
  }
  let candidate=-1,seen=0,sum=0,ambiguous=0;
  function observe(commands,measured){
    const expected=response(commands.map((v,i)=>v*rotors[i].health));
    const delta=measured.map((v,j)=>Math.round(v*10000)/10000-expected[j]);
    const noise=dot(delta,delta);
    if(noise<.00012){seen=sum=ambiguous=0;return null}
    let best=-1,error=Infinity,value=0;
    for(let i=0;i<count;i++){
      if(commands[i]<.03)continue;
      const axis=arms[i],change=dot(delta,axis)/dot(axis,axis);
      const estimate=rotors[i].health+change/commands[i];
      if(estimate<-.02||estimate>1.02)continue;
      const e=noise-change*change*dot(axis,axis);
      if(e<error){best=i;error=e;value=clip(estimate)}
    }
    // A simultaneous fault may not have a unique explanation.
    if(best<0||error>noise*.03){
      seen=sum=0;ambiguous++;
      return null;
    }
    ambiguous=0;
    if(candidate!==best){candidate=best;sum=seen=0}
    sum+=value;
    if(++seen<12)return null;
    const health=Math.round(sum/seen*1000)/1000;
    seen=sum=0;
    if(Math.abs(health-rotors[best].health)<.008)return null;
    rotors[best].health=health;
    return {motor:best+1,health};
  }

  // Equal opposite thrust cancels arm moments. The alternating yaw
  // differential has zero net roll and pitch. On the quad, opposite
  // motors spin together, so all four need the same base thrust.
  const effectiveness=i=>recover?rotors[i].health:1;
  function capacity(estimated=false){
    const limit=i=>estimated?rotors[i].health:effectiveness(i);
    if(count===4)return Math.min(...rotors.map((_,i)=>limit(i)));
    let available=0;
    for(let i=0;i<3;i++)available+=Math.min(limit(i),limit(i+3));
    return available/3;
  }
  function allocate(collective,diff){
    const half=count/2;
    let yaw=clip(diff,-collective,collective);
    for(let i=0;i<count;i++){
      if(arms[i][3]*yaw>0)yaw=Math.sign(yaw)*Math.min(Math.abs(yaw),effectiveness(i)/2);
    }
    const caps=rotors.map((_,i)=>effectiveness(i)-arms[i][3]*yaw);
    const budgets=Array.from({length:half},(_,i)=>count===4?
      Math.min(...caps):Math.min(caps[i],caps[i+half]));
    // Distribute excess to unsaturated pairs, preserving roll and pitch.
    const pairs=budgets.map(()=>0);
    let remaining=collective*half;
    const order=budgets.map((_,i)=>i).sort((a,b)=>budgets[a]-budgets[b]);
    order.forEach((i,k)=>{
      pairs[i]=Math.min(remaining/(half-k),budgets[i]);remaining-=pairs[i];
    });
    return rotors.map((_,i)=>{
      const expected=pairs[i%half]+arms[i][3]*yaw;
      return effectiveness(i)>0?clip(expected/effectiveness(i)):0;
    });
  }
  let roll=0,pitch=0,wx=0,wy=0;
  function step(collective,yaw,dt,faults){
    const commands=allocate(clip(collective),yaw*.012);
    const measured=plant(commands,faults,dt);
    const change=observe(commands,measured);
    // Damped angular motion from measured roll and pitch imbalance.
    wx+=dt*(100*measured[1]/count-6*wx-14*roll);
    wy+=dt*(100*measured[2]/count-6*wy-14*pitch);
    roll+=dt*wx;pitch+=dt*wy;
    const output=measured[0]/count;
    return {change,roll,pitch,output,ambiguous:ambiguous>=15,
      yaw:measured[3]/(count*.012),effort:commands.reduce((p,v)=>p+v*v,0)/count};
  }
  function stop(){
    for(const r of rotors)r.power=0;
    pitch=roll=wx=wy=0;
  }
  return {rotors,step,capacity,stop};
}
