// Local +Z is up. The four lots share a palette and the city's instanced batches.
function modernQuarter(type,x,y){
  const palette=modernQuarter.palette??={
    ivory:mat(0xe1d3ad,{roughness:.71}),
    bronze:mat(0xba7a44,{metalness:.57,roughness:.36}),
    alloy:mat(0xc9d6d8,{metalness:.48,roughness:.29}),
    blue:mat(0x28718b,{metalness:.67,roughness:.14}),
    cyan:mat(0x63acb8,{metalness:.56,roughness:.19}),
    ink:mat(0x14354c,{metalness:.55,roughness:.23}),
    walkway:mat(0x528698,{metalness:.37,roughness:.14,transparent:true,opacity:.48,depthWrite:false}),
    copper:mat(0xb05431,{metalness:.26,roughness:.55})
  };
  const {ivory,bronze,alloy,blue,cyan,ink,walkway,copper}=palette;
  function block(m,cx,cy,z,w,d,h){box(m,x+cx,y+cy,z,w,d,h)}
  function volume(cx,cy,w,d,base,top){bounds(x+cx,y+cy,w,d,base,top)}

  // Build four oriented elevations. The outer edge of every fin, sill and
  // cap is inside the same envelope registered with the flight integrator.
  function elevations(cx,cy,w,d,draw){
    for(let face=0;face<4;face++){
      const side=face%2,sign=face<2?1:-1;
      const span=side?d:w,depth=side?w:d;
      function panel(m,t,inset,z,width,thick,height){
        const normal=depth/2-inset;
        if(side)block(m,cx+normal*sign,cy+t*sign,z,thick,width,height);
        else block(m,cx+t*sign,cy-normal*sign,z,width,thick,height);
      }
      draw(panel,span,face);
    }
  }
  if(type==="stepped"){
    // A wedding-cake silhouette. Each setback is an exposed terrace, including
    // the narrow setbacks at the crown, with individually supported floors.
    let base=0;
    for(const [w,d,stories] of [[34,23,3],[26,18,3],[19,14,3],[12,10,2],[7,6,1]]){
      const h=stories*3.13+.47,top=base+h;
      volume(0,0,w,d,base,top);
      block(ink,0,0,(base+top)/2,w-.68,d-.68,h);
      block(ivory,0,0,top-.24,w,d,.38);
      block(bronze,0,0,top-.025,w-.18,d-.18,.05);
      elevations(0,0,w,d,(panel,span,face)=>{
        const bays=Math.max(3,Math.round((span-1.8)/2.4)),pitch=(span-1.8)/bays;
        for(let i=0;i<=bays;i++){
          const lateral=(i-bays/2)*pitch;
          panel(ivory,lateral,.195,base+(h-.44)*.5,.48,.34,h-.44);
          panel(bronze,lateral,.034,base+(h-.44)*.5,.11,.068,h-.55);
        }
        for(const s of [-1,1])panel(ivory,s*(span/2-.37),.41,base+(h-.44)/2,.74,.82,h-.44);
        for(let floor=0;floor<stories;floor++){
          const z=base+3.13*floor;
          panel(steelBlue,0,.254,z+.26,span-1.51,.18,.49);
          for(let j=0;j<bays;j++){
            if((j+face*5+floor*3+stories)%7<2)
              panel(lit,(j+.5-bays/2)*pitch,.311,z+1.74,pitch-.54,.08,2.28);
          }
        }
        panel(lampAmber,0,.08,top-.53,span-.7,.062,.078);
      });
      base=top;
    }
    for(let n=0;n<3;n++){
      const span=4-n*1.1;
      block(n===2?lampAmber:bronze,0,0,base+.48,span,span,.96);
      volume(0,0,span,span,base,base+.96);
      base+=.96;
    }
  }else if(type==="glass"){
    // The reflective panels and the external aluminum grid stand proud of a
    // recessed service core. Floor spandrels remain visible behind the fins.
    const w=22,d=16,h=37;
    volume(0,0,w,d,0,h);
    block(ink,0,0,h/2,w-1.16,d-1.16,h);
    elevations(0,0,w,d,(panel,span,face)=>{
      const n=face%2?8:11,pitch=(span-.96)/n;
      for(let floor=0;floor<12;floor++){
        const base=floor*3;
        for(let j=0;j<n;j++){
          const lane=(j+.5-n/2)*pitch;
          const occupied=(floor*11+face*7+Math.floor(j/2)*5)%17<2;
          const pane=occupied?lit:(floor+face*2+j*3)%8<2?cyan:blue;
          panel(pane,lane,.48,base+1.58,pitch-.04,.14,2.65);
        }
        panel(alloy,0,.337,base+.19,span-.88,.17,.115);
        panel(metal,0,.395,base+.054,span-.93,.12,.108);
      }
      for(let j=0;j<=n;j++){
        const center=(j-n/2)*pitch,blade=j%3===0;
        panel(blade?alloy:steelBlue,center,blade?.25:.365,18.48,blade?.16:.092,blade?.5:.27,36.96);
      }
      panel(ink,0,.29,36.42,span-.21,.365,.84);
      panel(lampIce,0,.08,36.72,span-.24,.08,.09);
      panel(alloy,0,.12,36.90,span-.24,.22,.2);
    });
    block(alloy,0,0,36.905,w-.45,d-.45,.19);
    block(metal,-3,1,37.82,8,7,1.64);
    volume(-3,1,8,7,37,38.64);
    for(let j=-3;j<=3;j++)block(alloy,j-3,1,38.60,.38,6.6,.16);
    volume(-3,1,7,6.6,38.64,38.68);
  }else if(type==="bridge"){
    for(const side of [-1,1]){
      const cx=side*17.5,h=side===1?24:27;
      volume(cx,0,15,16,0,h);
      block(ink,cx,0,h/2,14.5,15.5,h);
      elevations(cx,0,15,16,(panel,span,face)=>{
        for(let floor=0;floor<h/3;floor++){
          const z=3*floor;
          panel(floor%3?concrete:copper,0,.15,z+.36,span-.08,.25,.72);
          if((floor+face)%3===1)panel(lit,side*2.17,.214,z+1.84,4.2,.104,2.08);
          if(floor%3===0)panel(lampAmber,0,.06,z+.77,span-.4,.08,.061);
        }
        for(let j=-3;j<=3;j++)
          panel(j%3?metal:copper,j*(span-.46)/6,.15,h/2,j%3?.185:.46,.3,h);
        panel(ivory,0,.155,h-.23,span-.08,.27,.46);
      });
      block(copper,cx,0,h-.176,14.5,15.5,.352);
    }
    // The span occupies the air above the avenue, leaving a 20 x 12.6
    // opening below the deck. Both ends are supported by the tower walls.
    volume(0,0,20,5,12.6,17.26);
    block(metal,0,0,12.91,20,5,.62);
    block(alloy,0,0,17.02,20,5,.48);
    for(const side of [-1,1]){
      block(walkway,0,side*2.26,15,20,.06,3.56);
      block(lampAmber,0,side*2.405,16.65,20,.09,.089);
      block(bronze,0,side*2.445,14.11,20,.1,.105);
      for(let j=-4;j<=4;j++)
        block(metal,j*2.14,side*2.38,15,.111,.24,3.58);
    }
    // Warren truss in front of the enclosed glazing. Reuse two geometries.
    const length=Math.hypot(2.39,3.55);
    for(const sign of [-1,1]){
      const strut=new T.BoxGeometry(.19,.14,length).rotateY(sign*Math.atan2(2.39,3.55));
      for(let j=0;j<4;j++)for(const side of [-1,1])
        item(strut,ivory,x-7.5+j*5-sign*1.21,y+side*2.404,15,1,1,1);
    }
  }else if(type==="tilted"){
    // The gallery is assembled from folded shells. Build faces directly in
    // the XZ plane to keep the cladding seams and ribbon windows on the folds.
    const surfaces=new Map();
    function face(material,a,b,c,d){
      if(!surfaces.has(material))surfaces.set(material,[]);
      surfaces.get(material).push(...a,...b,...c,...a,...c,...d);
    }
    function wing(points,front,back,skin,strips){
      const near=points.map(([u,z])=>[u,front,z]),far=points.map(([u,z])=>[u,back,z]);
      face(skin,...near);
      face(skin,...far.slice().reverse());
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        face(i===0?ink:i===2?alloy:skin,near[j],near[i],far[i],far[j]);
      }
      const interp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
      function point(u,v,gap){
        const [ax,az]=interp(interp(points[0],points[3],v),interp(points[1],points[2],v),u);
        return [ax,front-gap,az];
      }
      function band(m,u,v,s,t,gap){
        face(m,point(u,v,gap),point(s,v,gap),point(s,t,gap),point(u,t,gap));
      }
      for(let i=1;i<strips;i++){
        const a=i/strips;
        band(ink,.02,a-.004,.98,a+.004,.023);
      }
      band(ink,.026,.32,.974,.63,.05);
      for(let j=0;j<8;j++){
        const a=.04+.115*j;
        band(j===2?lit:j%3===0?cyan:blue,a,.34,a+.10,.61,.08);
      }
      band(lampIce,.023,.643,.977,.65,.06);
      // Intersect the convex elevation with vertical strips. A tilted wing
      // has open space under it and cannot use one solid ground-to-roof box.
      const xs=points.map(p=>p[0]),left=Math.min(...xs),right=Math.max(...xs);
      const n=Math.ceil((right-left)/1.2),width=(right-left)/n;
      for(let i=0;i<n;i++){
        const start=left+i*width,end=start+width;
        const heights=[];
        for(let j=0;j<4;j++){
          const a=points[j],b=points[(j+1)%4];
          if(a[0]>=start&&a[0]<=end)heights.push(a[1]);
          if(a[0]!==b[0])for(const edge of [start,end]){
            const f=(edge-a[0])/(b[0]-a[0]);
            if(f>=0&&f<=1)heights.push(interp(a,b,f)[1]);
          }
        }
        volume(start+width/2,(front+back-.08)/2,width,back-front+.08,Math.min(...heights),Math.max(...heights));
      }
    }
    block(ink,0,0,2.6,34,20,5.2);
    volume(0,0,34,20,0,5.2);
    for(let j=-5;j<=5;j++)block(alloy,j*3,-9.95,2.6,.17,.10,5.2);
    wing([[-13,3],[5,2],[13,26],[-19,18]],-2,12,copper,8);
    wing([[1,2],[19,4],[26,17],[-4,21]],-7,8,blue,9);
    wing([[-21,7],[-3,2],[5,10],[-26,16]],-11,5,alloy,6);
    wing([[-7,1],[13,4],[21,12],[-11,8]],-13,-2,ivory,4);
    for(const [material,positions] of surfaces){
      const geometry=new T.BufferGeometry();
      geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
      geometry.computeVertexNormals();
      item(geometry,material,x,y,0,1,1,1);
    }
  }
}
