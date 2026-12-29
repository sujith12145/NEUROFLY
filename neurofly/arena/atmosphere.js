// All postprocessing operates on linear HDR radiance. Tone map once at the end.
function makeAtmosphere(target){
  const passScene=new T.Scene(), ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),null);
  quad.frustumCulled=false;passScene.add(quad);
  const shader=(params,body)=>new T.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:Object.fromEntries(Object.entries(params).map(([k,value])=>[k,{value}])),
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'varying vec2 st;\n'+body
  });
  function draw(pass,out){
    quad.material=pass;
    renderer.setRenderTarget(out);renderer.render(passScene,ortho);
  }
  const buffer=()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
  const small=buffer(),temp=buffer(),wide=buffer(),wideTemp=buffer(),mist=buffer();
  function size(out,div){
    out.setSize(Math.max(1,Math.ceil(target.width/div)),Math.max(1,Math.ceil(target.height/div)));
  }
  // Bright-pass with a soft knee. Take several subpixel samples to catch thin lamps.
  const bright=shader({image:target.texture,px:new T.Vector2()},`
    uniform sampler2D image;uniform vec2 px;
    vec3 highlight(vec2 xy){
      vec3 rgb=texture2D(image,xy).rgb;
      float peak=max(rgb.r,max(rgb.g,rgb.b));
      return min(rgb,vec3(8.))*smoothstep(1.02,2.05,peak);
    }
    void main(){
      vec2 d=px*vec2(1.,-1.);
      gl_FragColor=vec4(.25*(highlight(st-px)+highlight(st+px)+highlight(st-d)+highlight(st+d)),1.);
    }`);
  const gaussian=shader({image:null,delta:new T.Vector2()},`
    uniform sampler2D image;uniform vec2 delta;
    void main(){
      vec2 a=delta*1.384615,b=delta*3.230769;
      gl_FragColor=.227027*texture2D(image,st)+
          .316216*(texture2D(image,st-a)+texture2D(image,st+a))+
          .070270*(texture2D(image,st-b)+texture2D(image,st+b));
    }`);
  function blur(from,to,dx,dy){
    gaussian.uniforms.image.value=from.texture;
    gaussian.uniforms.delta.value.set(dx/to.width,dy/to.height);draw(gaussian,to);
  }
  // Smooth tileable density field. Sampling shifted slices varies the density with height.
  let seed=19223;
  const field=new T.DataTexture(Uint8Array.from({length:128*128},()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24;
  }),128,128,T.RedFormat);
  field.wrapS=field.wrapT=T.RepeatWrapping;
  field.minFilter=field.magFilter=T.LinearFilter;field.needsUpdate=true;
  const range=`
    uniform sampler2D depthMap;
    uniform vec2 planes;
    float viewZ(vec2 uv){
      float z=texture2D(depthMap,uv).r;
      return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
    }`;
  // March to the first opaque fragment. Store the path-averaged density rather
  // than opacity so the final full-resolution depth keeps silhouettes sharp.
  const volume=shader({depthMap:target.depthTexture,planes:new T.Vector2(camera.near,camera.far),
    noiseMap:field,eye:camera.position,orientation:camera.matrixWorld,projectionInv:camera.projectionMatrixInverse,
    drift:new T.Vector2(),samples:8,keyDir:new T.Vector3()},range+`
    uniform sampler2D noiseMap;uniform vec3 eye,keyDir;
    uniform mat4 orientation,projectionInv;uniform int samples;uniform vec2 drift;
    float field(vec3 pos){
      vec2 q=pos.xy+floor(pos.z)*vec2(37.,17.);
      float a=fract(pos.z);a=a*a*(3.-2.*a);
      return mix(texture2D(noiseMap,q/128.).r,texture2D(noiseMap,(q+vec2(37.,17.))/128.).r,a);
    }
    void main(){
      vec4 farRay=projectionInv*vec4(st*2.-1.,1.,1.);
      vec3 way=mat3(orientation)*(farRay.xyz/-farRay.z);
      float reach=min(110.,viewZ(st)*length(way));
      vec3 ray=normalize(way);
      float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
      float density=0.;
      for(int i=0;i<14;i++){
        if(i>=samples)break;
        float d=reach*(float(i)+.15+.7*jitter)/float(samples);
        vec3 pos=eye+d*ray;
        vec3 cell=vec3(pos.xy*.12+drift,pos.z*.19);
        float localMist=.71*field(cell)+.29*field(cell*2.52+1.3);
        density+=(.17+1.36*exp(-.105*max(0.,pos.z)))*(.37+1.21*localMist);
      }
      float shine=pow(max(dot(ray,keyDir),0.),6.);
      gl_FragColor=vec4(density/float(samples),shine,length(way),1.);
    }`);
  const lens=shader({image:target.texture,depthMap:target.depthTexture,planes:new T.Vector2(camera.near,camera.far),
    fogMap:null,nearGlow:null,farGlow:null,tint:scene.fog.color,sunColor:sun.color,
    haze:0,bloom:0,focal:5,pixel:new T.Vector2(),intensity:1,grade:1},range+`
    uniform sampler2D image,fogMap,nearGlow,farGlow;
    uniform vec3 tint,sunColor;
    uniform float haze,bloom,focal,intensity,grade;uniform vec2 pixel;
    void main(){
      float z=viewZ(st);
      float blur=smoothstep(1.55,11.,z-focal)*intensity;
      vec3 col=texture2D(image,st).rgb;
      if(blur>.045){
        vec2 p=vec2(0.,1.);
        for(int i=1;i<=12;i++){
          p=mat2(-.7374,-.6755,.6755,-.7374)*p;
          col+=texture2D(image,st+p*pixel*blur*sqrt(float(i)/12.)).rgb;
        }
        col/=13.;
      }
      if(haze>0.){
        vec3 fog=texture2D(fogMap,st).rgb;
        float optical=haze*fog.x*min(110.,max(0.,z*fog.z-4.5));
        float amount=1.-exp(-optical);
        col=mix(col,tint*(.91+.45*fog.y*sunColor),amount);
      }
      if(bloom>0.) col+=bloom*(.68*texture2D(nearGlow,st).rgb+.53*texture2D(farGlow,st).rgb);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      if(grade>0.){
        vec3 rgb=gl_FragColor.rgb;
        float l=dot(rgb,vec3(.2126,.7152,.0722));
        rgb=mix(vec3(l),rgb,1.+grade*.11);
        vec3 split=mix(vec3(-.024,.026,.064),vec3(.073,.018,-.043),smoothstep(.19,.86,l));
        rgb+=split*grade*(.19+l*(1.-l)*2.3);
        rgb=(rgb-.4)*(1.+grade*.035)+.4;
        rgb*=1.+grade*(.04-.38*dot(st-.5,st-.5));
        gl_FragColor.rgb=max(vec3(0.),rgb);
      }
      #include <colorspace_fragment>
    }`);
  function release(){
    for(const out of [small,temp,wide,wideTemp,mist])out.dispose();
    lens.uniforms.nearGlow.value=lens.uniforms.farGlow.value=lens.uniforms.fogMap.value=null;
  }
  function compose(t,quality,density,focusDistance){
    const high=quality==='high',level=+ui('bloom').value/100;
    const u=lens.uniforms;
    if(level>0){
      size(small,high?2:3);size(temp,high?2:3);size(wide,high?6:9);size(wideTemp,high?6:9);
      bright.uniforms.px.value.set(.25/small.width,.25/small.height);
      draw(bright,small);blur(small,temp,1.28,0);blur(temp,small,0,1.28);
      blur(small,wideTemp,1.54,0);blur(wideTemp,wide,0,1.54);
      u.nearGlow.value=small.texture;u.farGlow.value=wide.texture;
    }
    if(density>0){
      size(mist,high?2:3);
      volume.uniforms.samples.value=high?14:8;
      volume.uniforms.keyDir.value.subVectors(sun.position,sun.target.position).normalize();
      volume.uniforms.drift.value.set(t*.02,t*(.035+.009*Number(ui('wind').value)));
      draw(volume,mist);u.fogMap.value=mist.texture;
    }
    u.haze.value=density;u.bloom.value=level*(ui('light').selectedIndex>=2?.52:.25);
    u.grade.value={cinema:1,natural:.29,off:0}[ui('grade').value];
    const cam=ui('cam').value;
    u.intensity.value=tour.active||cam==='top'?0:cam==='macro'||cam==='orbit'?1:.31;
    u.focal.value=focusDistance;
    const radius=Math.min(target.width,target.height)*.005;
    u.pixel.value.set(radius/target.width,radius/target.height);
    draw(lens,null);
  }
  return {compose,release};
}
