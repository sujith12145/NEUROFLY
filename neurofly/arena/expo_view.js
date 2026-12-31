// Render the recorded poses in one WebGL context. Each half uses the same
// geometry and camera law. No render pass advances either flight.
function createExpoView(course,host){
  const world=new T.Scene(),lens=new T.PerspectiveCamera(46,1,.055,520);
  const scenery=createRescueScene(course,world);
  const drone=createDroneScene(world),aid=createAidScene(course,scenery,new T.Group());
  const dome=skydome.clone(),key=new T.DirectionalLight(0xffe0b0,3.15);
  dome.material=skydome.material.clone();
  dome.material.uniforms.horizon.value.setHex(0xffecd3);
  dome.material.uniforms.zenith.value.setHex(0x3488cf);
  world.add(dome,new T.HemisphereLight(0xfff5e3,0x546470,1.4),key,key.target);
  world.fog=new T.FogExp2(0xcddfee,.008);
  key.castShadow=true;key.shadow.mapSize.set(1024,1024);
  Object.assign(key.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:.2,far:95});
  key.shadow.normalBias=.008;key.shadow.camera.updateProjectionMatrix();
  const center=new T.Vector3(),lightOffset=new T.Vector3(12,-16,22);
  const surface=renderer.domElement;
  const halves=[ui("xpA"),ui("xpB")];
  let previous,dirty=true;
  const invalidate=()=>{dirty=true};
  const observer=new ResizeObserver(invalidate);
  addEventListener("resize",invalidate);
  function enter(){
    host.prepend(surface);
    observer.observe(host);dirty=true;
  }
  function exit(){
    observer.disconnect();
    ui("viewport").append(surface);
    renderer.setScissorTest(false);resize();
  }
  function shot(s,mode,element){
    const x=s.x+course.originX;
    scenery.update(s.t,false,false);
    drone.update({...s,x},true,s.t);
    aid.update(s,true,s.t);
    const w=element.offsetWidth,h=element.offsetHeight;
    if(!w||!h)return;
    const box=[element.offsetLeft,host.clientHeight-element.offsetTop-h,w,h];
    renderer.setScissor(...box);renderer.setViewport(...box);
    lens.aspect=w/h;lens.updateProjectionMatrix();
    const flight=clamp(s.air,0,1),over=mode==="over";
    const theta=s.heading+(over?-Math.PI:mode==="side"?-1.27:mix(-1.15,-2.86,flight));
    const elevation=over?1.42:mode==="side"?.21:.14+.19*flight;
    const range=(over?25:5.25+1.3*flight)*Math.max(1,1.45/lens.aspect);
    const radius=range*Math.cos(elevation);
    center.set(x,s.y,s.z+.72);
    const p=lens.position;
    p.set(Math.cos(theta)*radius,Math.sin(theta)*radius,range*Math.sin(elevation)).add(center);
    p.z=Math.max(p.z,Math.max(course.water,course.ground(p.x-course.originX,p.y))+.48);
    lens.lookAt(center);dome.position.copy(p);
    key.target.position.copy(center);key.position.copy(center).add(lightOffset);
    renderer.render(world,lens);
  }
  function draw(frames,mode){
    if(world.environment!==scene.environment){world.environment=scene.environment;dirty=true}
    if(!dirty&&previous?.mode===mode&&previous.a===frames[0]&&previous.b===frames[1])return;
    if(dirty)renderer.setSize(host.clientWidth,host.clientHeight,false);
    const exposure=renderer.toneMappingExposure;
    renderer.toneMappingExposure=1.04;
    renderer.setScissorTest(true);
    try{
      for(let i=0;i<2;i++)shot(frames[i],mode,halves[i]);
    }finally{
      renderer.setScissorTest(false);
      renderer.setViewport(0,0,host.clientWidth,host.clientHeight);
      renderer.toneMappingExposure=exposure;
    }
    previous={mode,a:frames[0],b:frames[1]};dirty=false;
  }
  return {enter,exit,draw};
}
