// Decorations follow the flight state. The case travels with the moving fly,
// while the huts, delivery point and slide use course-local coordinates.
function createAidScene(course,scenery,fly){
  const station=new T.Group();
  station.name="Supply outpost";
  scenery.group.add(station);
  const orange=0xf46011,amber=0xff9131,ink=0x182830,metal=0xb8cacf,white=0xfff8e7;
  const shell=new T.MeshStandardMaterial({roughness:.49,metalness:.16});

  // Shared rounded edges catch highlights even at macro camera distances.
  const block=new T.BoxGeometry(1,1,1,3,3,3);
  const {position,normal}=block.attributes;
  const axis=new T.Vector3(),v=new T.Vector3();
  for(let i=0;i<position.count;i++){
    v.fromBufferAttribute(position,i);
    const outer=x=>Math.abs(x)>.4?Math.sign(x):0;
    axis.set(outer(v.x),outer(v.y),outer(v.z)).normalize();
    v.set(Math.sign(v.x),Math.sign(v.y),Math.sign(v.z)).multiplyScalar(.445).addScaledVector(axis,.055);
    position.setXYZ(i,v.x,v.y,v.z);
    normal.setXYZ(i,axis.x,axis.y,axis.z);
  }
  // One instanced draw per moving assembly, regardless of latch count.
  const pieces=[],temp=new T.Object3D();
  function piece(color,x,y,z,w,d,h,yaw=0){
    temp.position.set(x,y,z);temp.rotation.z=yaw;
    temp.scale.set(w,d,h);temp.updateMatrix();
    pieces.push([temp.matrix.clone(),new T.Color(color)]);
  }
  function build(parent,name,geometry=block,material=shell){
    const batch=new T.InstancedMesh(geometry,material,pieces.length);
    pieces.forEach(([m,c],i)=>{batch.setMatrixAt(i,m);batch.setColorAt(i,c)});
    pieces.length=0;
    batch.name=name;
    batch.castShadow=batch.receiveShadow=true;
    parent.add(batch);
    return batch;
  }

  // Keep the saddle narrow near the hinges and mount the case above the
  // swept wing envelope. Do not change the anatomical pose or leg clips.
  piece(ink,.115,0,1.60,.59,.33,.064);
  for(const sign of [-1,1]){
    piece(metal,.14,sign*.086,1.51,.36,.042,.142);
    piece(ink,.26,sign*.205,1.4,.074,.063,.36);
  }
  const saddle=build(fly,"Cargo harness");
  piece(ink,0,0,.028,.71,.57,.056);
  piece(orange,0,0,.143,.70,.56,.208);
  piece(ink,0,0,.242,.711,.569,.024);
  piece(amber,0,0,.285,.71,.57,.071);
  piece(orange,0,0,.322,.59,.51,.022);
  piece(white,0,0,.337,.22,.068,.012);
  piece(white,0,0,.337,.068,.22,.012);
  for(const sign of [-1,1]){
    const x=sign*.234;
    piece(ink,x,0,.335,.064,.59,.026);
    for(const side of [-1,1]){
      piece(ink,x,side*.284,.166,.064,.028,.326);
      piece(metal,x,side*.301,.215,.082,.014,.075);
      piece(ink,x,side*.31,.215,.047,.011,.041);
    }
    for(const width of [.065,.19]){
      piece(white,0,sign*.283,.141,width,.012,.255-width);
      piece(white,sign*.35,0,.141,.012,width,.255-width);
    }
    for(const y of [-.2,.2])piece(ink,sign*.348,y,.19,.036,.054,.245);
  }
  const kit=build(fly,"Relief kit");
  saddle.visible=kit.visible=station.visible=false;

  // Recess supplies into the existing eastern hut collision envelopes.
  for(const hut of course.obstacles){
    if(hut.kind!=="hut"||hut.x<0)continue;
    const {x,y,r,height}=hut,dir=Math.sign(course.target.x-x)||1;
    const face=x+dir*r*.74,signZ=course.ground(x,y)+height*.755;
    piece(ink,face,y,signZ,.11,1.58,.79);
    piece(0x176b69,face+dir*.067,y,signZ,.04,1.48,.69);
    for(const w of [.165,.51])piece(white,face+dir*.094,y,signZ,.024,w,.675-w);
    const cx=x+dir*r*.81;
    for(const side of [-1,1]){
      const cy=y+side*.93,base=course.ground(cx,cy);
      piece(ink,cx,cy,base,.60,.78,.19);
      for(let i=0;i<(side>0?2:1);i++){
        const z=base+.3+.425*i;
        piece(i?amber:orange,cx,cy,z,.58,.74,.39);
        piece(ink,cx,cy,z+.1,.59,.75,.035);
        for(const d of [-.22,.22])piece(ink,cx,cy+d,z,.61,.065,.42);
        for(const w of [.08,.25])piece(white,cx+dir*.29,cy,z-.034,.022,w,.33-w);
      }
    }
  }
  if(pieces.length)build(station,"Outpost supplies");

  // Fresh ochre fracture planes contrast with the older grey river rocks.
  // Each shard fits a unit disk and reaches at most one unit above its base.
  let seed=947;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const stone=new T.IcosahedronGeometry(1,1),vertices=stone.attributes.position;
  const colors=[];
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
    const r=.91+.09*Math.sin(x*9+y*3+z*7);
    vertices.setXYZ(i,x*r,y*r,Math.min(1,.38+.78*z+.18*x-.1*y));
    if(i%3===0)v.setScalar(.63+.37*random());
    const shade=.52+.48*Math.max(0,vertices.getZ(i));
    colors.push(v.x*shade,v.y*shade,v.z*shade);
  }
  stone.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  stone.computeVertexNormals();
  piece(0xb96035,0,0,0,.74,.68,1,.42);
  for(let i=0;i<49;i++){
    const a=i*2.4,d=i<6?.54:.73+.20*random(),size=1-d;
    piece([0xb3552b,0xe08b49,0x93472b,0x99543a][i%4],
      d*Math.cos(a),d*Math.sin(a),0,size,size*(.6+.4*random()),size*(.7+.95*random()),a);
  }
  const slide=build(station,"Fresh rockfall",stone,new T.MeshStandardMaterial({vertexColors:true,roughness:.94}));

  const plume=new T.BufferGeometry();
  const drift=Array.from({length:68},()=>[random()*Math.PI*2,random(),random()]);
  const particles=new T.BufferAttribute(new Float32Array(3*drift.length),3);
  plume.setAttribute("position",particles);
  const puff=paintedTexture(64,64,ctx=>{
    const fade=ctx.createRadialGradient(32,32,0,32,32,32);
    fade.addColorStop(0,"#fff");fade.addColorStop(1,"rgba(255,255,255,0)");
    ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
  });
  const dust=new T.Points(plume,new T.PointsMaterial({
    map:puff,color:0xf5bf8d,transparent:true,depthWrite:false
  }));
  dust.frustumCulled=false;
  station.add(dust);

  return {update(s,enabled,time){
    station.visible=Boolean(enabled&&s);
    const carried=station.visible&&s.payload==="onboard";
    const delivered=station.visible&&s.payload==="delivered"&&s.droppedAt;
    saddle.visible=carried;
    kit.visible=Boolean(carried||delivered);
    if(!station.visible)return;
    const parent=delivered?station:fly;
    if(kit.parent!==parent)parent.add(kit);
    if(delivered){
      const x=delivered.x+2.4,y=delivered.y;
      kit.position.set(x,y,course.ground(x,y)+.014);
      kit.rotation.z=.16;
    }else{
      kit.position.set(.124,0,1.632);
      kit.rotation.z=0;
    }
    const o=s.hazard;
    slide.visible=Boolean(o);
    const age=o?(s.t??time)-o.time_s:Infinity;
    dust.visible=age>=0&&age<2.6;
    if(!o)return;
    slide.position.set(o.x,o.y,course.ground(o.x,o.y));
    slide.scale.set(o.r,o.r,o.height);
    if(!dust.visible)return;
    dust.position.copy(slide.position);
    dust.material.opacity=.6*(1-age/2.6)**2;
    dust.material.size=o.r*(.72+age*.53);
    drift.forEach(([a,r,h],i)=>{
      const distance=o.r*(.62+.28*r+age*.43*r);
      particles.setXYZ(i,distance*Math.cos(a)+age*.8,distance*Math.sin(a),.35+h*(1.2+age*2.45));
    });
    particles.needsUpdate=true;
  }};
}
