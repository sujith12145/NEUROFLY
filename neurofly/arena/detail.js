// Low fruit clusters sit on the pavement beside each district's starting route.
const foodStops=sites.map((site,index)=>({
  name:["Orchard apples","Plaza pears","Pier oranges","Garden apples","Depot pears"][index],
  x:site.x+18,y:site.y+[4,-2,4,2,-3][index]
}));
const fruitSkins=[0xc93318,0xa5c02f,0xff8a0c].map(color=>mat(color,{roughness:.36}));
const fruitShape=new T.SphereGeometry(1,24,16);
foodStops.forEach((stop,index)=>{
  for(let i=0;i<3;i++){
    const x=stop.x+.36*Math.cos(2.094*i),y=stop.y+.36*Math.sin(2.094*i);
    item(fruitShape,fruitSkins[index%3],x,y,.33,.33,.34,.34);
    box(bark,x,y,.69,.033,.033,.15);
    item(ball,leaf,x+.09,y,.73,.15,.069,.018,i*.36);
  }
});
// Street-level architecture and details, collected into the existing instanced batches.
const enamel = [0x2d6c66,0xb35230,0xe6b24d,0x35587c].map(color=>mat(color));
const stripe = mat(0xf9e9c9);
const brass=mat(0xd2a66a,{metalness:.72,roughness:.29});
const foliage = [0x304c35,0x648346,0x90a741,0x95b560,0xbb843b].map(color=>mat(color));
for(const side of [-1,1]){
  for(let x=-92,index=0;x<96;x+=14,index++){
    const shop=enamel[(index+(side===1?1:0))%4];
    const tube=index%3===0?lampIce:lampAmber;
    const front=side*19.3;
    box(shop,x,front,2.04,9.65,.44,3.65);
    // Raised window sashes, kick plates and the paired brass handles all
    // fit inside the collision wall, whose street edge is at |y| = 18.96.
    for(let j=-2;j<=2;j++){
      const bay=x+j*1.85;
      box(glass,bay,front-side*.25,1.87,1.68,.09,2.63);
      box(metal,bay,side*18.99,1.78,.055,.05,2.56);
      box(brass,bay,side*18.987,2.62,1.68,.052,.065);
      box(tube,bay,side*18.99,2.94,1.48,.04,.058);
      box(metal,bay,side*19.01,.57,1.68,.09,.38);
      if(j===0)for(const dx of [-.13,.13])box(brass,bay+dx,side*18.982,1.54,.06,.04,.52);
    }
    for(let j=-7;j<=7;j++){
      const fabric=j%2?shop:stripe;
      box(fabric,x+j*.66,side*18.42,3.44,.66,1.74,.13);
      box(fabric,x+j*.66,side*17.6,3.28,.66,.1,.36);
    }
    const treeX=x+4.7;
    for(let k=0;k<35;k++){
      const a=rand()*Math.PI*2, r=1.7*Math.sqrt(rand()), z=3.5+rand()*3;
      item(ball,foliage[Math.floor(rand()*4)],treeX+r*Math.cos(a),side*17+r*Math.sin(a),z,
           .5+rand()*.75,.52+rand()*.58,.68+rand()*.6,a);
    }
    // Fascia, recessed awning light and split lamp housing. Keep the street
    // fixture inside the existing overhead arm so the pilot clearance holds.
    box(metal,x,side*18.14,3.29,9.76,.21,.14);
    box(tube,x,side*18.14,3.199,9.44,.11,.046);
    box(metal,x,side*14.1,6.445,.28,.68,.13);
    for(const dx of [-.135,.135]){
      box(tube,x+dx,side*13.65,6.3425,.093,.49,.005);
    }
    // Cornices and divided windows follow each seeded brick shell.
    const shell=obstacles.find(([cx,cy])=>cx===x && cy===side*24);
    const width=2*shell[2]-.45,height=shell[4]-.675;
    box(metal,x,side*19.395,height+.03,width+.16,.19,.24);
    for(let z=5.5;z<height-.3;z+=3.1){
      for(let j=-1;j<=1;j++){
        const cx=x+j*width*.29;
        box(metal,cx,side*19.3,z,.074,.048,1.9);
        box(metal,cx,side*19.3,z+.41,2.41,.048,.074);
      }
      if(index%3!==1)box(trim,x,side*19.41,z+1.4,width,.148,.1);
    }
  }
  box(stripe,0,side*9,.017,198,.11,.012);
  for(let x=-96;x<100;x+=6){
    box(trim,x,side*17,.362,.032,5.95,.008);
    box(metal,x,side*13.69,.019,1.25,.45,.035);
    for(let i=-3;i<=3;i++)box(black,x+i*.15,side*13.69,.041,.067,.33,.018);
  }
}
for(let x=-85;x<96;x+=42){
  for(let j=-6;j<=6;j++)box(stripe,x,j*1.34,.02,3.1,.64,.01);
}

