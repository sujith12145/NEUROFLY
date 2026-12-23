// Presentation only. Chassis pose, rotor angles, power, health and release
// state are taken from the flight model. The first arm points along +X.
function createDroneScene(scene){
  const group=new T.Group(),craft=new T.Group(),cargo=new T.Group();
  group.name="Relief multirotor";group.visible=false;
  scene.add(group);group.add(craft);craft.add(cargo);
  const pivot=.69,armLength=1.075,propZ=1.02;
  craft.position.z=-pivot;
  const ink=0x19252e,carbon=0x2f414c,alloy=0x8198a6,ivory=0xe5ecdd;
  const orange=0xff6618,gold=0xffa31b,teal=0x087677,lens=0x15649d;
  const shell=new T.MeshStandardMaterial({roughness:.42,metalness:.25});
  const metal=new T.MeshStandardMaterial({roughness:.32,metalness:.51});
  const light=new T.MeshBasicMaterial();
  const box=new T.BoxGeometry(),drum=new T.CylinderGeometry(.5,.5,1,16).rotateX(Math.PI/2);
  const soft=new T.BoxGeometry(1,1,1,3,3,3);
  const v=new T.Vector3(),n=new T.Vector3();
  const edge=x=>Math.abs(x)>.4?Math.sign(x):0;
  // Project the edge subdivisions onto a rounded cuboid.
  for(let i=0;i<soft.attributes.position.count;i++){
    v.fromBufferAttribute(soft.attributes.position,i);
    n.set(edge(v.x),edge(v.y),edge(v.z)).normalize();
    v.set(Math.sign(v.x),Math.sign(v.y),Math.sign(v.z)).multiplyScalar(.396).addScaledVector(n,.104);
    soft.attributes.position.setXYZ(i,v.x,v.y,v.z);
    soft.attributes.normal.setXYZ(i,n.x,n.y,n.z);
  }
  // Bake fixed components into colour-instanced groups at construction.
  const temp=new T.Object3D(),batches=new Map(),radial=new T.Matrix4();
  function part(shape,color,x,y,z,w,d,h,pitch=0,roll=0){
    if(!batches.has(shape))batches.set(shape,[]);
    temp.position.set(x,y,z);temp.scale.set(w,d,h);
    temp.rotation.set(roll,pitch,0,"ZYX");temp.updateMatrix();
    batches.get(shape).push([temp.matrix.clone().premultiply(radial),new T.Color(color)]);
  }
  function finish(parent,name){
    for(const [geometry,instances] of batches){
      const mesh=new T.InstancedMesh(geometry,geometry===drum?metal:shell,instances.length);
      mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
      instances.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)});
      parent.add(mesh);
    }
    batches.clear();
  }
  // Rigid skids, dampers and struts. The rubber feet touch local z=0.
  for(const side of [-1,1]){
    part(drum,carbon,0,.485*side,.051,.063,.063,1.02,Math.PI/2);
    for(const end of [-1,1]){
      part(soft,ink,end*.365,side*.485,.038,.16,.089,.076);
      part(drum,alloy,end*.557,side*.485,.079,.056,.056,.13,end*1.04);
      part(drum,orange,end*.605,side*.485,.109,.064,.064,.036,end*1.04);
      part(drum,ink,end*.327,side*.38,.324,.056,.056,.583,0,side*.38);
      part(drum,alloy,end*.327,side*.453,.143,.073,.073,.135,0,side*.38);
      part(soft,carbon,end*.327,side*.283,.544,.102,.11,.103);
    }
  }
  // Composite fuselage, sealed battery lid, vent slots and raised markings.
  part(soft,ink,0,0,.633,.93,.753,.207);
  part(soft,orange,0,0,.73,.963,.783,.078);
  part(soft,carbon,0,0,.791,.99,.806,.123);
  part(soft,ivory,0,0,.865,.942,.787,.127);
  part(soft,teal,-.018,0,.94,.51,.488,.045);
  for(const w of [.097,.313])part(box,ivory,-.018,0,.966,w,.41-w,.01);
  for(const side of [-1,1]){
    part(soft,orange,.015,side*.326,.924,.751,.051,.024);
    for(let i=-2;i<=2;i++)part(box,ink,side*.336,i*.074,.93,.105,.033,.011);
    for(const end of [-1,1])part(drum,alloy,side*.212,end*.201,.964,.029,.029,.012);
    part(soft,ink,-.498,side*.25,.812,.034,.153,.073);
    part(soft,side>0?0x56ffca:gold,-.52,side*.25,.814,.023,.122,.045);
  }
  // Forward-facing sensor barrel with concentric glass and retaining rings.
  part(soft,ink,.471,0,.572,.192,.288,.239);
  for(const [x,r,c] of [[.568,.2,alloy],[.59,.168,ink],[.612,.126,lens],[.622,.073,0x071525]]){
    part(drum,c,x,0,.574,r,r,.035,Math.PI/2);
  }
  part(drum,0xc7fff9,.642,-.019,.593,.021,.021,.006,Math.PI/2);
  finish(craft,"Airframe");

  // The detachable underbody case uses the outpost's orange/white markings.
  part(soft,orange,-.028,0,.328,.687,.544,.334);
  part(soft,ink,-.028,0,.43,.697,.55,.031);
  part(soft,gold,-.028,0,.49,.704,.564,.097);
  for(const sign of [-1,1]){
    const x=-.028+sign*.23;
    part(soft,ink,x,0,.347,.059,.578,.39);
    for(const side of [-1,1])part(soft,alloy,x,side*.291,.404,.088,.024,.073);
    for(const w of [.063,.185]){
      part(box,ivory,-.028,sign*.273,.306,w,.01,.248-w);
      part(box,ivory,-.028+sign*.344,0,.306,.01,w,.248-w);
    }
  }
  finish(cargo,"Supply case");

  function buildArms(count){
    const frame=new T.Group();
    for(let i=0;i<count;i++){
      radial.makeRotationZ(i*2*Math.PI/count);
      part(drum,carbon,.728,0,.758,.118,.118,.69,Math.PI/2);
      part(soft,ink,.533,0,.76,.207,.179,.167);
      part(soft,orange,.602,0,.762,.048,.185,.17);
      part(soft,alloy,.799,0,.813,.31,.039,.017);
      part(soft,ink,.977,0,.757,.207,.176,.142);
      part(drum,ink,armLength,0,.727,.221,.221,.109);
      part(drum,alloy,armLength,0,.802,.254,.254,.086);
      part(drum,carbon,armLength,0,.89,.232,.232,.108);
      part(drum,ink,armLength,0,.941,.253,.253,.035);
      part(drum,alloy,armLength,0,.986,.111,.111,.101);
      part(drum,ink,armLength,0,1.045,.134,.134,.078);
      for(let k=0;k<8;k++){
        const a=k*Math.PI/4;
        part(drum,0xce7c42,armLength+.104*Math.cos(a),.104*Math.sin(a),.896,.034,.034,.073);
      }
    }
    radial.identity();
    finish(frame,count+" rotor layout");craft.add(frame);
    return frame;
  }

  // Swept, twisted blade sections with high-visibility tip bands. Both
  // blade halves share the same physical shaft angle on every frame.
  const blades=new T.BufferGeometry(),pos=[],colors=[],faces=[];
  for(const sign of [-1,1]){
    for(const [r,chord,sweep,tint] of [[.035,.04,0,ink],[.125,.082,.004,carbon],
      [.27,.072,.013,carbon],[.397,.062,.021,ink],[.401,.062,.021,ivory],
      [.437,.053,.025,ivory],[.441,.053,.025,orange],[.475,.026,.033,gold]]){
      const j=pos.length/3,c=new T.Color(tint);
      for(const t of [-.5,0,.5]){
        pos.push(sign*r,sign*(sweep+t*chord),t*chord*(.4-.6*r)+(t===0?.006:0));
        colors.push(c.r,c.g,c.b);
      }
      if(r>.035)for(const a of [j,j+1])faces.push(a-3,a,a+1,a-3,a+1,a-2);
    }
  }
  blades.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  blades.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  blades.setIndex(faces);blades.computeVertexNormals();
  const propellers=new T.InstancedMesh(blades,new T.MeshStandardMaterial({
    vertexColors:true,roughness:.46,side:T.DoubleSide
  }),6);
  propellers.name="Rotor blades";
  const indicators=new T.InstancedMesh(new T.CylinderGeometry(.13,.13,.048,20).rotateX(Math.PI/2),light,6);
  const faults=new T.InstancedMesh(new T.TorusGeometry(.478,.014,6,48),new T.MeshBasicMaterial({color:0xff351e}),6);
  faults.name="Degraded rotors";
  const arc=new T.RingGeometry(.108,.475,48);
  const blur=new T.InstancedBufferAttribute(new Float32Array(6*4),4).setUsage(T.DynamicDrawUsage);
  arc.setAttribute("color",blur);
  const discs=new T.InstancedMesh(arc,new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,vertexColors:true,forceSinglePass:true
  }),6);
  const layouts={},world=new T.Matrix4(),lamp=new T.Color();
  for(const mesh of [propellers,indicators,faults,discs]){
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    craft.add(mesh);
  }
  let active;
  return {group,update(s,enabled,time){
    const count=s?.rotors?.length;
    group.visible=!!enabled&&(count===4||count===6);
    if(!group.visible)return;
    if(active!==count){
      if(active)layouts[active].visible=false;
      layouts[count]??=buildArms(count);
      layouts[count].visible=true;active=count;
    }
    group.position.set(s.x,s.y,s.z+pivot);
    group.rotation.set(s.bank||0,s.pitch||0,s.heading,"ZYX");
    cargo.visible=s.payload==="onboard";
    propellers.count=indicators.count=discs.count=count;
    faults.count=0;
    s.rotors.forEach(({power,health,angle},i)=>{
      const a=i*2*Math.PI/count,x=armLength*Math.cos(a),y=armLength*Math.sin(a);
      propellers.setMatrixAt(i,world.makeRotationZ(angle).setPosition(x,y,propZ));
      indicators.setMatrixAt(i,world.makeTranslation(x,y,.829));
      const damaged=health<1;
      lamp.setHex(damaged?0xff2510:i===0?0xe0ffff:0x30ffc2);
      indicators.setColorAt(i,lamp.multiplyScalar(damaged?1.55:.25+power));
      discs.setMatrixAt(i,world.makeTranslation(x,y,propZ-.003));
      blur.setXYZW(i,damaged ? 1 : .12,damaged ? .055 : .18,damaged ? .025 : .24,.37*Math.sqrt(power));
      if(damaged)faults.setMatrixAt(faults.count++,world.makeTranslation(x,y,propZ));
    });
    for(const mesh of [propellers,indicators,faults,discs])mesh.instanceMatrix.needsUpdate=true;
    indicators.instanceColor.needsUpdate=blur.needsUpdate=true;
  }};
}
