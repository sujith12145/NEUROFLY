const T=THREE, ui=id=>document.getElementById(id);
T.Object3D.DEFAULT_UP.set(0,0,1);
const scene=new T.Scene(), camera=new T.PerspectiveCamera(48,1,.055,520);
let renderer;
try { renderer=new T.WebGLRenderer({antialias:true,powerPreference:"high-performance"}); }
catch(error){ui("status").textContent="3D graphics could not start. Enable WebGL in your browser and reload.";throw error}
renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;
ui("viewport").append(renderer.domElement);
const loader=new T.TextureLoader();
function texture(key,x,y){
 const tex=loader.load(ASSETS[key]);tex.colorSpace=T.SRGBColorSpace;
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(x,y);tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return tex;
}
const sky=loader.load(ASSETS.sky,tex=>{tex.mapping=T.EquirectangularReflectionMapping;tex.colorSpace=T.SRGBColorSpace;scene.background=tex;scene.environment=tex;});
scene.background=new T.Color(0xadc4ca);scene.fog=new T.FogExp2(0xc6caca,.007);
const hemi=new T.HemisphereLight(0xfff4dd,0x57646b,1.6),sun=new T.DirectionalLight(0xffdea8,3.1);
scene.add(hemi,sun,sun.target);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
Object.assign(sun.shadow.camera,{left:-21,right:21,top:21,bottom:-21,near:.2,far:110});sun.shadow.normalBias=.016;
const mat=(color,other={})=>new T.MeshStandardMaterial({color,roughness:.74,...other});
const pavement=mat(0xc9c2ad,{map:texture("road",110,76)}),brick=mat(0xd3b8a5,{map:texture("brick",3,3)});
const ground=new T.Mesh(new T.PlaneGeometry(900,620),pavement);ground.receiveShadow=true;scene.add(ground);
let seed=6721;function rand(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
const concrete=mat(0xbeb8a8), trim=mat(0xb2aa96),paint=mat(0xe6cc8a), metal=mat(0x3e5356,{metalness:.6}), glass=mat(0x45636d,{metalness:.65,roughness:.24}), lit=mat(0xc7bfa6,{emissive:0x44321e}),black=mat(0x272c2d),leaf=mat(0x657248),bark=mat(0x625143);
const cube=new T.BoxGeometry(),ball=new T.IcosahedronGeometry(1,1), batches=new Map(),dummy=new T.Object3D();
const obstacles=[];
function item(g,m,x,y,z,sx,sy,sz,angle=0){
 if(!batches.has(m))batches.set(m,new Map());const list=batches.get(m);if(!list.has(g))list.set(g,[]);
 dummy.position.set(x,y,z);dummy.rotation.set(0,0,angle);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();list.get(g).push(dummy.matrix.clone());
}
const box=(m,...args)=>item(cube,m,...args);
for(let x=-92;x<96;x+=9){box(paint,x,0,.011,3.8,.13,.012)}
for(const side of [-1,1]){
 const y=side*15;
 box(concrete,0,side*17,.18,200,6,.36);
 for(let x=-96;x<100;x+=3){box(trim,x,y-.95*side,.19,2.94,.28,.38)}
 for(let x=-92;x<96;x+=14){
  const h=9+rand()*17,w=10+rand()*3,by=side*24;
  box(brick,x,by,h/2+.35,w,9,h);obstacles.push([x,by,w/2,4.5,h+.35]);
  box(trim,x,by,h+.45,w+.45,9.45,.45);
  for(let z=2.4;z<h-.3;z+=3.1){
   for(let j=-1;j<=1;j++){const xx=x+j*w*.29, face=by-side*4.54;box(metal,xx,face,z,2.6,.14,2.1);box(rand()>.65?lit:glass,xx,face-side*.09,z,2.34,.08,1.85);box(trim,xx,face-side*.15,z-1.06,2.9,.35,.14)}
  }
  box(metal,x,side*14.7,3.3,.13,.13,6.6);box(metal,x,side*14.1,6.5,.13,1.25,.13);box(lit,x,side*13.65,6.44,.6,.68,.19);
  const tx=x+4.7;box(bark,tx,side*17,1.7,.44,.44,3.4);
  for(let k=0;k<7;k++)item(ball,leaf,tx+(rand()-.5)*1.9,side*17+(rand()-.5)*1.5,3.7+rand()*1.6,1.35,1.48,1.55);
 }
}
const carPaint=[mat(0x984738),mat(0x577385),mat(0x989e90),mat(0x485454)];
for(let i=0;i<14;i++){
 const x=-84+i*13, y=i%2?10.8:-10.8;
 box(carPaint[i%4],x,y,.85,4.8,2.05,.83);box(glass,x-.2,y,1.51,2.5,1.8,.68);
 for(const dx of [-1.55,1.55])for(const dy of [-.99,.99])item(ball,black,x+dx,y+dy,.48,.49,.23,.49);
 obstacles.push([x,y,2.45,1.15,1.94]);
}
for(let k=0;k<220;k++){const x=(rand()-.5)*185,y=(rand()-.5)*25;item(ball,concrete,x,y,.016,.05+rand()*.12,.04+rand()*.1,.025,rand()*4)}
/*DISTRICTS*/
for(const [material,groups] of batches)for(const [geo,transforms] of groups){
 const mesh=new T.InstancedMesh(geo,material,transforms.length);transforms.forEach((v,i)=>mesh.setMatrixAt(i,v));mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh)
}
const fly=new T.Group();scene.add(fly);
const parts=ASSETS.anatomy.map(part=>{
 const geom=new T.BufferGeometry();geom.setAttribute("position",new T.Float32BufferAttribute(part.v,3));geom.setIndex(part.i);geom.computeVertexNormals();
 const eye=part.name.includes("Eye"), wing=part.name.endsWith("Wing"), abdomen=/^A\d/.test(part.name);
 const color=eye?0xa8270b:wing?0xcfcab1:abdomen?(part.name==="A3"||part.name==="A5"?0x593721:0x98632e):/Femur|Tibia|Tarsus/.test(part.name)?0x794422:0x8e602e;
 const surface=mat(color,{metalness:eye?.25:.08,roughness:eye?.29:.55,side:T.DoubleSide,transparent:wing,opacity:wing?.54:1,depthWrite:!wing});
 const mesh=new T.Mesh(geom,surface);mesh.castShadow=!wing;mesh.receiveShadow=true;fly.add(mesh);return mesh
});
function weather(){
 const i=ui("light").selectedIndex;sun.intensity=[3.1,.95,.8][i];hemi.intensity=[1.6,1.9,.9][i];
 sun.color.setHex([0xffdea8,0xe6eaf4,0xffab78][i]);hemi.color.setHex([0xfff4dd,0xd8e3ef,0x7e9ed8][i]);scene.backgroundIntensity=[.88,.65,.19][i];renderer.toneMappingExposure=[1,.93,.8][i];scene.fog.color.setHex([0xc6caca,0xaab5be,0x596575][i])
}
ui("light").onchange=weather;weather();
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()}
addEventListener("resize",resize);resize();

ui("quality").onchange=()=>{
 const high=ui("quality").value==="high", low=ui("quality").value==="low";
 renderer.setPixelRatio(low?.8:Math.min(devicePixelRatio,high?2:1.25));
 renderer.shadowMap.enabled=!low;
 sun.shadow.mapSize.set(high?2048:1024,high?2048:1024);
 if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}
 scene.traverse(object=>{if(object.material)object.material.needsUpdate=true});
 resize();
};
