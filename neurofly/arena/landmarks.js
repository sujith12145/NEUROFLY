// Positions, overview eye offsets, focal elevations and dry approach points in city mm.
// The gallery uses the same geometry as the pilot. Only the observer moves.
const landmarks=[
  {type:"stepped",name:"Stepped massing",x:48,y:210,eye:[24,-51,28],aim:18,
    note:"Each tier steps back from the floor below, leaving terraces around a narrower tower."},
  {type:"gable",name:"Gable roof",x:-336,y:210,eye:[18,-35,14],aim:7,
    note:"Two sloping planes meet at the ridge. The triangular end wall is the gable."},
  {type:"mansard",name:"Mansard roof",x:-240,y:210,eye:[24,-42,22],aim:9,
    note:"Dormer windows cut through steep slate slopes below a flat Parisian roofline."},
  {type:"courtyard",name:"Courtyard",x:-144,y:210,eye:[12,-41,50],aim:7,approach:[0,0],
    note:"Four wings enclose an open garden. Follow the southern passage to the center."},
  {type:"glass",name:"Curtain wall",x:144,y:210,eye:[24,-51,24],aim:19,
    note:"A thin metal grid supports a glass skin outside the edges of the floor slabs."},
  {type:"bridge",name:"Skybridge",x:240,y:210,eye:[13,-47,20],aim:13,approach:[0,-10],
    note:"An enclosed walkway joins two towers and leaves the street open below."},
  {type:"arcade",name:"Arcade",x:-336,y:-126,eye:[18,-62,18],aim:8,approach:[33,-13],
    note:"A railway crosses the river on six masonry arches. The gaps between piers remain open."},
  {type:"gothic",name:"Gothic architecture",x:-48,y:210,eye:[23,-56,21],aim:17,
    note:"Pointed arches and tall windows rise between flying buttresses and slender spires."},
  {type:"tilted",name:"Deconstructivism",x:336,y:210,eye:[19,-43,19],aim:12,
    note:"Tilted volumes intersect at different angles, breaking the regular street grid."},
  {type:"roof",name:"Green roof",x:336,y:126,eye:[24,-39,39],aim:9,
    note:"Soil beds, grasses and trees turn a flat roof into an elevated garden."}
];
function landmarkArrival(site){
  const [dx,dy]=site.approach||[0,-26];
  return {x:site.x+dx,y:site.y+dy,name:site.name,landmark:site.type};
}
function buildLandmarks(){
  function bounds(x,y,width,depth,bottom,top){
    if(!(width>0&&depth>0&&top>bottom&&[x,y,width,depth,bottom,top].every(Number.isFinite)))
      throw Error("Invalid architectural envelope");
    obstacles.push(bottom>0?[x,y,width/2,depth/2,top,bottom]:[x,y,width/2,depth/2,top]);
  }
  /*HISTORIC*/
  /*MODERN*/
  /*GARDENS*/

  function railArcade(x,y){
    // Keep the two road decks flush with their asphalt approaches (z=0).
    // Both the route planner and the rendered river use these same openings.
    for(const [lo,hi] of [[-120,-53],[-31,35],[49,115]]){
      const mid=y+(lo+hi)/2;
      floorBox(pond,x,mid,60,hi-lo,.048,true);
      for(const s of [-1,1]){
        floorBox(concrete,x+s*33,mid,6,hi-lo,.19);
        floorBox(sandstone,x+s*30,mid,.5,hi-lo,.36);
      }
    }
    for(const [row,half] of [[-42,11],[42,7]])for(const side of [-1,1]){
      const edge=y+row+side*(half-.48);
      floorBox(concrete,x,edge,66,.96,.21);
      floorBox(sandstone,x,edge+side*.28,62,.4,.36);
      box(paint,x,edge-side*.9,.011,64,.106,.012);
    }
    const pier=mat(0xa0846e,{roughness:.91}),cap=mat(0xe3c297),train=mat(0xa5382a);
    const blue=mat(0x1c424d,{metalness:.32,roughness:.17});
    const span=11.6,r=4.9,deck=11.65,spring=5.15;
    const shape=new T.Shape();
    shape.moveTo(-r,deck);shape.lineTo(r,deck);shape.lineTo(r,spring);
    shape.absarc(0,spring,r,0,Math.PI,false);shape.closePath();
    function stone(profile,thickness){
      return new T.ExtrudeGeometry(profile,{depth:thickness,bevelEnabled:false,curveSegments:16})
         .translate(0,0,-thickness/2).rotateX(Math.PI/2);
    }
    const spandrel=stone(shape,5.6);
    // The same arch ring is repeated on both sides of every bay.
    const keys=[];
    for(let k=0;k<19;k++){
      const profile=new T.Shape(),a0=Math.PI*(k+.025)/19,a1=Math.PI*(k+.975)/19;
      const outer=r+(k===9?.84:.55);
      profile.moveTo(r*Math.cos(a0),r*Math.sin(a0));
      for(const [radius,angle] of [[outer,a0],[outer,a1],[r,a1]])
        profile.lineTo(radius*Math.cos(angle),radius*Math.sin(angle));
      profile.closePath();keys.push(stone(profile,.24));
    }
    for(let i=-3;i<=3;i++){
      const cx=x+span*i;
      box(pier,cx,y,deck*.5,span-2*r,5.6,deck);
      box(basalt,cx,y,.65,2.54,6.4,1.3);
      box(cap,cx,y,spring-.15,2.34,6.22,.39);
      bounds(cx,y,2.54,6.4,0,1.3);
      bounds(cx,y,1.98,6,1.3,deck);
      bounds(cx,y,2.34,6.22,spring-.35,spring+.05);
      if(i===3)continue;
      const mid=cx+span*.5;
      item(spandrel,pier,mid,y,0,1,1,1);
      for(const side of [-1,1])for(const [k,key] of keys.entries())
        item(key,k%3===0?trim:cap,mid,y+side*2.86,0,1,1,1);
      // Conservative curved soffit sampled in narrow strips. Keep the center navigable.
      for(let k=0;k<14;k++){
        const w=2*r/14,dx=-r+(k+.5)*w;
        const base=spring+Math.sqrt(Math.max(0,r*r-(Math.abs(dx)+w/2)**2));
        bounds(mid+dx,y,w,6,base,deck);
      }
    }
    for(const side of [-1,1]){
      box(pier,x+side*38,y,deck/2,5.2,5.6,deck);
      bounds(x+side*38,y,5.2,5.6,0,deck);
      box(metal,x,y+side*1.1,deck+.51,81,.16,.16);
      box(cap,x,y+side*2.75,deck+.7,81,.19,.85);
      box(metal,x,y+side*2.75,deck+1.53,81,.13,.12);
      for(let n=-20;n<=20;n++)box(metal,x+2*n,y+side*2.75,deck+1.18,.08,.09,.75);
      bounds(x,y+side*2.75,81,.2,deck+.48,deck+1.59);
    }
    box(cap,x,y,deck+.07,81,6.24,.36);
    for(let j=-40;j<=40;j++)box(bark,x+j,y,deck+.34,.31,4,.18);
    bounds(x,y,81,6.24,deck-.11,deck+.59);
    // Stationary electric train. Its collision envelope spans the carriages.
    for(const offset of [-12,0,12]){
      const cx=x+offset+6;
      box(black,cx,y,deck+.84,10.9,2.65,.51);
      box(train,cx,y,deck+2.51,11.75,3.19,3.02);
      box(trim,cx,y,deck+4.08,11.63,3.12,.23);
      box(metal,cx,y,deck+4.36,5.9,1.63,.35);
      for(const side of [-1,1]){
        box(blue,cx+side*5.88,y,deck+2.97,.06,2.85,1.24);
        box(cap,cx,y+side*1.61,deck+1.91,11.68,.04,.21);
        for(let w=-3;w<=3;w++)
          box(w===1||w===-3?lit:blue,cx+1.55*w,y+side*1.61,deck+2.98,1.32,.06,1.22);
        box(lampAmber,cx+5.92,y+side*1.14,deck+1.45,.12,.32,.27);
      }
      bounds(cx,y,12,3.3,deck+.58,deck+4.54);
    }
  }
  // Give each forecourt a clear entry, paved centerline, planted flanks and lights.
  const willow=mat(0x395b3e),laurel=mat(0x6a923e),gold=mat(0xbb9e49);
  const plazaStone=mat(0x898984,{map:concrete.map,normalMap:concrete.normalMap,roughness:.8});
  const pavedEdge=mat(0xbfb7a6);
  function grove(x,y,i){
    const h=3.4+.65*Math.cos(i*10);
    box(bark,x,y,h/2,.37,.37,h);
    bounds(x,y,.45,.45,0,h);
    for(let j=0;j<8;j++){
      const a=j*2.4+i;
      const tint=[willow,greens[2],i%3===0?gold:laurel,leaf][j%4];
      item(ball,tint,x+Math.cos(a)*.88,y+Math.sin(a)*.85,h+j*.27,1.4,1.35,1.68,a);
    }
    bounds(x,y,4.6,4.56,h-1.68,h+3.58);
  }
  function esplanade(x,y){
    for(const s of [-1,1]){
      floorBox(grass,x+s*29.7,y,5.6,51,.095);
      floorBox(pavedEdge,x+s*33.45,y,.7,54,.13);
      for(let i=-2;i<=2;i++)grove(x+s*30,y+11*i,i+(s>0?5:1));
      floorBox(grass,x+s*17,y-21.7,17,5,.104);
      for(let k=-8;k<=8;k++){
        const h=.37+.17*Math.cos(k*5);
        item(ball,k%3?laurel:willow,x+s*17+k,y-22.8,h,.8,.87,h,.6*k);
      }
      bounds(x+s*17,y-22.8,17.6,1.8,0,1.1);
      for(const k of [-1,1]){
        const a=x+s*17+k*6.8;
        box(metal,a,y-21.2,1.8,.16,.16,3.6);
        box(lampAmber,a,y-21.2,3.64,.43,.43,.67);
        box(basalt,a,y-21.2,4,.52,.52,.12);
        bounds(a,y-21.2,.52,.52,0,4.06);
      }
      for(let j=-8;j<=8;j++)box(pavedEdge,x+s*6.9,y+j*3,.066,.19,2.82,.01);
    }
    for(let j=0;j<=2;j++)box(pavedEdge,x,y-26+j*2,.066,13.6,.16,.01);
  }
  for(const site of landmarks){
    const {type,x,y}=site;
    if(type==='arcade'){
      railArcade(x,y);
      for(const side of [-1,1])for(let i=-9;i<=9;i++)
        if(i&&Math.abs(i)!==3&&Math.abs(i)!==4)grove(x+side*37,y+12*i,i);
      continue;
    }
    // Separate forecourts from the roadway. Keep the approaches walkable.
    floorBox(plazaStone,x,y,68,54,.06);
    esplanade(x,y);
    if(['gable','mansard','gothic'].includes(type))historicQuarter(type,x,y);
    else if(['courtyard','roof'].includes(type))gardenQuarter(type,x,y);
    else modernQuarter(type,x,y);
  }
  // Distant skyline entirely outside the flyable area. It never obstructs
  // a route and uses a private random stream so street traffic is unchanged.
  let salt=1053;
  const roll=()=>((salt=(Math.imul(salt,1664525)+1013904223)>>>0)/4294967296);
  const cladding=[0x596b7f,0x8d9194,0x63808c,0x576a75,0xa68c77].map(c=>mat(c));
  const silhouette=mat(0x2c434e,{roughness:.41,metalness:.44});
  for(const side of [-1,1])for(let row=0;row<2;row++){
    for(let n=-19;n<=19;n++){
      const x=n*24+(row?10:0),y=side*(300+row*35+roll()*8);
      const w=12+roll()*10,h=8+roll()*(row?58:23),skin=cladding[Math.floor(roll()*5)];
      box(skin,x,y,h/2,w,19,h);
      box(silhouette,x+1,y,h+1,w*.57,12,2);
      for(let k=3;k<h-1;k+=3.5)
        box(roll()>.95?lit:silhouette,x,y-side*9.55,k,w-.84,.12,1.5);
    }
    for(let n=-11;n<=11;n++){
      const x=side*(440+row*27),y=n*26+(row?13:0);
      const h=9+roll()*(row?38:18),skin=cladding[Math.floor(roll()*5)];
      box(skin,x,y,h/2,19,21,h);box(silhouette,x,y,h+.6,10,16,1.2);
      for(let k=3;k<h-1;k+=4.2)box(silhouette,x-side*9.55,y,k,.12,19,1.9);
    }
  }
}
