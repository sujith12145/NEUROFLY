// Local, simulated receiver. The short-range reference places the launch pad
// at synthetic 0°, 0°, with +x east and +y north. Precision and biases are
// illustrative in valley units. A real receiver or a map is never queried.
function createFlightGPS(course,options={}){
  const hz=120,period=hz/5,dt=1/hz,unitsPerDegree=6371008.8*Math.PI/180;
  const {x:x0,y:y0}=course.start;
  const outage=options.gpsBlackout;
  const start=outage?.start_s??0,end=start+(outage?.duration_s??0);
  // Independent streams keep receiver noise and velocity errors paired
  // across trials when a fix is dropped or the neural lesion seed changes.
  function noise(seed){
    let value=seed>>>0;
    function uniform(){
      value=(Math.imul(value,1664525)+1013904223)>>>0;
      return (value+.5)/4294967296;
    }
    return ()=>{
      const r=Math.sqrt(-2*Math.log(uniform())),a=2*Math.PI*uniform();
      return [r*Math.cos(a),r*Math.sin(a)];
    };
  }
  const seed=options.gpsSeed??17;
  const receiver=noise(seed),velocity=noise(seed^0x6783ad91);
  const [bx,by]=velocity();
  const fixSigma=.012,speedSigma=.018,biasSigma=.002;
  function geographic(x,y){
    const lat=(y-y0)/unitsPerDegree;
    return {lat,lon:(x-x0)/(unitsPerDegree*Math.cos(lat*Math.PI/180))};
  }
  function measure(s,t,ex,ey){
    const pos=geographic(s.x+fixSigma*ex,s.y+fixSigma*ey);
    // Round the receiver output before converting it back to the local grid.
    const lat=Math.round(pos.lat*1e8)/1e8,lon=Math.round(pos.lon*1e8)/1e8;
    return Object.freeze({time_s:t,x:x0+lon*unitsPerDegree*Math.cos(lat*Math.PI/180),
      y:y0+lat*unitsPerDegree});
  }
  let ticks=0,variance=fixSigma**2;
  let state=Object.freeze({x:x0,y:y0,vx:0,vy:0,age_s:0,mode:"dead_reckoning",
    fixes:0,accuracy:fixSigma,fix:null});
  function step(s,input={}){
    const t=++ticks/hz;
    const blocked=(t>=start&&t<end)||input.faults?.gps>0;
    // Simulate an independent, noisy velocity instrument with a fixed bias.
    // No absolute plant position is available to the predictor between fixes.
    const [nx,ny]=velocity();
    const vx=s.vx+bx*biasSigma+nx*speedSigma,vy=s.vy+by*biasSigma+ny*speedSigma;
    let x=state.x+vx*dt,y=state.y+vy*dt;
    let {fix,fixes,mode}=state;
    let age=t-(fix?.time_s??0);
    // Scalar variance per axis. A constant velocity bias grows linearly in
    // position error, while independent velocity noise adds in variance.
    variance+=(speedSigma*dt)**2+biasSigma**2*(2*age*dt-dt**2);
    if(blocked)mode="dead_reckoning";
    if((ticks-1)%period===0){
      const [ex,ey]=receiver();
      if(!blocked){
        fix=measure(s,t,ex,ey);
        const gain=variance/(variance+fixSigma**2);
        x+=gain*(fix.x-x);
        y+=gain*(fix.y-y);
        variance*=1-gain;
        mode="gps";age=0;fixes++;
      }
    }
    state=Object.freeze({x,y,vx,vy,mode,age_s:age,fixes,accuracy:Math.sqrt(variance),fix});
    return state;
  }
  // Projection is for an explicit local display only. Never persist the
  // supplied plan or include latitude and longitude in flight telemetry.
  function project(plan){
    return plan?plan.project(course,state):geographic(state.x,state.y);
  }
  return {step,project,get state(){return state}};
}
