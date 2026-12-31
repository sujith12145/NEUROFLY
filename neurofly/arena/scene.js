const T=THREE, ui=id=>document.getElementById(id);
T.Object3D.DEFAULT_UP.set(0,0,1);
const scene=new T.Scene(), camera=new T.PerspectiveCamera(48,1,.055,520);
let renderer;
try { renderer=new T.WebGLRenderer({antialias:true,powerPreference:"high-performance"}); }
catch(error){ui("status").textContent="3D graphics could not start. Enable WebGL in your browser and reload.";throw error}
renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;
ui("viewport").append(renderer.domElement);
const loader=new T.TextureLoader(new T.LoadingManager());
function texture(key,x,y){
 const tex=loader.load(ASSETS[key]);tex.colorSpace=T.SRGBColorSpace;
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(x,y);tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return tex;
}
const sky=loader.load(ASSETS.sky,tex=>{tex.mapping=T.EquirectangularReflectionMapping;tex.colorSpace=T.SRGBColorSpace;scene.environment=tex;});
scene.background=new T.Color(0xadc4ca);scene.fog=new T.FogExp2(0xc6caca,.007);
const hemi=new T.HemisphereLight(0xfff4dd,0x57646b,1.6),sun=new T.DirectionalLight(0xffdea8,3.1);
scene.add(hemi,sun,sun.target);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:.2,far:110});sun.shadow.normalBias=.008;
sun.shadow.camera.updateProjectionMatrix();
const mat=(color,other={})=>new T.MeshStandardMaterial({color,roughness:.74,...other});
const asphalt=texture("road",98,68);
const pavement=mat(0x9faab0,{map:asphalt,bumpMap:asphalt,bumpScale:.042}),brick=mat(0xd3b8a5,{map:texture("brick",3,3)});
const ground=new T.Mesh(new T.PlaneGeometry(900,620),pavement);ground.receiveShadow=true;scene.add(ground);
let seed=6721;function rand(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
const concrete=mat(0xbeb8a8), trim=mat(0xb2aa96),paint=mat(0xe6cc8a), metal=mat(0x3e5356,{metalness:.6}), glass=mat(0x45636d,{metalness:.65,roughness:.24}), lit=mat(0xc7bfa6,{emissive:0x44321e}),black=mat(0x272c2d),leaf=mat(0x657248),bark=mat(0x625143);
const cube=new T.BoxGeometry(),ball=new T.IcosahedronGeometry(1,1), batches=new Map(),dummy=new T.Object3D();
// Bounds are [x, y, halfWidth, halfDepth, top, optionalBottom] in mm.
// Walkable steps use the same box dimensions for rendering and foot support.
const obstacles=[],cityFloors=[];
function item(g,m,x,y,z,sx,sy,sz,angle=0){
 if(!batches.has(m))batches.set(m,new Map());const list=batches.get(m);if(!list.has(g))list.set(g,[]);
 dummy.position.set(x,y,z);dummy.rotation.set(0,0,angle);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();list.get(g).push(dummy.matrix.clone());
}
const box=(m,...args)=>item(cube,m,...args);
function floorBox(m,x,y,width,depth,height,water=false){
 box(m,x,y,height/2,width,depth,height);
 cityFloors.push({x,y,hx:width/2,hy:depth/2,height,water});
}
for(let x=-92;x<96;x+=9){box(paint,x,0,.011,3.8,.13,.012)}
for(const side of [-1,1]){
 const y=side*15;
 floorBox(concrete,0,side*17,200,6,.36);
 for(let x=-96;x<100;x+=3){box(trim,x,y-.95*side,.19,2.94,.28,.38)}
 for(let x=-92;x<96;x+=14){
  const h=9+rand()*17,w=10+rand()*3,by=side*24;
  box(brick,x,by,h/2+.35,w,9,h);obstacles.push([x,by,w/2+.225,4.725,h+.675]);
  box(trim,x,by,h+.45,w+.45,9.45,.45);
  // Storefront and projecting awning built in detail.js.
  obstacles.push([x,side*19.3,4.83,.34,3.87],[x,side*18.42,4.96,.88,3.51,3.10]);
  for(let z=2.4;z<h-.3;z+=3.1){
   for(let j=-1;j<=1;j++){const xx=x+j*w*.29, face=by-side*4.54;box(metal,xx,face,z,2.6,.14,2.1);box(rand()>.65?lit:glass,xx,face-side*.09,z,2.34,.08,1.85);box(trim,xx,face-side*.15,z-1.06,2.9,.35,.14)}
  }
  box(metal,x,side*14.7,3.3,.13,.13,6.6);box(metal,x,side*14.1,6.5,.13,1.25,.13);box(lit,x,side*13.65,6.44,.6,.68,.19);
  obstacles.push([x,side*14.7,.065,.065,6.6],[x,side*14.05,.30,.74,6.57,6.34]);
  const tx=x+4.7;box(bark,tx,side*17,1.7,.44,.44,3.4);
  obstacles.push([tx,side*17,.22,.22,3.4],[tx,side*17,1.93,1.82,7.2,2.25]);
  for(let k=0;k<7;k++)item(ball,leaf,tx+(rand()-.5)*1.9,side*17+(rand()-.5)*1.5,3.7+rand()*1.6,1.35,1.48,1.55);
 }
}
const carPaint=[mat(0x984738),mat(0x577385),mat(0x989e90),mat(0x485454)];
/*MATERIALS*/
// Street life renders the parked and moving fleet from the same wheel geometry.
scene.userData.parking=[];
for(let i=0;i<14;i++){
 const x=-84+i*13, y=i%2?10.8:-10.8;
 const parkingSpace=[x,y,2.45,1.15,1.94];
 obstacles.push(parkingSpace);scene.userData.parking.push(parkingSpace);
}
for(let k=0;k<220;k++){const x=(rand()-.5)*185,y=(rand()-.5)*25;item(ball,concrete,x,y,.016,.05+rand()*.12,.04+rand()*.1,.025,rand()*4)}
/*LANDMARKS*/
/*DISTRICTS*/
/*DETAIL*/
buildLandmarks();
for(const [material,groups] of batches)for(const [geo,transforms] of groups){
 const mesh=new T.InstancedMesh(geo,material,transforms.length);
 transforms.forEach((v,i)=>mesh.setMatrixAt(i,v));
 mesh.castShadow=true;
 mesh.receiveShadow=true;
 scene.add(mesh);
}
batches.clear();
const fly=new T.Group();scene.add(fly);
const parts=ASSETS.anatomy.map(createPart);
/*OPTICS*/
function resize(){
 renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
 if(filmTarget)filmTarget.setSize(renderer.domElement.width,renderer.domElement.height);
}
addEventListener("resize",resize);resize();

ui("quality").onchange=()=>{
 const high=ui("quality").value==="high", low=ui("quality").value==="low";
 renderer.setPixelRatio(low?.8:high?Math.max(1.25,Math.min(devicePixelRatio,2)):Math.min(devicePixelRatio,1.25));
 streetLife.setQuality(ui("quality").value);
 renderer.shadowMap.enabled=!low;
 sun.shadow.mapSize.set(high?2048:1024,high?2048:1024);
 if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}
 scene.traverse(object=>{if(object.material)object.material.needsUpdate=true});
 updateEffects();
 resize();
};