function paintedTexture(width,height,draw){
  const canvas=document.createElement("canvas");
  canvas.width=width;canvas.height=height;
  draw(canvas.getContext("2d"),width,height);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return texture;
}
const names=["CITRUS","F L O R A","ROAST","MARCHÉ","B A K E R Y","PIAZZA"];
const signs=names.map((name,index)=>{
  const map=paintedTexture(512,80,(ctx,w,h)=>{
    ctx.fillStyle=["#16504c","#92351f","#253744","#184a43","#7b4b2c","#253744"][index];
    ctx.fillRect(0,0,w,h);
    ctx.fillStyle="#ffebbc";ctx.font="bold 44px Georgia";
    ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(name,w/2,h/2+3);
  });
  return mat(0xffffff,{map,emissiveMap:map,emissive:0xffdfb4,emissiveIntensity:1.45});
});
for(let i=0;i<14;i++)for(const side of [-1,1]){
  const x=-92+i*14;
  // The sign sits between the top of the awning wall and the upstairs sill.
  box(brass,x,side*19.398,4.12,4.47,.2,.48);
  item(facadePane,signs[(i+(side>0?0:2))%names.length],x,side*19.288,4.12,4.35,1,.425,side>0?0:Math.PI);
  for(const sideTrim of [-1,1]){
    box(brass,x+sideTrim*3.45,side*19.398,4.12,2.27,.2,.088);
  }
}

// Parked cars share the silhouettes and clearances of the existing bodies.
// Flat instanced rim discs avoid adding another full set of tires.
{
  const rim=new T.CircleGeometry(1,16).rotateX(Math.PI/2);
  const brake=mat(0x9a1222,{emissive:0xff162b,emissiveIntensity:1.8});
  for(let i=0;i<14;i++){
    const x=-84+i*13,y=i%2?10.8:-10.8,dir=i%2?1:-1;
    const coat=carPaint[i%carPaint.length];
    box(coat,x-.2,y,1.884,2.56,1.84,.086);
    box(black,x+2.415*dir,y,.796,.06,1.03,.27);
    for(const edge of [-1,1]){
      box(metal,x+edge*2.42,y,.51,.06,1.88,.13);
      box(coat,x-.2,y+edge*.924,1.55,.127,.074,.61);
      box(metal,x-.2,y+edge*1.032,.697,3.96,.049,.066);
      box(lampIce,x+dir*2.415,y+edge*.712,1.009,.067,.45,.134);
      box(brake,x-dir*2.415,y+edge*.738,1.004,.067,.418,.18);
      for(const dx of [-1.55,1.55]){
        item(rim,metal,x+dx,y+edge*1.149,.48,.288,1,.288,edge===1?Math.PI:0);
      }
    }
  }
}

// Thin wing membranes follow the span and cross-sections of the baked fly.
const membrane=paintedTexture(1024,512,(ctx,w,h)=>{
  const sheen=ctx.createLinearGradient(0,0,w,h);
  for(const [at,color] of [[0,"#bdd7db"],[.32,"#a4c7bf"],[.52,"#f4d8a8"],[.72,"#b0ccdf"],[1,"#e4d2be"]])sheen.addColorStop(at,color);
  ctx.globalAlpha=.43;ctx.fillStyle=sheen;ctx.fillRect(0,0,w,h);ctx.globalAlpha=1;
  ctx.strokeStyle="rgba(60,34,15,.85)";ctx.lineWidth=5;
  for(const path of ["M0 34 Q410 103 1024 33","M0 60 Q410 176 1024 140","M0 140 Q412 247 1024 242",
    "M0 160 C250 230 350 347 1024 386","M0 220 Q310 355 594 507","M0 280 Q117 410 132 512",
    "M350 136 L377 201","M665 231 L700 355","M200 309 L215 264"]){
    ctx.stroke(new Path2D(path));
  }
  ctx.lineWidth=10;ctx.strokeRect(0,0,w,h);
});
const wingSurface=mat(0xffffff,{map:membrane,roughness:.24,metalness:.18,transparent:true,opacity:.86,
    side:T.DoubleSide,depthWrite:true,forceSinglePass:true});
