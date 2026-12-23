// Fixed-wing rescue aircraft. All dimensions are in arena units, with +X
// forward, +Y port and Z up. The flight model owns pose and propeller angle.
function createPlaneScene(scene){
  const group=new T.Group(),body=new T.Group(),pivot=.59,tau=2*Math.PI;
  group.name="Relief aircraft";group.visible=false;
  scene.add(group);group.add(body);body.position.z=-pivot;
  const ivory=0xf4f2df,teal=0x067b81,navy=0x193545,black=0x122029,steel=0x96aab2;
  const amber=0xffa722,orange=0xff6417,glass=0x115679,blue=0x4199b8;
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.44,metalness:.17,side:T.DoubleSide});
  const signal=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const p=[],c=[],tint=new T.Color();
  // Batch the lofts, trim and hardware into a single draw per moving part.
  function vertex(point,color){
    tint.setHex(color);
    p.push(...point);c.push(tint.r,tint.g,tint.b);
  }
  function finish(name,surface=paint){
    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(p,3));
    geo.setAttribute("color",new T.Float32BufferAttribute(c,3));
    geo.computeVertexNormals();p.length=c.length=0;
    const mesh=new T.Mesh(geo,surface);
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=surface===paint;
    body.add(mesh);
    return mesh;
  }
  const circle=Array.from({length:24},(_,i)=>[Math.cos(i*tau/24),Math.sin(i*tau/24)]);
  // The same closed cross-section at successive stations defines a shell.
  // Separate faces give crisp paint boundaries, even on curved surfaces.
  function loft(stations,profile,point,color){
    const rows=stations.map(s=>profile.map(q=>point(s,q)));
    for(let i=0;i<rows.length-1;i++){
      for(let j=0;j<profile.length;j++){
        const k=(j+1)%profile.length,ink=color(stations[i],profile[j],i,j);
        for(const v of [rows[i][j],rows[i][k],rows[i+1][k],rows[i][j],rows[i+1][k],rows[i+1][j]])vertex(v,ink);
      }
    }
    for(const i of [0,rows.length-1]){
      const row=rows[i],ink=color(stations[i],profile[0],i,0);
      for(let j=2;j<row.length;j++){
        const face=[row[0],row[j-1],row[j]];
        if(!i)face.reverse();
        for(const v of face)vertex(v,ink);
      }
    }
  }
  const box=new T.BoxGeometry(),cylinder=new T.CylinderGeometry(.5,.5,1,20);
  const obj=new T.Object3D(),v=new T.Vector3();
  function part(geo,color,x,y,z,w,d,h,roll=0,pitch=0,yaw=0){
    obj.position.set(x,y,z);obj.scale.set(w,d,h);obj.rotation.set(roll,pitch,yaw,"ZYX");
    obj.updateMatrix();
    const {index,attributes}=geo;
    for(let i=0;i<index.count;i++){
      v.fromBufferAttribute(attributes.position,index.getX(i)).applyMatrix4(obj.matrix);
      vertex(v.toArray(),color);
    }
  }

  // Tapered monocoque, glazed canopy, cowling and spinner.
  const fuselage=([x,z,w,h],[y,r])=>[x,w*y,z+h*r];
  loft([[-1.19,.643,.025,.038,orange],[-1.04,.626,.07,.075,navy],
    [-.69,.602,.112,.12,ivory],[-.24,.58,.211,.19,ivory],[.37,.58,.223,.207,ivory],
    [.73,.58,.179,.171,orange],[.87,.58,.162,.154,navy],[.965,.58,.115,.113,steel],
    [1.065,.58,.102,.101,orange],[1.139,.58,.078,.077,amber],[1.194,.58,.009,.009,amber]],
    circle,fuselage,([,,,,coat],[,z])=>coat===ivory&&z<-.2?navy:coat);
  loft([[.16,.718,.112,.05,navy],[.304,.735,.162,.148,glass],[.44,.736,.163,.159,navy],
    [.46,.736,.163,.158,glass],[.63,.709,.139,.12,blue],[.747,.683,.094,.045,navy]],
    circle,fuselage,([,,,,coat])=>coat);
  // A rounded leading edge, camber, trailing hinge and narrow trailing edge.
  const foil=[[0,0],[.021,.47],[.085,.84],[.19,.97],[.32,1],[.45,.95],[.58,.82],
    [.755,.54],[.77,.43],[.9,.24],[1,.02],[.77,-.21],[.42,-.42],[.16,-.5],[.04,-.34]];
  const wingPoint=(side,y,[u,h])=>{
    const f=y/1.55;
    return [.38-.18*f*f-(.764-.366*f*f)*u,side*y,.755+.091*f+.069*(1-.44*f)*h];
  };
  for(const side of [1,-1]){
    loft([.12,.24,.29,.51,.598,.69,.78,.872,.955,1.07,1.115,1.335,1.38,1.48,1.55],
      foil,(y,q)=>wingPoint(side,y,q),(y,[u])=>{
        if(y>=1.48)return navy;
        if(y>=1.38)return orange;
        if(y>=1.335||y>=1.07&&y<1.115)return amber;
        if(u===.755||u<.021)return navy;
        if(y>=.51&&y<.955&&u>=.085&&u<.755){
          const cross=y>=.598&&y<.872&&u>=.19&&u<.58&&(u===.32||y===.69);
          return cross?ivory:teal;
        }
        if(y>=.24&&y<.29)return orange;
        return y>=1.115||u>=.77&&u<1?teal:ivory;
      });
    // Horizontal stabilizer and fin.
    loft([.015,.375,.415,.554],foil,(y,[u,h])=>[-.777-.23*y-(.37-.21*y)*u,side*y,.641+.034*h],
      (y,[u])=>y>=.415?orange:y>=.375||u>=.755&&u<1?navy:ivory);
    // Fixed main wheels, exposed hubs and shock struts.
    part(cylinder,navy,-.193,side*.266,.29,.042,.497,.042,-side*1.047);
    part(cylinder,steel,-.193,side*.348,.149,.049,.168,.049,-side*1.047);
    for(const [d,w,color] of [[.20,.072,black],[.117,.079,steel],[.066,.086,orange]]){
      part(cylinder,color,-.193,side*.376,.10,d,w,d);
    }
    for(let i=0;i<4;i++)part(box,black,.765+.024*i,side*(.176-.003*i),.594,.013,.012,.077,0,.19);
  }
  loft([.64,.816,.88,.959,.993,1.06],foil,(z,[u,h])=>[-.745-.57*(z-.64)-(.405-.47*(z-.64))*u,.04*h,z],
    (z,[u])=>u===.755?black:z>=.993?orange:z>=.959?ivory:z>=.816&&z<.88?amber:teal);
  part(cylinder,steel,.718,0,.251,.039,.36,.039,Math.PI/2);
  part(cylinder,black,.718,0,.078,.156,.052,.156);
  part(cylinder,steel,.718,0,.078,.084,.059,.084);
  finish("Airframe and gear");

  // Underbelly supply case, lid, tie-downs and relief markings.
  part(box,orange,.075,0,.284,.57,.323,.211);
  part(box,amber,.075,0,.381,.586,.331,.069);
  for(const side of [1,-1]){
    part(box,navy,.075+side*.192,0,.295,.046,.342,.241);
    for(const w of [.054,.15])part(box,ivory,.075,.162*side,.27,w,.007,.204-w);
  }
  const cargo=finish("Supply case");

  // Three swept blades, modelled in shaft-local coordinates.
  for(let i=0;i<3;i++){
    const a=i*tau/3;
    loft([.064,.164,.31,.367,.398,.429],foil,(r,[u,h])=>{
      const chord=.087-.126*r,offset=r*r*.19+(u-.5)*chord;
      return [(u-.5)*chord*(.8-r)+.009*h,r*Math.cos(a)-offset*Math.sin(a),r*Math.sin(a)+offset*Math.cos(a)];
    },r=>r>=.398?amber:r>=.367?ivory:black);
  }
  const prop=finish("Propeller");
  prop.position.set(1.017,0,.58);

  // Wing warnings wrap over both faces so that chase and overhead cameras
  // show the same fault. The tip light follows the reported control effort.
  const indicators=[1,-1].map(side=>{
    loft([1.025,1.105,1.153,1.25,1.303,1.41],foil,(y,[u,h])=>{
      const q=wingPoint(side,y,[u,h*1.13]);
      q[0]+=(.5-u)*.018;
      return q;
    },y=>y===1.105||y===1.25?black:0xff2a10);
    const warning=finish(side>0?"Left wing warning":"Right wing warning",signal);
    part(box,0xffffff,.018,1.551*side,.849,.205,.023,.043);
    const light=finish("Wingtip",new T.MeshBasicMaterial());
    return {warning,light};
  });
  return {group,update(s,enabled,time){
    group.visible=!!enabled&&s?.wings?.length===2;
    if(!group.visible)return;
    group.position.set(s.x,s.y,s.z+pivot);
    group.rotation.set(s.bank||0,s.pitch||0,s.heading,"ZYX");
    // The point model measures clearance at the level wheel plane. When
    // pitched or banked, use the lowest tyre as the contact point instead.
    // Keep the simulated angles and the recorded trajectory untouched.
    if(s.clearance<1){
      group.updateMatrix();
      const e=group.matrix.elements,dx=e[2],dy=Math.abs(e[6]),dz=e[10];
      const rim=dz-Math.hypot(dx,dz);
      const nose=.718*dx-.026*dy+.078*rim;
      const main=-.193*dx-.412*dy+.10*rim;
      const lowest=s.clearance+pivot*(1-dz)+Math.min(nose,main);
      group.position.z-=Math.min(0,lowest);
    }
    cargo.visible=s.payload==="onboard";
    prop.rotation.x=tau*s.wingCycle;
    indicators.forEach(({warning,light},i)=>{
      const wing=s.wings[i];
      warning.visible=wing.health<1;
      light.material.color.setHex(i===0?0xff3122:0x16ffab).multiplyScalar(.44+wing.power);
    });
  }};
}
