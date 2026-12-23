// Paired flapping actuators in model units. Each wing's effective lift
// is observable from total lift and the differential moment in this model.
function createWingModel(recover=true){
  const wings=[{health:1,power:0},{health:1,power:0}];
  const clamp=v=>Math.max(0,Math.min(1,v));
  const pending=[0,0],seen=[0,0];
  const capacity=()=>recover?Math.min(wings[0].health,wings[1].health):1;
  function plant(cmd,faults){
    const l=cmd[0]*clamp(1-(faults.LWing||0)),r=cmd[1]*clamp(1-(faults.RWing||0));
    return {lift:(l+r)/2,moment:r-l};
  }
  function step(request,faults){
    const cmd=wings.map(w=>w.power=clamp(request/(recover?w.health||.001:1)));
    const measured=plant(cmd,faults);
    const changes=[];
    for(let i=0;i<2;i++){
      const response=measured.lift+(i?1:-1)*measured.moment/2;
      if(cmd[i]<.025){seen[i]=0;continue}
      const estimate=clamp(Math.round(response/cmd[i]*1000)/1000);
      if(pending[i]!==estimate){pending[i]=estimate;seen[i]=0}
      if(++seen[i]>=10&&Math.abs(estimate-wings[i].health)>.005){
        wings[i].health=estimate;
        changes.push({wing:i?"Right":"Left",health:estimate});
      }
    }
    return {...measured,changes,effort:(cmd[0]**2+cmd[1]**2)/2};
  }
  function stop(){for(const w of wings)w.power=0}
  return {wings,capacity,step,stop};
}