function wingGeometry(side){
  const verts=[],uv=[],faces=[];
  const sections=[[0,.006],[.08,.21],[.2,.38],[.45,.5],[.66,.49],[.84,.38],[.94,.23],[1,.008]];
  const profile=new T.SplineCurve(sections.map(([x,y])=>new T.Vector2(x,y)));
  const cross=10;
  for(let i=0;i<=48;i++){
    const {x:u,y:radius}=profile.getPoint(i/48);
    for(let j=0;j<=cross;j++){
      const v=j/cross;
      verts.push(.055*Math.sin(Math.PI*u)-.06*(2*v-1)**2,
                 -.161+.245*Math.sin(Math.PI*u)+(2*v-1)*radius,side*(1.01-2.33*u));
      uv.push(u,v);
      if(i&&j){
        const p=i*(cross+1)+j;
        faces.push(p-cross-2,p-1,p,p-cross-2,p,p-cross-1);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(verts,3));
  geometry.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(faces);geometry.computeVertexNormals();
  return geometry;
}

const facets=paintedTexture(512,512,(ctx,w,h)=>{
  ctx.fillStyle="#590909";ctx.fillRect(0,0,w,h);
  for(let row=0;row<=28;row++)for(let col=-1;col<=26;col++){
    const x=(col+.5*(row%2))*w/25,y=row*h/28;
    const shine=ctx.createRadialGradient(x-2,y-3,0,x,y,11.8);
    shine.addColorStop(0,"#ff8661");shine.addColorStop(.3,"#ed4825");shine.addColorStop(1,"#af1305");
    ctx.fillStyle=shine;
    ctx.beginPath();
    for(let k=0;k<6;k++)ctx.lineTo(x+11.5*Math.sin(k*Math.PI/3),y+11.9*Math.cos(k*Math.PI/3));
    ctx.closePath();ctx.fill();
  }
});
const eyeSurface=mat(0xffddd6,{map:facets,bumpMap:facets,bumpScale:.008,metalness:.18,roughness:.29});
const bristles=new T.LineBasicMaterial({color:0x291308,transparent:true,opacity:.75});
const bodyMaterial=mat(0x80502a,{roughness:.49,metalness:.14});
const limbMaterial=mat(0x4a2a1c,{roughness:.6});
const feetMaterial=mat(0x291915);
const chitin=mat(0xffffff,{roughness:.47,metalness:.11,vertexColors:true});
function createPart(part){
  const name=part.name;
  const wing=name.endsWith("Wing"),eye=name.endsWith("Eye"),abdomen=/^A\d/.test(name);
  const geom=wing?wingGeometry(name[0]==="L"?1:-1):new T.BufferGeometry();
  if(!wing){
    geom.setAttribute("position",new T.Float32BufferAttribute(part.v,3));
    geom.setIndex(part.i);
    geom.computeVertexNormals();
  }
  let material=bodyMaterial;
  if(wing)material=wingSurface;
  else if(eye)material=eyeSurface;
  else if(abdomen)material=chitin;
  else if(name.includes("Tarsus"))material=feetMaterial;
  else if(/Femur|Tibia|Coxa|Arista/.test(name))material=limbMaterial;
  const mesh=new T.Mesh(geom,material);
  mesh.receiveShadow=!wing;
  mesh.castShadow=!wing;
  fly.add(mesh);
  if(wing)return mesh;
  const vertices=geom.attributes.position,normals=geom.attributes.normal;
  const coords=[],colors=[],hairs=[];
  const hairDensity=abdomen?.048:name==="Head"?.048:name==="Thorax"?.16:/Tibia|Femur/.test(name)?.065:0;
  const v=new T.Vector3(),n=new T.Vector3();
  for(let i=0;i<vertices.count;i++){
    v.fromBufferAttribute(vertices,i);
    if(eye)coords.push(v.y/.44+.5,v.z/.55+.5);
    if(abdomen){
      const band=T.MathUtils.smoothstep(v.x,-.08,.035);
      const color=new T.Color(name==="A6"?0x36211b:0x321b12).lerp(new T.Color(0xc48032),band);
      colors.push(color.r,color.g,color.b);
    }
    if(hairDensity && rand()<hairDensity){
      n.fromBufferAttribute(normals,i);
      if(n.dot(v)<0)n.negate();
      hairs.push(v.x,v.y,v.z);
      const length=(.4+rand()*.9)*(name==="Thorax"?.091:.052);
      v.addScaledVector(n,length);v.z+=length*.25;
      hairs.push(v.x,v.y,v.z);
    }
  }
  if(eye)geom.setAttribute("uv",new T.Float32BufferAttribute(coords,2));
  if(abdomen)geom.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  if(hairs.length){
    const fur=new T.BufferGeometry();
    fur.setAttribute("position",new T.Float32BufferAttribute(hairs,3));
    mesh.add(new T.LineSegments(fur,bristles));
  }
  return mesh;
}
