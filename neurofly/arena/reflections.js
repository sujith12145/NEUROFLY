// A reflected-camera pass for the horizontal river, harbour and rainy street.
// Keep it out of survey images and never render a surface into its own sampler.
function makePlanarPass(){
  const mirror=new T.PerspectiveCamera(), direction=new T.Vector3(), eye=new T.Vector3();
  const vp=new T.Matrix4(), clip=new T.Plane(), corner=new T.Vector4(), p=new T.Vector4();
  const frustum=new T.Frustum(), viewProjection=new T.Matrix4(), up=new T.Vector3(0,0,1);
  const surfaces=[ground], strengths=[], waterBounds=cityFloors.filter(s=>s.water).map(s=>
    new T.Box3(new T.Vector3(s.x-s.hx,s.y-s.hy,0),new T.Vector3(s.x+s.hx,s.y+s.hy,s.height)));
  scene.traverse(obj=>{if(obj.material===pond)surfaces.push(obj)});
  const map={value:null},time={value:0},rainAmount={value:0};
  let buffer=null,river=null;
  function attach(material,kind){
    const power={value:0};
    strengths.push({kind,power});
    material.customProgramCacheKey=()=>'neurofly-mirror-'+kind;
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{nfMirror:map,nfVP:{value:vp},nfStrength:power,nfTime:time,nfRain:rainAmount});
      shader.vertexShader='varying vec3 nfWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        vec4 nfLocal = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          nfLocal = instanceMatrix * nfLocal;
        #endif
        nfWorld=(modelMatrix*nfLocal).xyz;
      `);
      shader.fragmentShader=`
        varying vec3 nfWorld;
        uniform sampler2D nfMirror;
        uniform mat4 nfVP;
        uniform float nfStrength,nfTime,nfRain;
        float nfHash(vec2 a){
          vec3 h=fract(a.xyx*vec3(.1031,.11369,.13787));
          h+=dot(h,h.yzx+19.19);
          return fract((h.x+h.y)*h.z);
        }
        float nfNoise(vec2 a){
          vec2 b=floor(a),f=fract(a); f=f*f*(3.-2.*f);
          return mix(mix(nfHash(b),nfHash(b+vec2(1.,0.)),f.x),
                     mix(nfHash(b+vec2(0.,1.)),nfHash(b+1.),f.x),f.y);
        }
        // Independent impact times and origins in each patch of standing water.
        vec2 nfRipple(vec2 xy){
          vec2 cell=floor(xy);
          float seed=nfHash(cell);
          float age=fract(nfTime*1.43+seed);
          vec2 d=fract(xy)-.5-.29*vec2(seed-.5,nfHash(cell+.8)-.5);
          float radius=length(d),dr=radius-.36*age;
          return d/(.01+radius)*sin(93.*dr)*exp(-abs(dr)*37.)*(1.-age)*
                 smoothstep(.03,.14,age)*(1.-smoothstep(.3,.36,radius));
        }
      `+shader.fragmentShader.replace('#include <opaque_fragment>',`
        if(nfStrength>.001){
          vec4 q=nfVP*vec4(nfWorld,1.);
          vec2 uv=.5+.5*q.xy/max(.0001,q.w);
          vec2 xy=nfWorld.xy;
          float edge=smoothstep(.0,.045,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
          float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
          vec2 shift=(normal.xy-nonPerturbedNormal.xy);
          float film=1.;
          ${kind==='road'?`
            float pool=nfNoise(xy*.51)*.57+nfNoise(xy*1.51)*.27+nfNoise(xy*4.87)*.16;
            film=.14+.86*smoothstep(.39,.65,pool);
            shift*=.011*(1.15-film);
          `:`
            shift*=.042;
            shift+=.006*vec2(sin(xy.y*6.+nfTime*1.3),cos(xy.x*3.-nfTime));
          `}
          if(nfRain>.01) shift+=.017*nfRain*(nfRipple(xy*1.55)+nfRipple(xy*2.68+.4));
          vec3 reflected=texture2D(nfMirror,uv+shift).rgb;
          float weight=nfStrength*edge*film*(.25+.75*pow(grazing,2.));
          outgoingLight=mix(outgoingLight,reflected,weight);
        }
        #include <opaque_fragment>
      `);
    };
    material.needsUpdate=true;
  }
  attach(pavement,'road');attach(pond,'pond');
  function disable(){
    for(const {power} of strengths)power.value=0;
  }
  function release(){
    disable();
    if(buffer){buffer.dispose();buffer=null;map.value=null}
  }
  function draw(t,quality){
    disable();
    if(!ui('reflect').checked)return;
    if(rescue.enabled&&!river){
      river=scene.getObjectByName('valleyRiver');
      if(river){surfaces.push(river);attach(river.material,'river')}
    }
    camera.updateMatrixWorld();
    const wet=rain.visible&&!rescue.enabled;
    if(!rescue.enabled&&!wet){
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      if(!waterBounds.some(box=>frustum.intersectsBox(box)))return;
    }
    // Road and water share one texture during rain. The harbour is 0.048 units above the street.
    const height=rescue.enabled?river?.position.z:wet?0:.048;
    if(height===undefined||camera.position.z<=height+.005)return;
    if(!buffer){
      buffer=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType});
      map.value=buffer.texture;
    }
    const ratio=quality==='high'?.55:.34;
    buffer.setSize(Math.max(1,Math.round(filmTarget.width*ratio)),Math.max(1,Math.round(filmTarget.height*ratio)));
    mirror.position.copy(camera.position);mirror.position.z=2*height-camera.position.z;
    camera.getWorldDirection(direction);direction.z*=-1;
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion);mirror.up.z*=-1;
    mirror.lookAt(eye.copy(mirror.position).add(direction));mirror.updateMatrixWorld();
    mirror.near=camera.near;mirror.far=camera.far;
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    // Use the surface as an oblique near plane, including off-axis camera offsets.
    clip.set(up,-height-.002).applyMatrix4(mirror.matrixWorldInverse);
    p.set(clip.normal.x,clip.normal.y,clip.normal.z,clip.constant);
    corner.set(Math.sign(p.x),Math.sign(p.y),1,1).applyMatrix4(camera.projectionMatrixInverse);
    const divisor=p.dot(corner);
    if(divisor<.0001)return;
    p.multiplyScalar(2/divisor);
    const e=mirror.projectionMatrix.elements;
    e[2]=p.x;e[6]=p.y;e[10]=p.z+1;e[14]=p.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    vp.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    const previous=renderer.getRenderTarget(),auto=renderer.shadowMap.autoUpdate;
    const visible=surfaces.map(obj=>obj.visible);
    try{
      for(const obj of surfaces)obj.visible=false;
      if(sun.shadow.map)renderer.shadowMap.autoUpdate=false;
      skydome.position.copy(mirror.position);
      renderer.setRenderTarget(buffer);renderer.render(scene,mirror);
    }finally{
      renderer.setRenderTarget(previous);renderer.shadowMap.autoUpdate=auto;
      skydome.position.copy(camera.position);
      surfaces.forEach((obj,i)=>obj.visible=visible[i]);
    }
    time.value=t;rainAmount.value=rain.visible?+ui('rainVisual').value/100:0;
    for(const {power,kind} of strengths)
      power.value=kind==='road'?(wet?.86:0):kind==='river'?(rescue.enabled?.83:0):rescue.enabled?0:.91;
  }
  return {draw,release,disable};
}
