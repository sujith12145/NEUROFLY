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
const contactMap=paintedTexture(128,128,(ctx)=>{
  const grad=ctx.createRadialGradient(64,64,0,64,64,64);
  grad.addColorStop(0,"rgba(0,0,0,.83)");grad.addColorStop(.55,"rgba(0,0,0,.34)");grad.addColorStop(1,"rgba(0,0,0,0)");
  ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
});
const contact=new T.Mesh(new T.PlaneGeometry(3.8,2.6),new T.MeshBasicMaterial({
  map:contactMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
}));
scene.add(contact);

const droplets=Array.from({length:1100},()=>[rand()*25-12.5,rand()*25-12.5,rand()*15]);
const streaks=new T.BufferGeometry();
streaks.setAttribute("position",new T.BufferAttribute(new Float32Array(droplets.length*6),3));
const rain=new T.LineSegments(streaks,new T.LineBasicMaterial({color:0xc3e3ff,transparent:true,opacity:.4,depthWrite:false}));
rain.frustumCulled=false;
scene.add(rain);

function weather(){
  const i=ui("light").selectedIndex;
  const climate=ui("weather").value;
  const wet=climate==="Rain",clear=climate==="Clear";
  rain.visible=wet;
  const sky=skydome.material.uniforms;
  sun.intensity=[3.4,3.1,1.4,.64][i]*(clear?1:.39);
  hemi.intensity=[1.45,1.94,1.32,.91][i];
  sun.color.setHex([0xffdfa8,0xfff7df,0xffac85,0x90adff][i]);
  hemi.color.setHex([0xfff5e5,0xe4f8ff,0x9dc0ff,0x7da7ea][i]);
  rimLight.intensity=clear?[2.5,1.75,2.3,1.52][i]:.64;
  rimLight.color.setHex(i>1?0x8db4fc:0xffdfaf);
  renderer.toneMappingExposure=[1.05,1.08,.86,.62][i];
  sky.horizon.value.setHex([0xffdeac,0xd7efff,0xffb59b,0x354567][i]);
  sky.zenith.value.setHex([0x5fa5d2,0x368acc,0x294882,0x07152f][i]);
  if(!clear)sky.zenith.value.lerp(new T.Color(0x87939d),.65);
  sky.glow.value=clear?[1,.5,.2,0][i]:0;
  scene.fog.color.setHex([0xf4d7ae,0xc8e0ec,0x7b80a6,0x253455][i]);
  if(!clear)scene.fog.color.lerp(new T.Color(i>1?0x455069:0x98acb6),.66);
  scene.fog.density=climate==="Fog"?.053:wet?.029:clear?.013:.019;
  if(document.body.classList.contains("rescue"))scene.fog.density*=clear?.48:.68;
  pavement.roughness=wet?.21:.79;
  pavement.color.setHex(wet?0x6a737e:0x9faab0);
  lit.emissive.setHex(i>=2?0xffb44d:0x432c15);
  lit.emissiveIntensity=i===3?2.3:1;
  ui("conditions").textContent=clear?ui("light").value:climate;
}
ui("weather").onchange=ui("light").onchange=weather;
weather();

// Single-pass, depth-aware macro lens. In performance mode use direct rendering.
const filmTarget=renderer.capabilities.isWebGL2&&renderer.extensions.has("EXT_color_buffer_float")?new T.WebGLRenderTarget(1,1,{
  depthTexture:new T.DepthTexture(1,1),type:T.HalfFloatType
}):null;
const film=new T.Scene(), screenCamera=new T.OrthographicCamera(-1,1,1,-1,0,1);
const lens=new T.ShaderMaterial({
  depthTest:false,depthWrite:false,
  uniforms:{
    image:{value:filmTarget?.texture},depth:{value:filmTarget?.depthTexture},
    near:{value:camera.near},far:{value:camera.far}, focal:{value:5},
    pixel:{value:new T.Vector2()}, intensity:{value:1}
  },
  vertexShader:`varying vec2 sampleUV;
    void main(){sampleUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`
    varying vec2 sampleUV;
    uniform sampler2D image,depth;
    uniform float near,far,focal,intensity;
    uniform vec2 pixel;
    void main(){
      float z=texture2D(depth,sampleUV).x;
      float distanceZ=near*far/(far-z*(far-near));
      float blur=smoothstep(1.35,7.5,distanceZ-focal)*intensity;
      vec3 color=texture2D(image,sampleUV).rgb;
      if(blur>.035){
        vec2 p=vec2(0.,1.);
        for(int i=1;i<=18;i++){
          p=mat2(-.7374,-.6755,.6755,-.7374)*p;
          vec2 offset=p*pixel*blur*sqrt(float(i)/18.);
          color+=texture2D(image,sampleUV+offset).rgb;
        }
        color/=19.;
      }
      vec2 border=sampleUV-.5;
      color*=1.04-.48*dot(border,border);
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});
film.add(new T.Mesh(new T.PlaneGeometry(2,2),lens));
function renderFrame(){
  skydome.position.copy(camera.position);
  if(rescue.enabled)rescue.update();
  else streetLife.update(elapsed,state);
  const floor=surfaceAt(state.x,state.y,state.z);
  contact.position.set(state.x-.22*Math.cos(state.heading),state.y-.22*Math.sin(state.heading),floor+.009);
  contact.rotation.z=state.heading;
  contact.material.opacity=.8/(1+Math.max(0,state.z-floor)*1.8);
  if(rain.visible){
    const stream=rain.geometry.attributes.position;
    const wind=Number(ui("wind").value);
    rain.position.set(state.x,state.y,state.z-3);
    droplets.forEach(([x,y,z],i)=>{
      const h=T.MathUtils.euclideanModulo(z-elapsed*16,15);
      const drift=y+wind*.024*(15-h);
      stream.setXYZ(i*2,x,drift,h);
      stream.setXYZ(i*2+1,x+.03,drift-.006*wind,h+.26);
    });
    stream.needsUpdate=true;
  }
  const quality=ui("quality").value;
  if(!filmTarget||quality==="low"){
    renderer.render(scene,camera);
    return;
  }
  const effect=ui("cam").value;
  lens.uniforms.intensity.value=effect==="macro"||effect==="orbit"?1:effect==="top"?0:.32;
  lens.uniforms.focal.value=camera.position.distanceTo(focus);
  const radius=Math.min(filmTarget.width,filmTarget.height)*.008;
  lens.uniforms.pixel.value.set(radius/filmTarget.width,radius/filmTarget.height);
  renderer.setRenderTarget(filmTarget);
  renderer.render(scene,camera);
  renderer.setRenderTarget(null);
  renderer.render(film,screenCamera);
}
