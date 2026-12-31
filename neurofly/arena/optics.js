// The distant sky uses world Z as up. The panorama remains the reflection source.
const skydome=new T.Mesh(new T.SphereGeometry(460,32,20),new T.ShaderMaterial({
  depthWrite:false,side:T.BackSide,
  uniforms:{horizon:{value:new T.Color()},zenith:{value:new T.Color()},glow:{value:1}},
  vertexShader:`
    varying vec3 direction;
    void main(){
      direction=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    varying vec3 direction;
    uniform vec3 horizon,zenith;
    uniform float glow;
    void main(){
      vec3 ray=normalize(direction);
      float alignment=max(0.,dot(ray,normalize(vec3(-.9,.41,.31))));
      vec3 col=mix(horizon,zenith,pow(max(0.,ray.z),.52));
      col+=vec3(1.,.63,.27)*glow*(pow(alignment,14.)*.72+pow(alignment,340.)*2.);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
}));
skydome.renderOrder=-100;
scene.add(skydome);
const rimLight=new T.DirectionalLight(0xffddaf,1.8);
rimLight.position.set(-7,5,4);
scene.add(rimLight);
// A small camera-side fill keeps the subject readable against dark wet asphalt.
const fillLight=new T.PointLight(0xffe5c7,0,8,2);
scene.add(fillLight);
const contactMap=paintedTexture(128,128,(ctx)=>{
  const grad=ctx.createRadialGradient(64,64,0,64,64,64);
  grad.addColorStop(0,"rgba(0,0,0,.83)");grad.addColorStop(.55,"rgba(0,0,0,.34)");grad.addColorStop(1,"rgba(0,0,0,0)");
  ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
});
const contact=new T.Mesh(new T.PlaneGeometry(3.8,2.6),new T.MeshBasicMaterial({
  map:contactMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
}));
scene.add(contact);

// Tile the streaks in world space so the rain does not move with the fly.
// Their density is purely visual. The weather selector still drives flight dynamics.
function rainField(){
  let seed=991;
  const roll=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const count=5200,points=new Float32Array(count*6),tail=new Float32Array(count*2);
  for(let i=0;i<count;i++){
    const origin=[roll()*32,roll()*32,roll()*22];
    points.set(origin,6*i);points.set(origin,6*i+3);
    tail[i*2+1]=.18+roll()*.31;
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(points,3));
  geometry.setAttribute('tail',new T.BufferAttribute(tail,1));
  const material=new T.ShaderMaterial({
    uniforms:{clock:{value:0},gust:{value:0},opacity:{value:0}},
    transparent:true,depthWrite:false,
    vertexShader:`
      uniform float clock,gust,opacity;attribute float tail;varying float alpha;
      void main(){
        vec3 span=vec3(32.,32.,22.);
        vec3 motion=vec3(-.054,.047*gust,-1.);
        float speed=13.+5.*fract(position.x);
        vec3 local=mod(position+motion*clock*speed-cameraPosition+.5*span,span)-.5*span;
        float dist=length(local);
        alpha=opacity*smoothstep(.9,3.8,dist)*(1.-smoothstep(10.,16.,dist))*(tail==0.?1.:.17);
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+local-motion*tail,1.);
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){
        gl_FragColor=vec4(.62,.79,1.,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const obj=new T.LineSegments(geometry,material);
  obj.frustumCulled=false;
  return obj;
}
const rain=rainField();
scene.add(rain);

/*REFLECTIONS*/
/*ATMOSPHERE*/

const hdrAvailable=renderer.capabilities.isWebGL2&&renderer.extensions.has('EXT_color_buffer_float');
const filmTarget=hdrAvailable?new T.WebGLRenderTarget(1,1,{
  depthTexture:new T.DepthTexture(1,1),type:T.HalfFloatType
}):null;
const planar=filmTarget?makePlanarPass():null;
const atmosphere=filmTarget?makeAtmosphere(filmTarget):null;
let volumeDensity=0;
function weather(){
  const i=ui("light").selectedIndex;
  const climate=ui("weather").value;
  const wet=climate==="Rain",clear=climate==="Clear";
  rain.visible=wet;
  const sky=skydome.material.uniforms;
  sun.intensity=[3.4,3.1,1.4,.64][i]*(clear?1:.39);
  hemi.intensity=[1.45,1.83,1.42,1.05][i];
  sun.color.setHex([0xffdfa8,0xfff7df,0xffac85,0x90adff][i]);
  hemi.color.setHex([0xfff5e5,0xe4f8ff,0x9dc0ff,0x7da7ea][i]);
  rimLight.intensity=clear?[2.5,1.75,2.3,1.52][i]:[.72,.72,1.15,1.4][i];
  fillLight.intensity=[0,0,6,12][i];
  rimLight.color.setHex(i>1?0x8db4fc:0xffdfaf);
  renderer.toneMappingExposure=[1.04,1.04,.94,.82][i];
  sky.horizon.value.setHex([0xffdeac,0xd7efff,0xffb59b,0x354567][i]);
  sky.zenith.value.setHex([0x5fa5d2,0x368acc,0x294882,0x07152f][i]);
  if(!clear)sky.zenith.value.lerp(new T.Color(0x87939d),.65);
  sky.glow.value=clear?[1,.5,.2,0][i]:0;
  scene.fog.color.setHex([0xf4d7ae,0xc8e0ec,0x7b80a6,0x253455][i]);
  if(!clear)scene.fog.color.lerp(new T.Color(i>1?0x455069:0x98acb6),.66);
  scene.fog.density=climate==="Fog"?.053:wet?.029:clear?.013:.019;
  if(document.body.classList.contains("rescue"))scene.fog.density*=clear?.48:.68;
  if(document.body.classList.contains("exploring"))scene.fog.density*=clear?.28:.14;
  const volumetric=filmTarget&&ui('quality').value!=='low'&&ui('mist').checked;
  volumeDensity=volumetric?scene.fog.density*(clear?.41:.92):0;
  if(volumetric)scene.fog.density*=.39;
  pavement.roughness=wet?.245:.84;
  pavement.color.setHex(wet?0x707e8c:0x9faab0);
  lit.emissive.setHex(i>=2?0xffad46:0x432c15);
  lit.emissiveIntensity=i===3?3.1:i===2?1.85:.65;
  ui('rainControls').hidden=!wet;
  ui('conditions').textContent=clear?ui('light').value:climate;
}
function updateEffects(){
  const active=!!filmTarget&&ui('quality').value!=='low';
  ui('filmControls').hidden=!active;
  ui('filmNote').textContent=!filmTarget?'Direct rendering on this device. HDR effects require WebGL 2 and floating-point color buffers.':
    !active?'Choose Balanced or High detail to enable cinematic effects.':
    'Look for reflections on water and rainy streets. Choose Rain under Environment for wet roads.';
  if(!active){planar?.release();atmosphere?.release();filmTarget?.dispose()}
  else if(!ui('reflect').checked)planar.release();
  weather();
}
ui('weather').onchange=ui('light').onchange=weather;
ui('mist').onchange=ui('reflect').onchange=updateEffects;
ui('bloom').oninput=()=>{ui('bloomValue').value=ui('bloom').value+'%'};
ui('rainVisual').oninput=()=>{ui('rainValue').value=ui('rainVisual').value+'%'};
updateEffects();

function renderFrame(subject=state,clock=elapsed,unit=-1){
  const state=subject,elapsed=clock;
  skydome.position.copy(camera.position);
  fillLight.position.subVectors(camera.position,focus).setLength(2.9).add(focus);
  fillLight.position.z+=1.25;
  if(rescue.enabled)rescue.update();
  else streetLife.update(elapsed,unit<0?state:focus,unit);
  const floor=unit<0?surfaceAt(state.x,state.y,state.z):citySurfaceAt(state.x,state.y,state.z,clock);
  contact.position.set(state.x-.22*Math.cos(state.heading),state.y-.22*Math.sin(state.heading),floor+.009);
  contact.rotation.z=state.heading;
  contact.material.opacity=.8/(1+Math.max(0,state.z-floor)*1.8);
  const quality=ui('quality').value;
  if(rain.visible){
    const amount=+ui('rainVisual').value/100;
    const u=rain.material.uniforms;
    u.clock.value=elapsed;u.gust.value=Number(ui('wind').value);u.opacity.value=.25+.34*amount;
    rain.geometry.setDrawRange(0,2*Math.round(amount*(quality==='low'?1500:quality==='high'?5200:3800)));
  }
  if(!filmTarget||quality==='low'){
    renderer.render(scene,camera);
    return;
  }
  const samples=(quality==='high'||tour.active)&&filmTarget.width*filmTarget.height<=3400000?
    Math.min(4,renderer.capabilities.maxSamples):0;
  if(filmTarget.samples!==samples){filmTarget.dispose();filmTarget.samples=samples}
  planar.draw(elapsed,quality);
  renderer.setRenderTarget(filmTarget);
  renderer.render(scene,camera);
  atmosphere.compose(elapsed,quality,volumeDensity,camera.position.distanceTo(focus));
}
