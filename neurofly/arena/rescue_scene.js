// All geometry is local to the rescue course. The playable mesh samples the
// same height function and obstacle list as the flight integrator.
function createRescueScene(course,world=scene){
  const {halfX,halfY,start,target,ground,obstacles,water}=course;
  const group=new T.Group();
  group.name="Rescue valley";
  group.position.x=course.originX;
  world.add(group);
  const tau=2*Math.PI;
  let seed=52137;
  // Keep scenery independent of the city, navigation and fault RNGs.
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const {lerp,smoothstep,clamp}=T.MathUtils;
  const field=Float32Array.from({length:256*256},random);
  function noise(x,y,period=256){
    const a=Math.floor(x),b=Math.floor(y),mask=period-1;
    const u=smoothstep(x-a,0,1),v=smoothstep(y-b,0,1);
    const at=(i,j)=>field[(i&mask)+256*(j&mask)];
    return lerp(lerp(at(a,b),at(a+1,b),u),lerp(at(a,b+1),at(a+1,b+1),u),v);
  }
  function material(params={}){
    return new T.MeshStandardMaterial({roughness:.88,envMapIntensity:.35,...params});
  }
  function mesh(geometry,surface){
    const item=new T.Mesh(geometry,surface);
    item.receiveShadow=true;
    group.add(item);
    return item;
  }
  // A single colour-instanced draw per geometry, including the cabin trims.
  const instances=new Map(),transform=new T.Object3D();
  function scatter(geometry,surface,color,x,y,z,w,d,h,yaw=0,pitch=0){
    if(!instances.has(geometry))instances.set(geometry,{surface,items:[]});
    transform.rotation.set(pitch,0,yaw,"ZYX");
    transform.position.set(x,y,z);
    transform.scale.set(w,d,h);
    transform.updateMatrix();
    instances.get(geometry).items.push([transform.matrix.clone(),new T.Color(color)]);
  }
  // Tileable microrelief for gravel and fractured rock. A second, stretched
  // copy travels downstream so near and far water pick up changing highlights.
  const fine=256,bytes=new Uint8Array(fine*fine*4);
  for(let y=0;y<fine;y++)for(let x=0;x<fine;x++){
    const n=p=>noise(x*p/fine,y*p/fine,p);
    const value=clamp(120+70*n(8)+47*n(32)+59*n(64)+65*(random()-.5),0,255);
    bytes.set([value,value,value,255],4*(x+fine*y));
  }
  // Linear data textures, generated once when opening the valley. Use wrapped
  // height derivatives to keep the normal map continuous at the tile edges.
  function tile(data){
    const map=new T.DataTexture(data,fine,fine);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.generateMipmaps=true;map.magFilter=T.LinearFilter;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    map.needsUpdate=true;
    return map;
  }
  const grit=tile(bytes);
  function relief(profile,strength){
    const height=new Float32Array(fine*fine);
    const albedo=new Uint8Array(bytes.length),normal=new Uint8Array(bytes.length);
    const roughness=new Uint8Array(bytes.length);
    for(let y=0;y<fine;y++)for(let x=0;x<fine;x++){
      const i=x+fine*y;
      const [h,tone,rough]=profile(x/fine,y/fine,bytes[i*4]/255);
      height[i]=h;
      const value=clamp(255*tone,0,255);
      albedo.set([value,value,value,255],i*4);
      roughness.set([0,clamp(255*rough,0,255),0,255],i*4);
    }
    const at=(x,y)=>height[(x&(fine-1))+fine*(y&(fine-1))];
    for(let y=0;y<fine;y++)for(let x=0;x<fine;x++){
      const dx=strength*(at(x-1,y)-at(x+1,y)),dy=strength*(at(x,y-1)-at(x,y+1));
      const s=127/Math.hypot(dx,dy,1);
      normal.set([128+s*dx,128+s*dy,128+s,255],4*(x+fine*y));
    }
    return {map:tile(albedo),normalMap:tile(normal),roughnessMap:tile(roughness),roughness:1};
  }
  const gravel=relief((u,v,n)=>[n,n,.64+.35*n],1.45);
  const shale=relief((u,v,n)=>{
    const warp=noise(u*4,v*4,4)+.25*noise(u*16,v*16,16);
    const seam=smoothstep(Math.abs(Math.sin(tau*(v*6+u+warp))),0,.31);
    const layer=noise(u*8,v*32,8);
    return [.42*n+.32*layer+.14*seam,.42*n+.31*layer+.29*seam,.93-.24*layer];
  },1.7);
  const grain=relief((u,v,n)=>{
    const warp=noise(4*u,4*v,4)+.1*noise(16*u,16*v,16);
    const ring=Math.sin(tau*(v*13+warp));
    return [.2*n+.08*ring,.57+.31*n+.11*ring,.8+.08*ring];
  },.84);

  function landscape(x,y){
    const dx=Math.max(0,Math.abs(x)-halfX),dy=Math.max(0,Math.abs(y)-halfY);
    if(!dx&&!dy)return ground(x,y);
    // Only the distant backdrop extends outside the navigable valley.
    const base=ground(clamp(x,-halfX,halfX),clamp(y,-halfY,halfY));
    const distance=Math.hypot(dx,dy);
    const ridge=s=>1-2*Math.abs(.5-noise(x*s,y*s));
    const crags=.68*ridge(.024)+.22*ridge(.075)+.10*ridge(.21);
    return base+smoothstep(distance,0,25)*(2+Math.min(81,distance)*(.14+crags*.85));
  }
  const road=x=>lerp(start.y,target.y,(x-start.x)/(target.x-start.x));
  function axis(half){
    const count=Math.round(half/.58);
    const coords=Array.from({length:2*count+1},(_,i)=>half*((i-count)/count));
    for(let i=1;i<=29;i++){
      const end=half+i*.58+i*i*.116;
      coords.unshift(-end);coords.push(end);
    }
    return coords;
  }
  const xs=axis(halfX),ys=axis(halfY),width=xs.length;
  const terrain=new T.PlaneGeometry(1,1,width-1,ys.length-1);
  const {position,uv}=terrain.attributes;
  const shadow=new Float32Array(position.count).fill(1);
  ys.reverse();
  for(const [j,y] of ys.entries())for(const [i,x] of xs.entries()){
    position.setXYZ(j*width+i,x,y,landscape(x,y));
    uv.setXY(j*width+i,x*.18,y*.18);
  }
  // Bake contact shade into the ground beyond the small moving shadow camera.
  for(const {x,y,r,kind} of obstacles){
    const radius=r*(kind==="pine"?2.15:1.52);
    for(let j=0;j<ys.length;j++){
      if(Math.abs(ys[j]-y)>radius)continue;
      for(let i=0;i<width;i++){
        if(Math.abs(xs[i]-x)>radius)continue;
        const weight=smoothstep(Math.hypot(xs[i]-x,ys[j]-y),0,radius);
        const k=j*width+i;
        shadow[k]=Math.min(shadow[k],.24+.76*weight);
      }
    }
  }
  terrain.computeVertexNormals();
  const color=new T.Color(),colors=new T.BufferAttribute(new Float32Array(position.count*3),3);
  const turf=new T.Color(0x204530),meadow=new T.Color(0x8f9f52),stone=new T.Color(0x68615a);
  const silt=new T.Color(0xa18961),snow=new T.Color(0xdfe7eb),track=new T.Color(0xbf9768);
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i),up=terrain.attributes.normal.getZ(i);
    const detail=noise(x*.62,y*.62),variation=noise(x*.15,y*.15);
    color.lerpColors(turf,meadow,noise(x*.075,y*.075)*.64+variation*.36);
    color.lerp(silt,1-smoothstep(z-water-.35*detail,.06,.66));
    color.lerp(stone,Math.max(1-smoothstep(up,.6,.95),smoothstep(z,10,21)));
    color.lerp(snow,smoothstep(z+variation*8,37,49)*smoothstep(up,.35,.82));
    const edge=Math.abs(y-road(x)+.28*(variation-.5)),dry=smoothstep(z-water,.08,.65);
    const path=(1-smoothstep(edge,1.45,2.35))*dry*(1-smoothstep(Math.abs(x),halfX-3,halfX+2));
    // Parallel tire tracks and dark sediment on the flood line, baked into
    // the ground colors so the visual detailing never changes its elevation.
    const rut=1-smoothstep(Math.abs(edge-.86),.11,.49);
    color.lerp(track,path*(.58+.42*rut));
    color.multiplyScalar(1-.17*path*rut-.23*(1-smoothstep(z-water,0,.52)));
    color.multiplyScalar((.6+.5*detail+.18*variation)*shadow[i]);
    colors.setXYZ(i,color.r,color.g,color.b);
  }
  terrain.setAttribute("color",colors);
  const terrainSurface=material({...gravel,vertexColors:true});
  mesh(terrain,terrainSurface);

  // Cross two independently drifting ripple fields. Only this optical
  // surface moves. The collision plane stays at the mapped flood level.
  const waves=new Uint8Array(fine*fine*4);
  const ripples=(x,y)=>noise(x*.0625,y*.03125,8)*.46+
    noise(x*.25,y*.0625,16)*.32+noise(x*.5,y*.25,64)*.22;
  for(let y=0;y<fine;y++)for(let x=0;x<fine;x++){
    const dx=ripples(x+1,y)-ripples(x-1,y),dy=ripples(x,y+1)-ripples(x,y-1);
    waves.set([clamp(128-310*dx,0,255),clamp(128-470*dy,0,255),250,255],4*(x+fine*y));
  }
  const normals=tile(waves);normals.repeat.set(8,9);
  const current=grit.clone();current.repeat.set(14,5);
  const river=new T.PlaneGeometry(halfX*2,halfY*2+14,200,128);
  const vertices=river.attributes.position;
  const riverColors=new T.BufferAttribute(new Float32Array(vertices.count*3),3);
  const deep=new T.Color(0x154857),shallow=new T.Color(0x51928c),foam=new T.Color(0xe1efe0);
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),depth=water-landscape(x,y);
    color.lerpColors(shallow,deep,smoothstep(depth,0,1.75));
    color.lerp(foam,(1-smoothstep(Math.abs(depth),0,.26))*noise(x*2,y*.95));
    riverColors.setXYZ(i,color.r,color.g,color.b);
  }
  river.setAttribute("color",riverColors);
  const riverMesh=mesh(river,material({vertexColors:true,map:current,normalMap:normals,
    normalScale:new T.Vector2(.83,.84),metalness:.14,roughness:.21,envMapIntensity:.93}));
  riverMesh.name="valleyRiver";
  riverMesh.position.z=water;

  const matte=material(grain),boxShape=new T.BoxGeometry();
  const timber=(color,...args)=>scatter(boxShape,matte,color,...args);
  const flashing=new T.BoxGeometry();
  const steel=material({map:grit,metalness:.61,roughness:.47,roughnessMap:gravel.roughnessMap,envMapIntensity:.84});
  const panel=(color,...args)=>scatter(flashing,steel,color,...args);
  const windowShape=new T.BoxGeometry();
  const windowGlass=material({emissive:0xffab45,emissiveIntensity:.55,metalness:.14,roughness:.22});
  function lodge(x,y,z,r,h){
    const w=1.4*r,d=1.08*r,eave=.72*h,peak=.25*h;
    const siding=0xc89462,frame=0x604134,shingles=random()>.5?0x903921:0x3d5159;
    timber(0x645f58,x,y,z-.26,w*1.05,d*1.05,1.55);
    timber(frame,x,y,z+eave*.5,w*.985,d*.985,eave);
    for(let row=0;row<18;row++){
      const col=row%4===1?0xb78858:row%7===3?0xcf9962:siding;
      timber(col,x,y,z+(row+.5)*eave/18,w,d,eave/19);
    }
    // Timber gables, metal standing seams, mullions and lit windows.
    for(const side of [-1,1]){
      const face=x+side*w*.506;
      for(let i=0;i<10;i++){
        timber(frame,face,y,z+eave+peak*(i+.5)/10,.15,d*(1-i*.1),peak/10+.005);
      }
      timber(frame,face,y,z+eave*.48,.14,.88,eave*.83);
      // Recessed plank doors, metal hinges and a screened attic vent.
      for(let i=-2;i<=2;i++){
        timber(0x986339,face+side*.074,y+i*.15,z+eave*.383,.032,.142,eave*.69);
      }
      for(const t of [.14,.61]){
        panel(0x393532,face+side*.098,y-.21,z+eave*t,.024,.32,.056);
      }
      panel(0xe2a157,face+side*.101,y+.27,z+eave*.34,.065,.056,.135);
      for(let i=0;i<4;i++){
        panel(0x394247,face+side*.085,y,z+eave+.37+i*.08,.045,.65,.053);
      }
      for(const end of [-1,1]){
        timber(frame,face,y+end*d*.48,z+eave/2,.18,.19,eave);
      }
      const wall=y+side*d*.5;
      for(let i=-1;i<=1;i++){
        const a=x+w*i*.31,b=z+eave*.53;
        timber(frame,a,wall,b,1.05,.16,1.4);
        scatter(windowShape,windowGlass,0x9e7540,a,wall+.09*side,b,.88,.04,1.19);
        timber(frame,a,wall+.13*side,b,.065,.06,1.22);
        timber(frame,a,wall+.13*side,b-.63,1.22,.26,.09);
        timber(frame,a,wall+.13*side,b,.91,.06,.075);
        timber(0xead5ae,a,wall+.11*side,b+.65,1.16,.19,.08);
        for(const end of [-1,1]){
          timber(0xead5ae,a+end*.491,wall+.12*side,b,.082,.11,1.24);
        }
      }
      const pitch=-side*Math.atan2(peak,d*.5),length=Math.hypot(peak,d*.5);
      const roofY=y+side*.278*d,roofZ=z+eave+.46*peak;
      panel(shingles,x,roofY,roofZ,w*1.1,length*1.14,.13,0,pitch);
      for(let i=-6;i<=6;i++){
        panel(shingles,x+i*w*.086,roofY,roofZ+.09,.046,length*1.11,.065,0,pitch);
      }
      panel(0x42484c,x,y+side*.56*d,z+eave-.19,w*1.08,.14,.13);
      panel(0x575c5e,x+side*w*.47,y+side*.526*d,z+eave*.475,.09,.1,eave*.93);
    }
    panel(0x473d36,x,y,z+h-.08,1.1*w,.17,.15);
    const stackX=x-w*.31,stackY=y+d*.267;
    timber(0x533932,stackX,stackY,z+h*.91,.42,.46,h*.135);
    panel(0x403732,stackX,stackY,z+h*.986,.54,.57,h*.024);
  }
  // Perturb shared vertex positions coherently to avoid open seams. Flatten
  // broad faces and retain hard edges on the dislodged rock.
  const rockSurface=material(shale);
  const rocks=Array.from({length:4},(_,k)=>{
    const shape=new T.IcosahedronGeometry(1,2);
    const p=shape.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const f=.91+.17*noise(3*x+4*z+k,4*y+z);
      const radius=Math.min(f,.999/Math.hypot(x,y));
      p.setXYZ(i,clamp(x*radius,-.82,.89),y*radius,clamp(z*f+.1*x,-1,.78));
    }
    shape.computeVertexNormals();
    return shape;
  });
  const trunk=new T.CylinderGeometry(.026,.118,1,6).rotateX(Math.PI/2);
  // Whorls of needle-covered boughs in three dimensions. Texture alpha clips
  // individual sprigs instead of relying on transparent, camera-facing trees.
  const needles=paintedTexture(256,256,ctx=>{
    ctx.lineCap="round";
    function stem(x,y,u,v,w,c){
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);
      ctx.lineWidth=w;ctx.strokeStyle=c;ctx.stroke();
    }
    stem(128,0,128,248,6,"#939476");
    for(let j=0;j<72;j++){
      const v=random(),y=6+227*v;
      const len=(.25+.75*random())*118*(1-v*.7)*(j%2?1:-1);
      const end=y+(50+random()*42)*(1-v);
      const shade=["#ebffed","#aabeb0","#c6dbb7","#faffcd"][j%4];
      stem(128,y,128+len,end,6,shade);
      for(let k=0;k<21;k++){
        const d=random(),a=128+d*len,b=lerp(y,end,d);
        stem(a,b,a+(random()-.36)*len*.42,b+22*random(),2.8,shade);
      }
    }
  });
  const firSurface=material({map:needles,alphaTest:.25,side:T.DoubleSide,vertexColors:true});
  const branches=new T.BufferGeometry(),points=[],tints=[],texcoords=[],triangles=[];
  for(let i=0;i<56;i++){
    const theta=i*2.4,t=i/56,a=Math.cos(theta),b=Math.sin(theta);
    const length=(1-t*.8)*(.71+.29*random()),root=.32+t*.68;
    const drop=length*(.07+.12*random())-.048*t;
    const brightness=.45+.42*t+.25*random();
    for(const [side,out] of [[-1,0],[1,0],[-1,1],[1,1]]){
      const radius=out*length,span=side*length*(out?.48:.07);
      const scale=1/Math.max(1,Math.hypot(radius,span));
      points.push((a*radius-b*span)*scale,(b*radius+a*span)*scale,Math.min(1,root-drop*out+span*.062));
      texcoords.push((side+1)/2,1-out);
      const v=brightness*(out?1:.34);
      tints.push(v,v,v);
    }
    const j=i*4;
    triangles.push(j,j+2,j+1,j+1,j+2,j+3);
  }
  branches.setAttribute("position",new T.Float32BufferAttribute(points,3));
  branches.setAttribute("color",new T.Float32BufferAttribute(tints,3));
  branches.setAttribute("uv",new T.Float32BufferAttribute(texcoords,2));
  branches.setIndex(triangles);
  branches.computeVertexNormals();
  const firColors=[0x2f5c43,0x485b2c,0x46633c,0x526d38,0x285849];
  const pick=values=>values[Math.floor(random()*values.length)];
  for(const {x,y,r,height:h,kind} of obstacles){
    const z=ground(x,y);
    if(kind==="hut")lodge(x,y,z,r,h);
    if(kind==="pine"){
      scatter(trunk,matte,0x503d2c,x,y,z+.43*h,r,r,h*1.06);
      scatter(branches,firSurface,pick(firColors),x,y,z,r,r,h,random()*tau);
    }
    if(kind==="rock"){
      scatter(pick(rocks),rockSurface,pick([0x81746b,0x8b7c63,0x634c40,0x534f4d]),
        x,y,z+h*.39,r,r,h*.78,random()*tau);
      // Broken slabs protrude from the foot of each large formation. Their
      // radius plus the distance to the parent center never exceeds r.
      if(r>2)for(let i=0;i<17;i++){
        const theta=2.4*i+x*.54,dist=.57+.31*noise(x+i,y-i);
        const span=(1-dist)*r,depth=.34+.56*noise(y+i,x);
        scatter(rocks[i%4],rockSurface,i%3?0x645548:0x958779,
          x+r*dist*Math.cos(theta),y+r*dist*Math.sin(theta),z+.09*h,
          span,span*depth,h*(1-dist)*.86,theta);
      }
    }
  }
  // A distant treeline masks the transition to the alpine slopes.
  for(let i=0;i<810;i++){
    const x=(random()-.5)*(2*halfX+80),y=(random()-.5)*(2*halfY+80);
    if(Math.abs(x)<halfX+2&&Math.abs(y)<halfY+2)continue;
    const z=landscape(x,y),r=.9+random(),h=4.85*r;
    if(z>25||z<water)continue;
    scatter(trunk,matte,0x594438,x,y,z+.37*h,r,r,1.23*h);
    scatter(branches,firSurface,pick(firColors),x,y,z-.22*h,r*1.33,r*1.33,h*1.14,random()*tau);
  }
  const blades=new T.BufferGeometry(),grassPoints=[],grassColors=[];
  for(let i=0;i<11;i++){
    const a=random()*tau,x=Math.sin(a),y=Math.cos(a),s=.35+.6*random();
    grassPoints.push(x*.26,y*.26,-.12,x*.26+.17*y,y*.26-.17*x,-.12,x*.76,y*.76,s);
    grassColors.push(.31,.39,.28,.43,.45,.34,1.19,1.12,.93);
  }
  blades.setAttribute("position",new T.Float32BufferAttribute(grassPoints,3));
  blades.setAttribute("color",new T.Float32BufferAttribute(grassColors,3));
  blades.computeVertexNormals();
  const grassSurface=material({side:T.DoubleSide,vertexColors:true});
  for(let i=0;i<4600;i++){
    const x=(random()-.5)*halfX*2,y=road(x)+(random()-.5)*(i%2?14:56);
    if(Math.abs(y-road(x))<2||Math.hypot(x-start.x,y-start.y)<3.3||
       Math.hypot(x-target.x,y-target.y)<4.3)continue;
    const z=ground(x,y),s=.1+.37*random();
    if(z<water)continue;
    scatter(blades,grassSurface,pick([0x696635,0x868639,0xbb9a55,0x667535]),
      x,y,z,s,s,s,random()*tau);
  }
  // Ground markings stay flush with the two flat pads. The light column is
  // a waypoint overlay and carries no collision geometry.
  const lamps=[],decks=[];
  const fastener=new T.CylinderGeometry(.76,1,1,8).rotateX(Math.PI/2);
  function landingPad({x,y},radius,hex,label){
    const z=ground(x,y);
    const paint=paintedTexture(768,768,ctx=>{
      ctx.translate(384,384);
      ctx.fillStyle="#263137";ctx.fillRect(-384,-384,768,768);
      // Panel joints under the paint. Edge plates have shallow bevels and
      // recessed bolts so even low camera angles keep a clear landing area.
      ctx.save();
      for(let i=0;i<16;i++){
        ctx.rotate(tau/16);
        ctx.fillStyle=i%2?"#303b40":"#2b353b";
        ctx.beginPath();ctx.arc(0,0,372,0,tau/16);ctx.arc(0,0,238,tau/16,0,true);ctx.fill();
        ctx.fillStyle="#141d22";ctx.fillRect(240,-2,128,4);
        ctx.fillStyle="#556266";ctx.fillRect(240,2,128,1);
      }
      ctx.restore();
      function ring(r,width,ink,pattern=[]){
        ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.setLineDash(pattern);
        ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.stroke();
      }
      ring(369,18,"#0f1617");
      ring(347,20,hex,[68,22.846]);
      ring(319,5,"#ddd7c7");
      ring(243,12,"#dcd7c6");
      ring(227,4,hex);
      ctx.textAlign="center";ctx.textBaseline="middle";
      ctx.fillStyle="#e6e4d7";ctx.font="bold 96px sans-serif";
      ctx.fillText(label,0,13);
      ctx.fillStyle=hex;
      for(const y of [-156,-114]){
        ctx.beginPath();
        for(const [u,v] of [[0,0],[70,35],[70,58],[0,23],[-70,58],[-70,35]])ctx.lineTo(u,v+y);
        ctx.closePath();ctx.fill();
      }
      ctx.fillRect(-91,101,182,13);
      for(let i=0;i<24;i++){
        ctx.rotate(tau/24);
        ctx.fillStyle=i%6?"#bbc1b8":"#f1eee1";
        ctx.fillRect(-4,260,8,i%6?20:41);
      }
      // Wear in the paint is deterministic like all other scenery.
      ctx.fillStyle="rgba(30,32,30,.3)";
      for(let i=0;i<16000;i++)ctx.fillRect(768*random()-384,768*random()-384,1+random()*4,1.8);
    });
    const deck=material({map:paint,normalMap:gravel.normalMap,normalScale:new T.Vector2(.24,.24),
      roughnessMap:gravel.roughnessMap,roughness:.79,metalness:.27});
    decks.push(deck);
    const disk=mesh(new T.CircleGeometry(radius,96),deck);
    disk.position.set(x,y,z+.006);
    disk.rotation.z=Math.atan2(target.y-start.y,target.x-start.x)-Math.PI/2;
    for(let i=0;i<32;i++){
      const a=disk.rotation.z+tau*(i+.23)/32;
      scatter(fastener,steel,0x9ba5a9,x+radius*.785*Math.cos(a),y+radius*.785*Math.sin(a),
        z+.006,.046,.046,.012,a);
    }
    const lamp=material({color:hex,emissive:hex,roughness:.32});
    lamps.push(lamp);
    const ring=mesh(new T.RingGeometry(radius*.956,radius*.971,80),lamp);
    ring.position.set(x,y,z+.009);
  }
  landingPad(start,3,"#ff9e42","BASE");
  landingPad(target,4,"#53ffdc","02");
  for(const [geometry,{surface,items}] of instances){
    const batch=new T.InstancedMesh(geometry,surface,items.length);
    items.forEach(([matrix,tint],i)=>{batch.setMatrixAt(i,matrix);batch.setColorAt(i,tint)});
    batch.castShadow=geometry!==blades&&geometry!==fastener;
    batch.receiveShadow=true;
    group.add(batch);
  }
  const shaft=new T.CylinderGeometry(.19,1.6,24,36,1,true).rotateX(Math.PI/2);
  const fade=[];
  for(let i=0;i<shaft.attributes.position.count;i++){
    fade.push(1,1,1,shaft.attributes.position.getZ(i)>0?.03:1);
  }
  shaft.setAttribute("color",new T.Float32BufferAttribute(fade,4));
  const locator=new T.Mesh(shaft,new T.MeshBasicMaterial({
    color:0x53ffdc,vertexColors:true,transparent:true,opacity:.22,
    blending:T.AdditiveBlending,depthWrite:false
  }));
  locator.position.set(target.x,target.y,ground(target.x,target.y)+12);
  group.add(locator);
  const lightControl=ui("light"),weatherControl=ui("weather");
  return {group,update(timeSeconds,wet=weatherControl.value==="Rain",evening=lightControl.selectedIndex>=2){
    const pulse=.5+.5*Math.sin(timeSeconds*3.6);
    terrainSurface.roughness=wet?.59:1;
    terrainSurface.color.setScalar(wet?.78:1);
    steel.roughness=wet?.23:.47;
    rockSurface.roughness=wet?.61:1;
    windowGlass.emissiveIntensity=evening?2.7:.55;
    for(const deck of decks)deck.roughness=wet?.32:.79;
    current.offset.y=(timeSeconds*.13)%1;
    normals.offset.set(.015*Math.sin(timeSeconds*.7),(timeSeconds*.24)%1);
    for(const lamp of lamps)lamp.emissiveIntensity=(evening?1.6:.75)+1.4*pulse;
    locator.material.opacity=.12+.16*pulse;
  }};
}
