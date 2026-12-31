// Executed by test_expo.py with the same flight, graph and course as the app.
const assert=require("node:assert/strict"),course=makeRescueCourse();
const initial=JSON.stringify({course,payload});
const fault=e=>e.type==="fault";

function checkReport(summary){
  const html=expoReportHTML(JSON.parse(JSON.stringify(summary)));
  assert.ok(html.startsWith("<!doctype html>"));
  assert.doesNotMatch(html,/<script|NaN|https?:\/\//i);
  assert.ok(html.includes(payload.graph_sha256)&&html.includes(payload.checkpoint_sha256));
  assert.equal((html.match(/<polyline /g)||[]).length,4);
}

function motor(){
  const exp=createExpoExperiment(course,payload);
  const [plain,recovery]=exp.arms;
  assert.deepEqual(plain.info,recovery.info);
  assert.ok(plain.info.calibration&&plain.info.bypass.length);
  assert.ok(!plain.compensate&&recovery.compensate);
  assert.notEqual(plain.brain,recovery.brain);
  assert.notEqual(plain.s.rotors,recovery.s.rotors);
  assert.equal(exp.inject(),false);
  exp.advance(1);
  assert.equal(exp.time,0);
  assert.equal(exp.launch(),true);
  assert.equal(exp.launch(),false);
  exp.advance(6);
  assert.equal(exp.faultTime,6);
  assert.deepEqual(plain.s,recovery.s);
  assert.deepEqual(plain.brain.snapshot(),recovery.brain.snapshot());
  exp.advance(1/120);
  for(const arm of exp.arms){
    assert.equal(arm.s.gps.mode,"dead_reckoning");
    assert.equal(arm.s.rotors[1].health,1); // No privileged motor-health input.
  }
  exp.advance(90);
  assert.ok(exp.done);
  assert.equal(exp.inject(),false);
  const summary=exp.summary(),[a,b]=summary.arms;
  checkReport(summary);
  assert.equal(a.result,"failed");
  assert.equal(a.reason,"Water contact");
  assert.ok(!a.delivered&&!a.returned);
  assert.equal(b.result,"returned");
  assert.ok(b.delivered&&b.returned&&b.remainingEnergy>0&&b.minGap>0);
  assert.ok(b.replans>0&&b.vision.detections>0);
  assert.ok(a.peakImbalance>b.peakImbalance);
  assert.ok(!a.events.some(e=>e.type==="gps_restored"));
  assert.ok(b.events.some(e=>e.type==="gps_restored"&&e.time_s>10&&e.time_s<=10.2));
  for(const arm of summary.arms){
    assert.deepEqual(arm.events.filter(fault).map(e=>e.time_s),[6]);
    assert.equal(arm.detectedAt_s,6.1);
    assert.equal(arm.estimatedHealth[1],.45);
    assert.equal(arm.trace[0].time_s,0);
    assert.equal(arm.trace.at(-1).time_s,arm.time_s);
    assert.equal(arm.trace.at(-1).phase,arm.result);
    assert.ok(arm.trace.some(p=>p.gpsMode==="dead_reckoning"&&p.time_s>6));
    assert.ok(arm.trace.length<=Math.ceil(10*arm.time_s)+1);
  }
  assert.equal(summary.provenance.checkpoint_sha256,payload.checkpoint_sha256);
  assert.equal(summary.provenance.graph_sha256,payload.graph_sha256);
  assert.doesNotMatch(JSON.stringify(summary),/"(direct|mirror|left|right|rgba|lat|lon)":/);
  assert.equal(exp.time,b.time_s);
  exp.advance(15);
  assert.deepEqual(exp.summary(),summary);
  assert.equal(JSON.stringify({course,payload}),initial);
}

function neural(){
  const exp=createExpoExperiment(course,payload,{mode:"neural"});
  const [a,b]=exp.arms;
  assert.deepEqual(a.info.silenced,b.info.silenced);
  assert.equal(a.info.silenced.length,Math.round(.2*payload.neurons));
  assert.ok(a.compensate&&b.compensate);
  assert.ok(!a.info.bypass.length&&!a.info.calibration);
  assert.ok(b.info.bypass.length&&b.info.calibration);
  exp.launch();
  exp.advance(92);
  checkReport(exp.summary());
  assert.equal(a.s.phase,"recalled");
  assert.equal(a.s.recallReason,"No progress");
  assert.ok(!a.s.droppedAt);
  assert.equal(b.s.phase,"returned");
  assert.ok(b.s.droppedAt);
  assert.deepEqual(a.events.find(fault),b.events.find(fault));
  assert.equal(JSON.stringify({course,payload}),initial);

  // No event, new sample or state change may be added to a stopped arm.
  const late=createExpoExperiment(course,payload,{mode:"neural",manual:true});
  late.launch();
  late.advance(11);
  const ended=late.summary().arms[0],count=late.arms[0].frames.length;
  assert.equal(ended.result,"recalled");
  assert.equal(late.inject(),true);
  late.advance(1);
  assert.deepEqual(late.summary().arms[0],ended);
  assert.equal(late.arms[0].frames.length,count);
  assert.ok(late.arms[1].events.some(fault));
}

function manual(){
  // Choose a non-frame-aligned injection and advance on a different display
  // clock. The two schedules must reproduce every sensor and motor sample.
  const params={motor:4,motorLoss:39,blackout:1.3,wind:.5,faultAt:733/120};
  const auto=createExpoExperiment(course,payload,params);
  const live=createExpoExperiment(course,payload,{...params,manual:true});
  auto.launch();live.launch();
  for(let i=0;i<366;i++)live.advance(1/60);
  live.advance(1/120);
  assert.equal(live.faultTime,null);
  assert.equal(live.inject(),true);
  assert.equal(live.inject(),false);
  assert.equal(live.faultTime,live.time);
  auto.advance(9);
  for(let i=733;i<1080;i++)live.advance(1/120);
  assert.equal(live.faultTime,auto.faultTime);
  assert.deepEqual(auto.summary().arms,live.summary().arms);
  for(let i=0;i<2;i++){
    assert.deepEqual(auto.arms[i].s.trace,live.arms[i].s.trace);
    assert.equal(live.at(i,live.faultTime).t,live.faultTime);
    assert.equal(live.at(i,7).gps.mode,"dead_reckoning");
    assert.equal(live.at(i,8).gps.mode,"gps");
    assert.equal(live.at(i,7).rotors[3].health,.61);
    assert.ok(live.arms[i].s.trace.every(p=>!p.rain&&p.wind===params.wind));
  }
  const noFault=createExpoExperiment(course,payload,{motorLoss:0,blackout:0,faultAt:0});
  noFault.launch();noFault.advance(.1);
  assert.equal(noFault.faultTime,null);
  assert.ok(noFault.arms.every(a=>!a.events.some(fault)));
  assert.throws(()=>createExpoExperiment(course,payload,{motor:7}),RangeError);
  assert.throws(()=>live.advance(NaN),RangeError);
}

function replay(){
  const exp=createExpoExperiment(course,payload,{manual:true});
  const first=exp.at(1,0);
  assert.equal(first.phase,"ready");
  assert.ok(first.direct instanceof Float64Array&&first.direct.every(v=>v===0));
  exp.launch();
  // Check against an independently stepped production flight before and
  // after the detector has added an obstacle and updated the route.
  const brain=missionBrain(payload,{seed:7,loss:20,adapt:true});
  const reference=createRescueFlight(course,brain,{
    delivery:true,vision:true,gps:true,rotors:6,mass:.15,compensate:true
  });
  reference.launch();
  for(let n=0;n<150;n++){
    exp.advance(1/30);
    reference.advance(1/30,input);
    const frame=exp.at(1,exp.time),{s,eyes}=reference;
    assert.equal(frame.t,s.t);
    assert.deepEqual(frame.rotors,s.rotors);
    assert.deepEqual(frame.signal,s.signal);
    assert.deepEqual(frame.vision,s.vision);
    assert.deepEqual(frame.gps,s.gps);
    assert.deepEqual(frame.left,eyes.left);
    assert.deepEqual(frame.right,eyes.right);
    assert.deepEqual({direct:frame.direct,mirror:frame.mirror},brain.snapshot());
    for(const i of exp.arms[1].info.silenced){
      assert.equal(frame.direct[i],0);
      assert.equal(frame.mirror[i],0);
    }
  }
  const last=exp.at(1,5),copy=exp.arms[1].brain.snapshot();
  copy.direct.fill(42);copy.mirror.fill(42);
  assert.deepEqual(exp.arms[1].brain.snapshot(),brain.snapshot());
  assert.notDeepEqual(last.direct,last.mirror);
  assert.equal(exp.at(1,.04).left,exp.at(1,0).left);
  assert.notEqual(exp.at(1,.2).left,exp.at(1,0).left);
  assert.notDeepEqual(last.left,last.right);
  const before=JSON.stringify(last);
  exp.advance(90);
  assert.equal(exp.faultTime,null);
  assert.deepEqual(exp.arms[0].s,exp.arms[1].s);
  assert.equal(JSON.stringify(exp.at(1,5)),before);
  assert.equal(exp.at(1,-1).phase,"ascent");
  assert.equal(exp.at(1,200).phase,"returned");
  assert.equal(exp.at(1,200).t,exp.duration);
  assert.equal(exp.at(1,200).payload,"delivered");
  assert.equal(exp.at(1,0).payload,"onboard");
  assert.equal(exp.at(1,0).hazard,null);
  assert.ok(exp.at(1,5).hazard);
  for(const e of exp.arms[1].events)assert.equal(exp.at(1,e.time_s).t,e.time_s);
}
