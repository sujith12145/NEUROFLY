// Historic landmarks use a local Z-up frame. The principal elevation faces
// south. Box details join the city's instance batches; shaped masonry and
// roof pieces are collected into a single triangle buffer per finish.
function historicQuarter(type,x,y){
  const limestone=mat(0xe0cfaf),slate=mat(0x334358,{roughness:.5,metalness:.22});
  const oak=mat(0x5e3929),clay=mat(0xa64732),patina=mat(0x558680,{metalness:.34});
  const cobalt=mat(0x224670,{emissive:0x235eae,emissiveIntensity:.85,roughness:.29});
  const gold=mat(0xe3aa51,{emissive:0xf29131,emissiveIntensity:.55,metalness:.43});
  const sides=[-1,1],tau=Math.PI*2;
  const block=(m,u,v,z,w,d,h)=>box(m,x+u,y+v,z,w,d,h);
  const limit=(u,v,w,d,b,t)=>bounds(x+u,y+v,w,d,b,t);
  const pieces=new Map();
  function face(m,points){
    if(!pieces.has(m))pieces.set(m,[]);
    const a=pieces.get(m);
    for(let i=1;i<points.length-1;i++)a.push(...points[0],...points[i],...points[i+1]);
  }
  // Extrude a convex profile along its short axis. Coordinates are in the
  // horizontal / vertical plane, with a quarter turn for the east facade.
  function solidProfile(m,profile,v,depth,side=false){
    const plane=offset=>profile.map(([u,z])=>side?[offset,-u,z]:[u,offset,z]);
    const a=plane(v-depth/2),b=plane(v+depth/2);
    let area=0;
    for(let i=0;i<a.length;i++){
      const [u,z]=profile[i],[u1,z1]=profile[(i+1)%a.length];
      area+=u*z1-u1*z;
    }
    if(area<0){a.reverse();b.reverse()}
    face(m,a);face(m,b.slice().reverse());
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      face(m,[a[i],b[i],b[j],a[j]]);
    }
  }
  function beam(m,a,b,width,v,depth,side=false){
    const du=b[0]-a[0],dz=b[1]-a[1],k=width/(2*Math.hypot(du,dz));
    const corner=(p,s)=>[p[0]+s*dz*k,p[1]-s*du*k];
    solidProfile(m,[corner(a,1),corner(b,1),corner(b,-1),corner(a,-1)],v,depth,side);
  }
  function taper(m,u,v,z,bottom,top,height,segments=8){
    const ring=(r,h)=>Array.from({length:segments},(_,i)=>{
      const a=(i+.5)*tau/segments;
      return [u+r*Math.cos(a),v+r*Math.sin(a),h];
    });
    const a=ring(bottom,z),b=ring(top,z+height);
    for(let i=0;i<segments;i++){
      const j=(i+1)%segments;
      face(m,top?[a[i],a[j],b[j],b[i]]:[a[i],a[j],b[i]]);
    }
    if(top)face(m,b);
    face(m,a.reverse());
  }
  function gable(width,depth,eave,rise,roof,frame){
    const a=width/2,h=eave+rise;
    solidProfile(limestone,[[-a,eave],[a,eave],[0,h]],0,depth);
    for(const s of sides){
      const e=[s*(a+.38),eave-.38*rise/a],r=[0,h];
      beam(roof,e,r,.34,0,depth+.76);
      for(const end of sides)beam(frame,e,r,.38,end*(depth/2+.37),.16);
      for(let k=1;k<10;k++){
        const f=k/10;
        block(frame,e[0]*f,0,h+(e[1]-h)*f+.18,.103,depth+.72,.105);
      }
    }
    block(frame,0,0,h+.16,.38,depth+.96,.28);
    // Stacked envelopes allow flight over the low sides of the roof.
    for(let i=0;i<5;i++)limit(0,0,(width+1.08)*(1-i/5),depth+1,
      eave-.6+(rise+1)*i/5,eave-.6+(rise+1)*(i+1)/5);
  }
  // Transfer a front elevation to all four walls without negative scales.
  function elevation(side,sign,r){
    return (m,a,z,w,d,h,out=0)=>{
      const edge=sign*(r+out);
      if(side)block(m,edge,a,z,d,w,h);
      else block(m,a,edge,z,w,d,h);
    };
  }
  function windowBay(draw,a,z,w,h,lamp,frame){
    draw(frame,a,z,w+.31,.16,h+.31,.055);
    draw(lamp?lit:glass,a,z,w,.1,h,.156);
    draw(frame,a,z,.075,.08,h,.23);
    draw(frame,a,z+.19*h,w,.08,.07,.23);
    draw(trim,a,z-h/2-.16,w+.55,.37,.18,.17);
  }

  if(type==='gable'){
    block(limestone,0,0,5,14,22,10);
    block(trim,0,0,.4,14.5,22.5,.8);
    limit(0,0,14.82,22.82,0,10);
    gable(14,22,10,6.2,clay,oak);
    for(const z of [4.85,9.87])block(oak,0,0,z,14.5,22.52,.3);
    for(const sign of sides){
      const front=elevation(false,sign,11),side=elevation(true,sign,7);
      for(const a of [-6.72,-2.26,2.26,6.72]){
        front(oak,a,5,.36,.3,10,.11);
      }
      for(const a of [-4.52,0,4.52]){
        windowBay(front,a,7.34,1.92,2.61,a===0,oak);
        if(a)windowBay(front,a,2.68,1.92,2.52,a<0,oak);
      }
      front(oak,0,2.12,3.46,.18,4.24,.13);
      for(let j=-3;j<=3;j++)front(bark,j*.445,2.08,.385,.12,3.85,.27);
      for(const a of [-.32,.32])front(gold,a,1.84,.15,.09,.47,.36);
      for(let j=-2;j<=2;j++){
        const h=6.08-Math.abs(j)*1.72;
        front(oak,j*1.91,10+h/2,.23,.22,h,.09);
      }
      for(const s of sides){
        beam(oak,[s*6.66,10.12],[s*1.84,13.02],.2,sign*11.22,.12);
        windowBay(front,s*.91,12.13,.86,1.52,true,oak);
      }
      for(let j=-2;j<=2;j++){
        for(const z of [2.7,7.38])windowBay(side,j*4.1,z,2.03,2.47,(j+sign+z)>7,oak);
      }
      for(let j=-3;j<=2;j++)side(oak,j*4.1+2.05,5,.25,.23,10,.11);
    }
  }else if(type==='mansard'){
    block(limestone,0,0,7.35,30,18,14.7);
    block(sandstone,0,0,1.96,30.18,18.18,3.92);
    for(const z of [.38,4.02,7.51,10.87,14.2,14.66])
      block(trim,0,0,z,30.83,18.83,z>14?.31:.2);
    limit(0,0,30.9,18.9,0,14.86);
    // A closed hip frustum with a broad horizontal zinc cap, pitched on all
    // four sides. The dormers physically project through the slate.
    const ring=(a,b,z)=>[[-a,-b,z],[a,-b,z],[a,b,z],[-a,b,z]];
    const low=ring(15.23,9.23,14.77),high=ring(13,7,19.8);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      face(slate,[low[i],low[j],high[j],high[i]]);
    }
    block(metal,0,0,19.84,26.4,14.4,.25);
    for(let i=0;i<4;i++)limit(0,0,30.52-i*1.1,18.52-i*1.1,
      14.77+1.3*i,14.77+1.3*(i+1));
    for(const sign of sides){
      for(const side of [true,false]){
        const edge=side?15:9;
        const draw=elevation(side,sign,edge),n=side?2:3;
        for(let i=-n;i<=n;i++){
          const a=i*(side?3.34:4.12);
          draw(trim,a,2.06,2.77,.3,3.78,.16);
          draw(i===0?oak:glass,a,2.04,2.31,.12,3.31,.29);
          draw(metal,a,2.04,.096,.07,3.3,.38);
          draw(lampAmber,a,3.51,2.28,.06,.085,.39);
          for(let level=0;level<3;level++){
            const z=5.79+3.39*level;
            windowBay(draw,a,z,1.89,2.47,(i+level+sign)%3===0,trim);
            draw(limestone,a,z+1.52,2.54,.26,.17,.18);
          }
          if(side&&Math.abs(i)===2)continue;
          const dormer=elevation(side,sign,edge-.52);
          dormer(limestone,a,16.2,2.32,1.55,2.84,-.64);
          windowBay(dormer,a,16.3,1.48,1.95,i%3===0,metal);
          const c=side?-a:a;
          solidProfile(limestone,[[c-1.26,17.58],[c+1.26,17.58],[c,18.3]],
            sign*(edge-1.32),2.02,side);
          for(const s of sides)beam(trim,[c+s*1.33,17.58],[c,18.34],
            .15,sign*(edge-.275),.14,side);
          if(side)limit(sign*(edge-.91),a,1.5,2.84,14.78,18.46);
          else limit(a,sign*(edge-.91),2.84,1.5,14.78,18.46);
        }
        const span=side?17.82:29.8;
        for(const z of [4.37,11.13]){
          draw(limestone,0,z,span,1.25,.22,.52);
          for(const h of [.27,1.01])draw(metal,0,z+h,span,.1,.094,1.03);
          const count=Math.ceil(span/.42);
          for(let j=0;j<=count;j++)draw(metal,span*(j/count-.5),z+.61,.05,.07,.83,1.03);
          if(side)limit(sign*15.57,0,1.2,span+.08,z-.12,z+1.09);
          else limit(0,sign*9.57,span+.08,1.2,z-.12,z+1.09);
        }
      }
      block(sandstone,sign*9.6,2,20.63,2.65,1.47,1.72);
      block(trim,sign*9.6,2,21.56,2.93,1.67,.2);
      for(let k=-1;k<=1;k++)taper(clay,sign*9.6+k*.83,2,21.64,.23,.19,.64);
      limit(sign*9.6,2,2.94,1.7,19.9,22.3);
    }
  }else if(type==='gothic'){
    // A lancet with two intersecting circular arcs, recessed glazing and
    // continuous projecting stone voussoirs around the arch.
    function lancet(c,v,b,w,h,side=false,door=false){
      const f=side?-c:c,sign=Math.sign(v),d=elevation(side,sign,Math.abs(v));
      const spring=b+h-.8660254*w;
      const pane=door?oak:cobalt;
      d(pane,c,(b+spring)/2,w,.14,spring-b,.1);
      d(trim,c,(b+spring)/2,.1,.14,spring-b,.21);
      for(const s of sides){
        d(limestone,c+s*w/2,(b+spring)/2,.22,.31,spring-b,.18);
        let last=[f+s*w/2,spring];
        for(let i=1;i<=7;i++){
          const a=Math.PI*i/21;
          const next=[f+s*w*(Math.cos(a)-.5),spring+w*Math.sin(a)];
          const glassPoint=([a,z])=>side?[v+sign*.17,-a,z]:[a,v+sign*.17,z];
          const triangularPane=[[f,spring],last,next].map(glassPoint);
          face(pane,s*sign<0?triangularPane:triangularPane.reverse());
          beam(limestone,last,next,.25,v+sign*.2,.29,side);
          last=next;
        }
      }
      for(let i=1;i<4;i++)d(gold,c,b+(spring-b)*i/4,w-.16,.08,.07,.21);
    }
    block(sandstone,0,0,9.22,13,26,18.44);
    limit(0,0,13.84,26.86,0,18.44);
    gable(13,26,18.44,6.31,slate,trim);
    for(const s of sides){
      const tx=s*8.84;
      // Flanking bell towers with paired lancets and octagonal spires.
      block(limestone,tx,-9.76,12.32,5.97,6.92,24.64);
      for(const z of [.58,8.82,17.7,23.9,24.65])
        block(trim,tx,-9.76,z,6.62,7.58,.38);
      for(const z of [2.06,10.04,18.7])for(const i of sides){
        lancet(tx+i*1.17,-13.22,z,1.55,z>18?4.63:5.9);
        lancet(-9.76+i*1.31,s*11.825,z,1.55,z>18?4.63:5.9,true);
      }
      for(const a of sides)for(const b of sides){
        const u=tx+a*2.86,v=-9.76+b*3.26;
        block(trim,u,v,12.54,.72,.72,25.08);
        taper(limestone,u,v,25.08,.52,0,2.85);
      }
      limit(tx,-9.76,6.77,7.74,0,27.94);
      taper(slate,tx,-9.76,24.79,3.28,.22,13.17);
      taper(gold,tx,-9.76,37.95,.2,0,1.55);
      for(let j=0;j<4;j++){
        const a=6.64-j*1.52;
        limit(tx,-9.76,a,a,24.78+j*3.46,j===3?39.53:24.78+(j+1)*3.46);
      }
      // Low aisles, exterior piers and open flying buttresses.
      block(limestone,s*8.55,3.25,4.22,4.1,19.55,8.44);
      block(slate,s*8.55,3.25,8.5,4.46,19.86,.33);
      limit(s*8.55,3.25,4.9,20,0,8.73);
      for(let j=0;j<4;j++){
        const v=-3.36+j*4.61;
        lancet(v,s*6.5,10.05,2.34,6.98,true);
        lancet(v,s*10.6,1.46,2.17,5.53,true);
        const q=v+1.95;
        block(trim,s*14.56,q,5.48,1.28,1.37,10.96);
        block(limestone,s*14.56,q,1.05,1.8,1.8,2.1);
        taper(limestone,s*14.56,q,10.94,.87,0,3.56);
        limit(s*14.56,q,1.8,1.8,0,14.5);
        // Taper the underside up from each pier to leave open air beneath.
        for(let k=0;k<9;k++){
          const p=k/9,r=(k+1)/9;
          const lower=t=>7.75+7.5*Math.sqrt(t);
          solidProfile(limestone,[[s*(14.54-8.2*p),lower(p)],[s*(14.54-8.2*r),lower(r)],
            [s*(14.54-8.2*r),10.78+5.96*r],[s*(14.54-8.2*p),10.78+5.96*p]],q,.88);
        }
        beam(trim,[s*14.54,10.79],[s*6.34,16.75],.29,q,1.04);
        for(let k=0;k<3;k++)limit(s*(14.54-8.2*(k+.5)/3),q,2.96,1.08,
          7.74+7.5*Math.sqrt(k/3),10.96+5.96*(k+1)/3);
      }
    }
    for(const j of [-1,0,1])lancet(j*3.53,-13,.12,j?2.45:3.66,j?6.07:7.89,false,true);
    // Rose window: concentric stone and brass tracery surrounding stained glass.
    const rose=(a,r)=>[Math.cos(a)*r,13.36+Math.sin(a)*r];
    for(let j=0;j<32;j++){
      const a=tau*j/32,b=tau*(j+1)/32;
      const u=rose(a,4.4),v=rose(b,4.4);
      solidProfile(j%4<2?cobalt:patina,[[0,13.36],u,v],-13.08,.13);
      beam(limestone,u,v,.41,-13.19,.31);
      beam(trim,rose(a,3.56),rose(b,3.56),.17,-13.19,.26);
      beam(gold,rose(a,1.25),rose(b,1.25),.17,-13.18,.29);
      if(j%2===0)beam(limestone,rose(a,1.18),u,.165,-13.24,.24);
    }
    block(trim,0,-13.24,18.56,11.84,.37,.38);
    for(let j=-2;j<=2;j++)lancet(j*1.1,-13,19.13,.71,4.05-Math.abs(j)*1.02);
  }
  for(const [finish,vertices] of pieces){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    g.computeVertexNormals();
    if(finish.map){
      const normal=g.attributes.normal,uv=[];
      for(let i=0;i<normal.count;i++){
        const [u,v,z]=vertices.slice(3*i,3*i+3);
        uv.push((Math.abs(normal.getX(i))>.72?v:u)*.16,(Math.abs(normal.getZ(i))>.72?v:z)*.16);
      }
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    }
    item(g,finish,x,y,0,1,1,1);
  }
}
