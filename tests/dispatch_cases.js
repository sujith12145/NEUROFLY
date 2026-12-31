// Production code and city geometry are loaded by test_dispatch.py.
{
  const original=JSON.stringify({state,elapsed,faults,events,route,brain:ASSETS.brain});
  const dt=1/120;
  function simulate(site,gusts,loss,step=dt){
    const run=createDispatchRun({site,gusts});
    run.advance(1);
    assert.equal(run.time,0);
    assert.equal(run.damageWing(.3),false);
    run.launch();
    let consecutive=0;
    for(let i=0;i<36/step&&!run.done;i++){
      if(loss&&run.time===2.2){
        assert.ok(run.damageWing(loss));
        assert.equal(run.damageWing(.1),false);
      }
      const {x,y}=run.s,delivered=!!run.packet;
      run.advance(step);
      if(step!==dt)continue;
      const s=run.s;
      assert.ok(Math.hypot(s.x-x,s.y-y)<20*dt,"fly jumped between physics steps");
      assert.ok(Number.isFinite(run.signal.turn)&&Number.isFinite(run.signal.pace));
      const [cx,cy,,,top]=streetLife.vehicleBounds(run.time)[run.unit];
      assert.equal(run.car.x,cx);
      assert.equal(run.car.y,cy);
      if(!delivered){
        const valid=Math.hypot(cx-s.x,cy-s.y)<=1.8&&Math.hypot(s.vx-run.car.vx,s.vy)<=1.1&&
          s.z-top>=.75&&s.z-top<=2;
        consecutive=valid?consecutive+1:0;
        assert.equal(run.held,consecutive/120);
        assert.equal(!!run.packet,consecutive===360,"handoff requires three uninterrupted seconds");
      }
    }
    const report=run.report();
    assert.ok(run.done);
    assert.equal(report.model.graph,ASSETS.brain.graph_sha256);
    assert.equal(report.model.checkpoint,ASSETS.brain.checkpoint_sha256);
    assert.equal(report.trace.at(-1).time_s,run.time);
    assert.equal(report.trace.some(p=>p.wind!==0),gusts);
    assert.equal(report.trace.at(-1).wingLoss,loss);
    const failures=report.events.filter(e=>e.type==="left_wing_loss");
    assert.equal(failures.length,loss?1:0);
    if(loss)assert.equal(failures[0].time_s,2.2);
    if(loss===.9){
      assert.equal(report.phase,"failed");
      assert.equal(report.reason,"Insufficient lift");
      assert.equal(report.packet,null);
      assert.equal(report.contactTime,null);
    }else{
      assert.equal(report.phase,"complete");
      assert.equal(report.collisions,0);
      assert.equal(report.packet.unit,"07");
      assert.equal(report.events.filter(e=>e.type==="alert_transferred").length,1);
      assert.ok(report.packet.time_s<report.contactTime);
      assert.equal(report.contactTime,run.time);
      assert.ok(Math.hypot(run.s.x-run.base.x,run.s.y-run.base.y)<=.95);
      assert.ok(Math.abs(run.s.z-run.base.z)<=.001&&run.s.v<=1.2);
    }
    const saved=JSON.stringify(report);
    if(loss){
      assert.equal(run.at(2.1).damage.LWing,undefined);
      assert.equal(run.at(2.2).damage.LWing,loss);
    }
    if(run.packet){
      const replay=run.at(run.packet.time_s-1);
      assert.equal(replay.phase,"linking");
      assert.equal(replay.held,2);
      assert.ok(replay.gap<=1.8&&replay.relative<=1.1);
      assert.ok(replay.trace.every(p=>p.time_s<=replay.time));
      assert.ok(!replay.events.some(e=>e.type==="alert_transferred"));
    }
    run.advance(100);
    assert.equal(run.damageWing(.3),false);
    assert.equal(JSON.stringify(run.report()),saved);
    return report;
  }
  for(const site of [0,1,2]){
    for(const gusts of [true,false]){
      const healthy=simulate(site,gusts,0);
      const damaged=simulate(site,gusts,.3);
      assert.notEqual(healthy.time_s,damaged.time_s);
      const failed=simulate(site,gusts,.9);
      if(site===0&&gusts){
        assert.deepEqual(simulate(site,gusts,.3,1/30),damaged);
        const scheduled=createDispatchRun({site,gusts,scheduledLoss:.3});
        scheduled.launch();scheduled.advance(35);
        assert.deepEqual(scheduled.report(),damaged);
        assert.equal(healthy.trim,true);
        assert.deepEqual(compareDispatch(healthy),{...healthy,trim:false});
        const noLift=compareDispatch(failed);
        assert.equal(noLift.phase,"failed");
        assert.equal(noLift.packet,null);
        assert.equal(noLift.reason,failed.reason);
      }
    }
  }
  // Fault falls between two trace samples. Replaying the rounded sample
  // time instead of the logged event would change this comparison.
  const trial=createDispatchRun({site:1,gusts:false});
  trial.launch();trial.advance(263*dt);
  assert.throws(()=>compareDispatch(trial.report()),/Finish the relay/);
  assert.ok(trial.damageWing(.5));
  trial.advance(trial.deadline);
  const source=trial.report(),saved=JSON.stringify(source);
  const other=compareDispatch(JSON.parse(saved));
  const faultTime=263/120;
  const before=r=>r.trace.filter(p=>p.time_s<=faultTime);
  assert.equal(other.trim,false);
  assert.equal(other.site,source.site);
  assert.equal(other.gusts,source.gusts);
  assert.deepEqual(other.model,source.model);
  assert.ok(["failed","complete"].includes(other.phase));
  assert.equal(other.trace.at(-1).time_s,other.time_s);
  assert.deepEqual(before(other),before(source));
  assert.deepEqual(other.events.find(e=>e.type==="left_wing_loss"),
                   source.events.find(e=>e.type==="left_wing_loss"));
  assert.equal(other.events.find(e=>e.type==="left_wing_loss").time_s,faultTime);
  assert.notDeepEqual(other.trace,source.trace);
  assert.equal(other.trace.at(-1).wingLoss,.5);
  assert.notEqual(other.trace,source.trace);
  assert.notEqual(other.events,source.events);
  assert.deepEqual(compareDispatch(source),other);
  assert.deepEqual(compareDispatch(other),source);
  assert.equal(JSON.stringify(trial.report()),saved);
  assert.throws(()=>compareDispatch({...source,model:{...source.model,graph:"changed"}}),/controller/);
  // A deliberate lateral impulse during transfer must reset the dwell clock.
  const run=createDispatchRun();
  run.launch();
  while(run.held<1&&!run.done)run.advance(dt);
  assert.equal(run.phase,"linking");
  run.s.vy+=3;
  run.advance(dt);
  assert.equal(run.held,0);
  assert.ok(run.events.some(e=>e.type==="link_lost"));
  run.advance(2.99);
  assert.equal(run.packet,null);
  run.advance(35);
  assert.equal(run.phase,"complete");
  assert.equal(JSON.stringify({state,elapsed,faults,events,route,brain:ASSETS.brain}),original);
  async function cooperative(){
    const abort=new AbortController();
    const pending=compareDispatchAsync(source,abort.signal);
    abort.abort();
    await assert.rejects(pending,{name:"AbortError"});
    await assert.rejects(compareDispatchAsync(source,abort.signal),{name:"AbortError"});
    assert.deepEqual(await compareDispatchAsync(source),other);
    assert.equal(JSON.stringify(trial.report()),saved);
    console.log("Dispatch checks complete");
  }
  cooperative().catch(error=>{console.error(error);process.exitCode=1});
}
