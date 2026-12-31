// Unit 07 shares its chassis, road contact and movement with the fleet.
// All dimensions are local to the vehicle, +X forward and +Z up.
function createDispatchVan(actors){
  const group=new T.Group();
  group.name="Rescue 07";
  actors.add(group);
  const white=0xf4f6f2,ink=0x092936,rubber=0x14212a,steel=0xa3b6bf,orange=0xff610c;
  const panes=0x173a4e,blue=0x249aff,amber=0xff780c;

  // Batch the small parts by finish once. Only lamp intensity and the parent
  // transform change with time, even during slow motion and replay.
  const finish=()=>({positions:[],colors:[],uv:[]});
  const shell=finish(),glass=finish(),markings=finish(),leds=finish();
  const lightBars=[finish(),finish()];
  const tint=new T.Color();
  function face(part,color,vertices,uv){
    tint.setHex(color);
    for(const i of [0,1,2,0,2,3]){
      part.positions.push(...vertices[i]);
      part.colors.push(tint.r,tint.g,tint.b);
      if(uv)part.uv.push(...uv[i]);
    }
  }
  function block(part,color,x,y,z,l,w,h){
    const corners=Array.from({length:8},(_,i)=>[
      x+((i&1) ? .5 : -.5)*l,y+((i&2) ? .5 : -.5)*w,z+((i&4) ? .5 : -.5)*h
    ]);
    for(const ids of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[1,3,7,5],[3,2,6,7],[2,0,4,6]])
      face(part,color,ids.map(i=>corners[i]));
  }
  function add(part,material,shadow=false){
    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(part.positions,3));
    geo.setAttribute("color",new T.Float32BufferAttribute(part.colors,3));
    if(part.uv.length)geo.setAttribute("uv",new T.Float32BufferAttribute(part.uv,2));
    geo.computeVertexNormals();
    material.vertexColors=true;
    material.side=T.DoubleSide;
    const mesh=new T.Mesh(geo,material);
    mesh.castShadow=mesh.receiveShadow=shadow;
    group.add(mesh);
  }

  const atlas=paintedTexture(1024,1024,ctx=>{
    const paint=(c,...rect)=>{ctx.fillStyle=c;ctx.fillRect(...rect)};
    const text=(s,x,y,size,c)=>{
      ctx.fillStyle=c;ctx.font="900 "+size+"px Arial, sans-serif";
      ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(s,x,y);
    };
    const navy="#082c39",mint="#03e2ce",tangerine="#ff6010",snow="#f8faf8";
    paint(snow,0,0,1024,1024);
    paint(tangerine,0,0,1024,38);
    paint(navy,0,42,1024,13);
    paint(navy,0,55,258,250);
    paint(mint,43,148,172,61);paint(mint,99,92,60,172);
    text("RESCUE",641,157,164,navy);
    text("M E D I C    /    0 7",640,258,52,navy);
    paint(navy,0,298,1024,22);
    // Roof and rear quarter identifiers.
    paint(navy,0,332,490,490);
    text("07",246,570,365,snow);
    paint(mint,55,740,380,23);
    paint(tangerine,504,332,520,490);
    paint(snow,567,508,394,132);paint(snow,698,377,132,394);
    for(let i=-1;i<9;i++){
      ctx.fillStyle=i%2?tangerine:"#ffdb42";
      ctx.beginPath();
      const x=i*128,d=i>=4?92:-92;
      ctx.moveTo(x,835);ctx.lineTo(x+129,835);
      ctx.lineTo(x+129+d,1024);ctx.lineTo(x+d,1024);ctx.fill();
    }
  });
  function decal(points,x,y,w,h){
    face(markings,0xffffff,points,[[x,y+h],[x+w,y+h],[x+w,y],[x,y]].map(([u,v])=>[u/1024,1-v/1024]));
  }

  // Sloping windscreen, long cargo roof and wraparound dark window seals.
  const lower=[[-2.205,.94,.954],[1.248,.94,.954]];
  const upper=[[-1.906,.757,1.521],[.442,.757,1.521]];
  const ring=([x,y,z],s)=>[x,y*s,z];
  for(const j of [0,1]){
    const a=lower[j],b=upper[j];
    face(shell,rubber,[ring(a,-1),ring(a,1),ring(b,1),ring(b,-1)]);
    const point=(t,s)=>[a[0]+(b[0]-a[0])*t+(j ? .008 : -.008),
      s*(a[1]+(b[1]-a[1])*t-.05),a[2]+(b[2]-a[2])*t];
    face(glass,panes,[point(.10,-1),point(.10,1),point(.945,1),point(.945,-1)]);
  }
  const roof=[[-1.906,-.757],[-1.906,.757],[.442,.757],[.442,-.757]];
  const crown=roof.map(([x,y])=>[x*.966,y*.943,1.574]);
  face(shell,white,crown);
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    face(shell,white,[[...roof[i],1.521],[...roof[j],1.521],crown[j],crown[i]]);
  }
  block(shell,ink,-1.929,0,1.536,.136,1.47,.036);
  block(leds,0xff4024,-2.001,0,1.533,.014,.58,.023);
  decal([[-1.67,.56,1.576],[-1.67,-.56,1.576],[-.588,-.56,1.576],[-.588,.56,1.576]],3,336,484,480);
  decal([[1.922,-.301,1.005],[1.922,.301,1.005],[1.32,.301,1.005],[1.32,-.301,1.005]],510,337,508,480);
  decal([[-2.317,.78,.742],[-2.317,-.78,.742],[-2.317,-.78,.864],[-2.317,.78,.864]],3,839,1018,182);
  block(shell,rubber,2.294,0,.469,.048,1.35,.071);
  block(shell,steel,2.316,0,.448,.017,.995,.024);
  block(shell,rubber,-2.298,0,.465,.048,1.348,.061);
  block(shell,steel,-2.319,0,.445,.014,1.07,.018);

  for(const s of [-1,1]){
    const a=ring(lower[0],s),b=ring(lower[1],s),c=ring(upper[1],s),d=ring(upper[0],s);
    face(shell,white,[a,b,c,d]);
    // All window patches follow the same raked plane as the door frame.
    const side=(x,z,lift=.004)=>[x,s*(.94-(z-.954)*(.183/.567)+lift),z];
    const panel=(x0,x1,x2,x3,z0,z1,h)=>[side(x0,z0,h),side(x1,z0,h),side(x2,z1,h),side(x3,z1,h)];
    const readable=points=>s===1?[points[1],points[0],points[3],points[2]]:points;
    face(shell,rubber,panel(-1.469,1.15,.445,-1.456,1.001,1.495,.005));
    face(glass,panes,panel(-1.41,-.337,-.39,-1.406,1.035,1.458,.012));
    face(glass,panes,panel(-.245,1.04,.448,-.288,1.035,1.458,.012));
    face(glass,0x416076,panel(-1.41,-.384,-.39,-1.406,1.428,1.458,.014));
    face(glass,0x416076,panel(-.282,.491,.448,-.288,1.428,1.458,.014));
    decal(readable(panel(-2.099,-1.505,-1.505,-1.883,1.01,1.47,.008)),5,336,480,480);
    block(shell,rubber,-.756,s*.687,1.587,2.09,.047,.036);
    block(shell,steel,-.756,s*.687,1.607,1.98,.033,.009);
    block(shell,rubber,.721,s*.953,1.06,.16,.164,.052);
    block(shell,white,.752,s*1.035,1.111,.188,.124,.105);
    block(glass,steel,.655,s*1.034,1.11,.008,.107,.077);
    block(shell,rubber,1.142,s*.401,1.04,.027,.645,.014);
    block(shell,ink,1.563,s*.71,1.003,.738,.022,.008);
    block(shell,orange,1.563,s*.667,1.003,.738,.041,.008);
    const label=(x,z)=>[x,s*1.002,z];
    decal(readable([label(-.907,.414),label(.907,.414),label(.907,.977),label(-.907,.977)]),3,3,1018,313);
    block(shell,orange,-.035,s*.979,.94,3.939,.037,.071);
    block(shell,ink,-.035,s*.979,.886,3.939,.037,.023);
    for(const x of [-1.06,-.163]){
      block(shell,rubber,x,s*.951,.995,.19,.038,.032);
      block(shell,steel,x,s*.971,.997,.158,.012,.013);
    }
    // Headlamps with L-shaped daytime runners, rear lamps and side markers.
    block(shell,rubber,2.257,s*.608,.71,.097,.321,.153);
    block(leds,0xeaffff,2.308,s*.608,.757,.013,.305,.032);
    block(leds,0xeaffff,2.308,s*.724,.705,.013,.042,.094);
    block(glass,steel,2.308,s*.564,.689,.012,.133,.039);
    // Taper the outboard marker around the front corners.
    const lens=(x,y,z)=>[x,s*y,z];
    face(shell,rubber,[lens(2.305,.769,.636),lens(2.12,.931,.705),
      lens(2.12,.931,.811),lens(2.305,.769,.786)]);
    face(leds,0xffa02c,[lens(2.311,.769,.732),lens(2.126,.931,.758),
      lens(2.126,.931,.793),lens(2.311,.769,.774)]);
    block(leds,0xe9ffff,2.274,s*.651,.526,.076,.151,.043);
    block(shell,ink,-2.226,s*.735,.751,.177,.343,.19);
    block(leds,0xff3110,-2.32,s*.735,.789,.012,.34,.062);
    block(leds,0xff3110,-2.32,s*.855,.733,.012,.041,.164);
    block(leds,0xff3812,-2.195,s*.925,.79,.206,.042,.056);
    for(const x of [-2.014,2.014])block(leds,0xff9d17,x,s*1.011,.69,.083,.018,.039);
  }

  // Low profile lightbar and two grille repeaters. The pavement pools are
  // additive falloff decals so the light count stays fixed across workspaces.
  block(shell,rubber,.041,0,1.606,.224,1.304,.063);
  block(shell,steel,.041,0,1.645,.262,1.485,.028);
  block(shell,white,.041,0,1.739,.248,1.46,.021);
  block(leds,0xf6fafc,.041,0,1.694,.254,.32,.058);
  const glow=paintedTexture(128,128,ctx=>{
    const grad=ctx.createRadialGradient(64,64,1,64,64,64);
    grad.addColorStop(0,"#fff");grad.addColorStop(.42,"rgba(255,255,255,.37)");
    grad.addColorStop(1,"rgba(255,255,255,0)");
    ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
  });
  const lamps=lightBars.map((part,i)=>{
    const s=i?1:-1,color=i?amber:blue;
    for(let k=0;k<5;k++)block(part,color,.041,s*(.22+.115*k),1.694,.255,.107,.068);
    block(part,color,2.325,s*.315,.608,.009,.136,.041);
    block(part,color,-2.32,s*.454,.79,.013,.119,.042);
    const light=new T.MeshBasicMaterial();
    add(part,light);
    const pool=new T.Mesh(new T.PlaneGeometry(4.5,3.2),new T.MeshBasicMaterial({
      color,map:glow,transparent:true,blending:T.AdditiveBlending,depthWrite:false
    }));
    pool.position.set(.12,s*1.414,.023);
    group.add(pool);
    return {light,pool};
  });
  add(shell,mat(0xffffff,{roughness:.31,metalness:.22}),true);
  add(glass,mat(0xffffff,{roughness:.129,metalness:.53}),true);
  add(markings,mat(0xffffff,{roughness:.37,map:atlas,emissiveMap:atlas,emissive:0x505050}));
  add(leds,new T.MeshBasicMaterial({color:new T.Color(1.75,1.75,1.75)}));
  function draw(x,y,direction,time){
    group.visible=true;
    group.position.set(x,y,0);
    group.rotation.z=direction>0?0:Math.PI;
    for(let i=0;i<2;i++){
      const pulse=Math.pow(.5+.5*Math.cos(time*Math.PI*2.5+i*Math.PI),3);
      lamps[i].light.color.setScalar(.48+5.1*pulse);
      lamps[i].pool.material.opacity=.04+.48*pulse;
    }
  }
  draw.group=group;
  return draw;
}
