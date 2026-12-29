// Two planted blocks. All dimensions, including the clear passage through the
// front wing, are in city units. Plant placement is independent of the city RNG.
function gardenQuarter(type,x,y){
  const tau=Math.PI*2;
  const pale=mat(0xe5d5ac),soil=mat(0x684437),cedar=mat(0xb97d46);
  const moss=mat(0x52813d),lime=mat(0x9ab44d),pine=mat(0x295b40);
  const bloom=mat(type==="roof"?0xefaf40:0xde6375);
  const crowns=[pine,moss,leaf,lime];
  const slab=(m,u,v,z,w,d,h,r=0)=>box(m,x+u,y+v,z,w,d,h,r);
  const block=(u,v,w,d,b,t)=>bounds(x+u,y+v,w,d,b,t);
  const bush=(m,u,v,z,a,b,h,angle=0)=>item(ball,m,x+u,y+v,z,a,b,h,angle);
  function canopy(u,v,z,size,index){
    const wood=type==="roof"?cedar:bark;
    slab(wood,u,v,z+1.57*size,.34*size,.34*size,3.14*size);
    block(u,v,.34*size,.34*size,z,z+3.14*size);
    for(let k=0;k<5;k++){
      const turn=k*tau/5+index;
      bush(crowns[(index+k%2)%4],u+.68*size*Math.cos(turn),v+.68*size*Math.sin(turn),
        z+(3.42+.32*Math.sin(2*turn))*size,1.13*size,.97*size,1.34*size,turn);
    }
    bush(crowns[(index+1)%4],u,v,z+4.47*size,1.19*size,1.21*size,1.08*size);
    block(u,v,3.62*size,3.62*size,z+1.76*size,z+5.55*size);
  }
  // Run a facade left to right, with its outward normal along local -Y.
  function facade(cx,cy,length,angle,fn){
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const place=(m,s,z,w,h,off,d)=>slab(m,cx+dx*s+dy*off,cy+dy*s-dx*off,z,w,d,h,angle);
    fn(place,length);
  }
  if(type==="courtyard"){
    const zinc=mat(0x465864,{roughness:.49,metalness:.48});
    const course=13.4;
    // Low cornices on the four-storey wings keep the parterres visible.
    function wing(u,v,w,d,bottom=0){
      slab(pale,u,v,(course+bottom)/2,w,d,course-bottom);
      slab(trim,u,v,course+.06,w+.42,d+.42,.26);
      slab(zinc,u,v,course+.31,w+.18,d+.18,.25);
      block(u,v,w+1,d+1,bottom,course+.44);
    }
    wing(0,12.5,48,7);
    for(const side of [-1,1]){
      wing(20.5*side,0,7,18);
      wing(15*side,-12.5,18,7);
    }
    wing(0,-12.5,12,7,8.55);
    // A swept elliptical soffit leaves 6.5 units clear at the jambs and 8.5
    // at the crown. Eight matching spans let low flights pass under the vault.
    const soffit=u=>6.5+2*Math.sqrt(Math.max(0,1-(u/6)**2));
    const opening=new T.Shape();
    opening.moveTo(-6,8.55);
    for(let i=0;i<=32;i++){
      const u=-6*Math.cos(Math.PI*i/32);
      opening.lineTo(u,soffit(u));
    }
    opening.lineTo(6,8.55);opening.closePath();
    const vault=new T.ExtrudeGeometry(opening,{depth:7,bevelEnabled:false})
      .translate(0,0,-3.5).rotateX(Math.PI/2);
    item(vault,trim,x,y-12.5,0,1,1,1);
    for(let i=0;i<8;i++){
      const u=-5.25+i*1.5;
      block(u,-12.5,1.5,7,soffit(Math.abs(u)+.75),8.55);
    }
    for(const side of [-1,1]){
      for(let k=0;k<3;k++){
        const v=-15.7+3.2*k;
        slab(trim,side*6.06,v,3.21,.54,.56,6.42);
        slab(pale,side*6.06,v,6.39,.78,.79,.32);
        slab(lampAmber,side*5.77,v,4.55,.12,.26,.44);
      }
    }
    for(const v of [-16.12,-8.88]){
      slab(pale,0,v,8.62,.68,.34,.74);
      slab(cedar,0,v,8.55,.31,.36,.35);
    }
    function bays(put,len){
      const count=Math.round(len/3.37),pitch=len/count;
      for(const h of [.39,3.43,9.84,12.98])put(trim,0,h,len,.23,.105,.24);
      for(let i=0;i<count;i++){
        const s=(i+.5)*pitch-len/2;
        for(let level=0;level<4;level++){
          const h=1.93+3.11*level;
          put(trim,s,h,1.91,2.49,.052,.13);
          put((3*i+level*5)%9===1?lit:glass,s,h,1.57,2.21,.135,.08);
          put(pale,s,h,.087,2.26,.19,.065);
          put(pale,s,h+.49,1.62,.084,.19,.065);
          put(pale,s,h-1.16,2.04,.15,.2,.39);
          if(level===1){
            put(metal,s,h-.4,2.03,.09,.435,.085);
            for(let j=-2;j<=2;j++)put(metal,s+j*.44,h-.76,.045,.76,.431,.045);
          }
        }
      }
    }
    for(const side of [-1,1]){
      facade(15*side,-16,18,0,bays);
      facade(11.5*side,-9,11,Math.PI,bays);
      facade(24*side,0,32,side*Math.PI/2,bays);
      facade(17*side,0,18,-side*Math.PI/2,bays);
      for(let i=-1;i<=1;i++){
        const u=20.5*side,v=i*10.8;
        slab(brick,u,v,14.38,1.43,1.06,1.92);
        slab(trim,u,v,15.37,1.58,1.19,.23);
        block(u,v,1.58,1.19,13.83,15.49);
      }
    }
    facade(0,16,48,Math.PI,bays);facade(0,9,34,0,bays);
    for(const v of [-16.11,-8.89]){
      for(let i=-1;i<=1;i++){
        slab(i===0?lit:glass,3.52*i,v,11.12,2.2,.25,2.34);
        slab(pale,3.52*i,v,11.12,.11,.32,2.34);
        slab(trim,3.52*i,v,9.91,2.66,.48,.22);
      }
    }
    // Four formal parterres frame two crossing paths. Keep the south axis
    // open across the paved threshold and right up to the north facade.
    floorBox(sandstone,x,y,34,18,.065);
    floorBox(sandstone,x,y-12.5,12,7,.065);
    for(const s of [-1,1]){
      slab(trim,s*2.6,-3.5,.069,.2,25,.01);
      slab(trim,0,s*1.7,.069,34,.15,.01);
      for(const t of [-1,1]){
        const u=9.7*s,v=4.75*t;
        slab(moss,u,v,.195,11.7,4.94,.26);
        block(u,v,11.7,4.94,0,.325);
        for(const k of [-1,1]){
          slab(pine,u,v+k*2.17,.58,11.35,.49,.62);
          block(u,v+k*2.17,11.35,.49,.325,.89);
          slab(pine,u+k*5.42,v,.58,.51,4.03,.62);
          block(u+k*5.42,v,.51,4.03,.325,.89);
        }
        canopy(12.55*s,v,.325,1.05,s+t+2);
        canopy(6.15*s,v,.325,.84,s===t?1:2);
        for(let k=0;k<10;k++){
          const a=k*tau/10;
          bush(k%2?bloom:lime,9.25*s+1.68*Math.cos(a),v+1.22*Math.sin(a),.55,.55,.39,.41,a+Math.PI/2);
        }
        block(9.25*s,v,4.25,3.42,.325,.96);
      }
    }
    return;
  }
  // Layered office floors with a continuous soil section visible at the
  // edge, a timber promenade, four beds and an elevated photovoltaic array.
  const solar=mat(0x123962,{metalness:.69,roughness:.17});
  slab(basalt,0,0,5.85,43.2,25.2,11.7);
  block(0,0,44.94,26.94,0,11.88);
  for(let i=0;i<4;i++){
    const h=i*2.9;
    slab(pale,0,0,h+.2,44.94,26.94,.4);
    slab(metal,0,0,h+.44,44.52,26.52,.11);
    for(const side of [-1,1]){
      for(const [u,v,n,theta] of [[0,12.62*side,16,side===1?Math.PI:0],[21.62*side,0,9,side*Math.PI/2]]){
        facade(u,v,u?25.2:43.2,theta,(put,len)=>{
          const w=len/n;
          for(let k=0;k<n;k++){
            const s=(k+.5)*w-len/2;
            put((i*8+k*3)%17===2?lit:glass,s,h+1.64,w-.035,2.55,.07,.08);
            put(metal,s-w/2,h+1.65,.12,2.54,.14,.13);
            if((k+2*i)%7<3)put(cedar,s,h+1.65,.22,2.54,.44,.73);
          }
        });
      }
    }
  }
  slab(pale,0,0,11.72,44.94,26.94,.32);
  slab(soil,0,0,12.12,44.62,26.62,.48);
  slab(moss,0,0,12.42,44.52,26.52,.14);
  block(0,0,44.62,26.62,11.88,12.49);
  for(const s of [-1,1]){
    slab(pale,s*22.3,0,12.48,.34,26.93,1.24);
    slab(pale,0,s*13.3,12.48,44.6,.34,1.24);
    block(s*22.3,0,.34,26.93,11.86,13.1);
    block(0,s*13.3,44.6,.34,11.86,13.1);
  }
  for(let j=-31;j<=31;j++)slab(cedar,j*.68,0,12.53,.66,3.14,.08);
  for(let j=3;j<=18;j++)for(const side of [-1,1])slab(cedar,0,j*.68*side,12.53,3.14,.66,.08);
  block(0,0,42.86,3.14,12.49,12.57);block(0,0,3.14,25.14,12.49,12.57);
  for(const s of [-1,1])for(const t of [-1,1]){
    const u=s*11.7,v=t*7;
    slab(soil,u,v,12.65,18.42,9.2,.32);
    slab(t===s?lime:grass,u,v,12.86,18.1,8.9,.14);
    block(u,v,18.42,9.2,12.49,12.93);
    // A continuous border of flowering shrubs leaves the lawn accessible.
    for(let k=0;k<15;k++){
      const a=u+(k-7)*1.15;
      bush(crowns[(k+1)%4],a,v+t*3.62,13.21,.81,.68,.61,k);
      if(k%3===1)bush(bloom,a,v+t*3.54,13.66,.53,.43,.33,k);
    }
    block(u,v+t*3.62,17.72,1.5,12.93,14);
    if(s===1&&t===1)continue;
    for(let k=0;k<4;k++){
      const r=(k+1)*1.7+s*t;
      canopy(u+(k-1.5)*4.18,v+1.29*Math.cos(r)-.65*t,12.93,.78+.32*Math.sin(r)**2,k+1);
    }
  }
  for(let j=0;j<2;j++)for(let i=0;i<6;i++){
    const u=4.78+i*2.75,v=4.62+j*3.04;
    slab(metal,u,v,13.39,.31,.31,.92);
    slab(pale,u,v,13.88,2.69,2.76,.11);
    slab(solar,u,v,13.96,2.55,2.61,.08);
    for(let k=-1;k<=1;k++)slab(steelBlue,u+.63*k,v,14.01,.042,2.55,.025);
  }
  block(11.655,6.14,16.44,5.8,12.93,14.03);
}
