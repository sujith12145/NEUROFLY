// City actors share a clock with arena motion, including pause and reset.
// Vehicle bounds are for the interactive city, separate from MuJoCo trials.
function createStreetLife() {
  const actors = new T.Group();
  actors.name = "Street life";
  scene.add(actors);
  const tau = Math.PI * 2;
  const batches = [];
  const transform = new T.Object3D();
  const tint = new T.Color();
  let range = 95;

  // Each shape has one draw call regardless of actor count. Visibility is
  // decided by the actor's position so parts never disappear independently.
  function batch(name, geometry, material, capacity, shadows = true) {
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.count = 0;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0, tint.setHex(0xffffff));
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    batches.push(mesh);
    actors.add(mesh);
    return mesh;
  }

  function place(mesh, color, x, y, z, width, depth, height, yaw = 0, pitch = 0, roll = 0) {
    transform.position.set(x, y, z);
    transform.rotation.set(roll, pitch, yaw, "ZYX");
    transform.scale.set(width, depth, height);
    transform.updateMatrix();
    mesh.setMatrixAt(mesh.count, transform.matrix);
    mesh.setColorAt(mesh.count, tint.setHex(color));
    mesh.count++;
  }

  // Loft a body along its longitudinal axis. Each section supplies x,
  // half-width, lower and upper edges, and the width of the roof.
  function shell(sections) {
    const vertices = [], triangles = [];
    for (const [x, width, bottom, top, roof] of sections) {
      const bevel = (top - bottom) * .16;
      for (const side of [1, -1]) {
        const ring = [[width, bottom + bevel], [roof, top - bevel],
                      [roof * .91, top], [width * .86, bottom]];
        const order = side === 1 ? [3, 0, 1, 2] : [2, 1, 0, 3];
        for (const i of order) vertices.push(x, side * ring[i][0], ring[i][1]);
      }
    }
    const end = 8 * (sections.length - 1);
    for (let base = 0; base < end; base += 8) {
      for (let i = 0; i < 8; i++) {
        const a = base + i, b = base + (i + 1) % 8;
        triangles.push(a, b, a + 8, b, b + 8, a + 8);
      }
    }
    for (let i = 1; i < 7; i++) {
      triangles.push(0, i + 1, i, end, end + i, end + i + 1);
    }
    const shape = new T.BufferGeometry();
    shape.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    shape.setIndex(triangles);
    shape.computeVertexNormals();
    return shape;
  }

  const lacquer = mat(0xffffff, {metalness:.37, roughness:.27});
  const fabric = mat(0xffffff, {roughness:.87});
  // At the highest visibility setting there are at most four roads, two
  // directions and nine moving cars per lane, plus the parked fleet.
  const parking = scene.userData.parking || [];
  const capacity = 72 + parking.length;
  const axleOffset = 1.48, tireRadius = .405, archRadius = .456;
  const body = [[-2.31,.77,.42,.87,.72],[-2.19,.93,.33,1.02,.89]];
  for(const axle of [-axleOffset,axleOffset]){
    // Cut a wheel opening into the loft itself. The inset chassis closes
    // the back of the wheel well without covering either sidewall.
    body.push([axle-archRadius-.012,.98,.30,1,.93]);
    for(let step=0;step<=14;step++){
      const angle=Math.PI*(1-step/14);
      const bottom=tireRadius+archRadius*Math.sin(angle);
      body.push([axle+archRadius*Math.cos(angle),.99,bottom,1,.93]);
    }
    body.push([axle+archRadius+.012,.98,.30,1,.93]);
  }
  body.push([2.05,.96,.33,.93,.88],[2.30,.78,.40,.79,.73]);
  const cars = batch("Enamel bodies", shell(body), lacquer, capacity);
  const cabins = batch("Tinted glass", shell([
    [-1.84,.83,.92,1.05,.81], [-1.04,.90,.96,1.57,.71], [-.68,.90,.96,1.64,.70],
    [.40,.90,.93,1.61,.69], [1.24,.84,.91,.99,.81]
  ]), mat(0xffffff, {metalness:.43, roughness:.15}), capacity);

  // Revolve the tread profile about the transverse Y axle. Build the rim,
  // spokes and hub into the same indexed mesh so they always roll together.
  function wheelGeometry(detail){
    const vertices=[],normals=[],colors=[],triangles=[];
    function add(part,hex){
      const base=vertices.length/3;
      vertices.push(...part.attributes.position.array);
      normals.push(...part.attributes.normal.array);
      tint.setHex(hex);
      for(let i=0;i<part.attributes.position.count;i++)colors.push(tint.r,tint.g,tint.b);
      for(const index of part.index.array)triangles.push(base+index);
    }
    function turn(points,color){
      add(new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),detail?36:20),color);
    }
    const tread=detail?[
      [.405,-.058],[.394,-.055],[.394,-.041],[.405,-.038],
      [.405,.038],[.394,.041],[.394,.055],[.405,.058]
    ]:[];
    turn([[0,-.119],[.379,-.119],[tireRadius,-.095],...tread,
      [tireRadius,.095],[.398,.118],[.375,.135],[.326,.143],[.246,.136]],0x151a20);
    turn([[.256,.133],[.256,.145],[.225,.145],[.218,.126]],0xcad1d2);
    turn([[.222,.126],[0,.126]],0x202835);
    for(let i=0;i<5;i++){
      const face=new T.BoxGeometry(.046,.014,.2).translate(0,.14,.135);
      add(face.rotateY(tau*i/5),0xe0e4e3);
    }
    turn([[.078,.126],[.078,.15],[.06,.155],[0,.155]],0xa6b3bd);
    if(detail){
      turn([[.042,.155],[0,.157]],0x222932);
      // A single valve gives the viewer a non-repeating rotation reference.
      add(new T.BoxGeometry(.023,.012,.041).translate(.095,.146,.207),0x14191d);
    }
    const geo=new T.BufferGeometry();
    for(const [name,array] of [["position",vertices],["normal",normals],["color",colors]])
      geo.setAttribute(name,new T.Float32BufferAttribute(array,3));
    geo.setIndex(triangles);
    return geo;
  }
  const rubber=mat(0xffffff,{vertexColors:true,roughness:.58,metalness:.15});
  const wheels=batch("Road wheels",wheelGeometry(true),rubber,capacity*4);
  const farWheels=batch("Distant road wheels",wheelGeometry(false),rubber,capacity*4);
  const lip=new T.Shape();
  lip.moveTo(-.493,-.093);
  lip.absarc(0,0,.493,Math.PI,0,true);
  lip.lineTo(.493,-.093);lip.lineTo(.437,-.093);
  lip.absarc(0,0,.437,0,Math.PI,false);
  lip.lineTo(-.437,-.093);lip.closePath();
  const molding=new T.ExtrudeGeometry(lip,{depth:.18,curveSegments:9,bevelEnabled:false})
    .translate(0,0,-.09).rotateX(Math.PI/2);
  const arches=batch("Wheel arches",molding,mat(0xffffff,{roughness:.59}),capacity*4);
  const trimParts = batch("Body trim", new T.BoxGeometry(), lacquer, capacity*22);
  const lamps = batch("Running lights", new T.BoxGeometry(), new T.MeshBasicMaterial({
    toneMapped:false
  }), capacity*4, false);
  const rounded = new T.SphereGeometry(1, 9, 7);
  const clothing = batch("Pedestrians", rounded, fabric, 2048);
  const insects = batch("Pollinators", new T.IcosahedronGeometry(1, 1), fabric, 100, false);
  const wings = batch("Gossamer", rounded, mat(0xffffff, {
    transparent:true, opacity:.48, roughness:.23, depthWrite:false
  }), 100, false);
  // Small contact shadows keep the wheels and shoes grounded when dynamic
  // shadow maps are disabled or only cover the immediate area around the fly.
  const gradient = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < 32 * 32; i++) {
    const x = ((i % 32) - 15.5) / 16;
    const y = (Math.floor(i / 32) - 15.5) / 16;
    gradient[4 * i + 3] = Math.round(125 * Math.max(0, 1 - x * x - y * y) ** 1.4);
  }
  const contactMap = new T.DataTexture(gradient, 32, 32);
  contactMap.magFilter = T.LinearFilter;
  contactMap.minFilter = T.LinearFilter;
  contactMap.needsUpdate = true;
  const shadows = batch("Contact shadows", new T.PlaneGeometry(), new T.MeshBasicMaterial({
    map:contactMap, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1
  }), capacity*5+100, false);

  const carColors = [0x214158, 0xe4b14b, 0x8a2730, 0xcacbc0, 0x2c5552, 0x98a8bc, 0x563c48];
  let dispatchVehicle;
  function car(x, y, direction, index, distance, detail, ambulance=false, time=0, parked=false) {
    const yaw = direction > 0 ? 0 : Math.PI;
    const color = ambulance ? 0xffffff : carColors[index % carColors.length];
    const height = parked ? 1.34 : index % 3 === 0 ? 1.13 : 1;
    place(shadows, 0xffffff, x, y, .009, 6.4, 3.1, 1);
    place(cars, color, x, y, 0, 1, 1, 1, yaw);
    place(trimParts, 0x151a21, x, y, .57, 3.98, 1.48, .54);
    if(ambulance){
      dispatchVehicle??=createDispatchVan(actors);
      dispatchVehicle(x,y,direction,time);
    }else{
      place(cabins, 0x263e4e, x, y, .94 * (1 - height), height>1 ? 1.07 : 1, 1, height, yaw);
      place(trimParts, color, x - direction * .26, y, .95 + .67 * height, 1.44, 1.29, .065);
    }
    for (const side of [-1, 1]) {
      if(!ambulance){
        place(lamps, parked?0xb6c3c9:0xfff0bd, x + direction * 2.204, y + side * .63, .746, .18, .33, .11, -side * direction * .22);
        place(lamps, parked?0x962632:0xf6372e, x - direction * 2.246, y + side * .64, .790, .16, .32, .145);
      }
      if (detail) {
        if(!ambulance){
          place(trimParts, 0x15202a, x - direction * .25, y + side * .806, .94+.33*height, .115, .108, .61 * height, 0, 0, side * .30/height);
          place(trimParts, color, x + direction * .78, y + side*.98, 1.091, .25, .23, .14);
          for(const panel of [-.74,.19])
            place(trimParts,0xbbc3ca,x+direction*panel,y+side*.967,.787,.215,.048,.038);
          place(trimParts,0x29313c,x-direction*.25,y+side*.964,.61,.018,.05,.57);
        }
        place(trimParts, 0x242930, x, y + side * .978, .355, 1.98, .065, .092);
      }
      for (const axle of [-1, 1]) {
        const hub = x + axle * axleOffset, track=y+side*.913;
        // World-space rolling axis is +Y in either lane. Flip the outward
        // face first, then use signed travel, including through city wraps.
        place(detail?wheels:farWheels,0xffffff,hub,track,tireRadius,1,1,1,
              0,distance/tireRadius,side<0?Math.PI:0);
        place(arches,ambulance?0xffffff:0x292f35,hub,y+side*.922,tireRadius,1,1,1);
        place(shadows,0xffffff,hub,track,.011,.94,.58,1);
      }
    }
    if (detail) {
      place(trimParts, 0x1a2227, x + direction * 2.30, y, .59, .035, 1.03, .22);
      place(trimParts, 0xebdbb1, x - direction * 2.31, y, .61, .037, .45, .155);
      for(const z of [.54,.625])
        place(trimParts,0x72818a,x+direction*2.321,y,z,.012,.96,.018);
    }
  }

  const jackets = [0xbf6440, 0x314660, 0xc89542, 0x1a6e64, 0xb8ac92, 0x5c4051];
  const skin = [0x995b3e, 0xb77450, 0xe1a27a, 0x754633];
  function pedestrian(x, y, floor, direction, index, distance) {
    const scale = .94 + .045 * (index % 4);
    const phase = distance / (1.31 * scale) * tau;
    const swing = Math.sin(phase);
    const coat = jackets[index % jackets.length];
    const face = skin[index % skin.length];
    const pants = index % 2 ? 0x293849 : 0x484543;
    const bob = .033 * swing * swing;
    const hip = .94 - bob;
    place(shadows, 0xffffff, x, y, floor + .009, 1.17, .72, 1);
    function limb(color, dx, dy, z, rx, ry, rz, angle = 0) {
      place(clothing, color, x + direction * scale * dx, y + scale * dy, floor + scale * z,
            rx * scale, ry * scale, rz * scale, 0, direction * angle);
    }
    limb(coat, 0, 0, hip + .29, .166, .237, .397, .06);
    limb(face, .034, 0, hip + .784, .135, .131, .178);
    limb(0x352a27, .005, 0, hip + .868, .15, .139, .116);
    for (const side of [-1, 1]) {
      const thigh = .38 * swing * side;
      const lift = Math.max(0, side * Math.cos(phase));
      const knee = thigh - .6 * lift;
      const kneeX = .428 * Math.sin(thigh);
      const kneeZ = hip - .428 * Math.cos(thigh);
      const footX = kneeX + .421 * Math.sin(knee);
      const footZ = kneeZ - .421 * Math.cos(knee);
      limb(pants, kneeX / 2, side * .101, (hip + kneeZ) / 2, .097, .096, .278, -thigh);
      limb(pants, (kneeX + footX) / 2, side * .101, (kneeZ + footZ) / 2, .073, .073, .26, -knee);
      limb(0x282429, footX + .056, side * .101, footZ - .024, .151, .086, .068);
      limb(coat, -.29 * Math.sin(thigh), side * .233, hip + .277, .072, .075, .333, thigh);
      limb(face, -.569 * Math.sin(thigh), side * .233, hip + .56 - .574 * Math.cos(thigh), .064, .065, .081);
    }
  }

  // All quality settings use identical traffic. Keep a stable order so the
  // movement integrator can identify each car across successive observations.
  const fleet = [], bounds = [];
  for (let road = -3; road <= 3; road++) {
    for (const side of [-1, 1]) {
      // The main avenue and harbour freight corridor have wider carriageways.
      const lane = road * 84 + side * (road === 0 || road === -2 ? 6.9 : 3.6);
      const offset = (road + 3) * 53 + (side > 0 ? 11 : 0);
      for (let i = 0; i < 24; i++) {
        const index = i + offset;
        fleet.push({index, side, start:i * 35 + offset, speed:side > 0 ? 8.4 : 7.1});
        bounds.push([0, lane, 2.33, 1.10, index % 3 === 0 ? 1.75 : 1.66]);
      }
    }
  }

  // The returned arrays are reused on the next call to avoid per-step garbage.
  function vehicleBounds(time) {
    for (let i = 0; i < fleet.length; i++) {
      const {side, start, speed} = fleet[i];
      bounds[i][0] = side * (420 - ((start + time * speed) % 840));
    }
    return bounds;
  }

  function update(time, flyState, ambulanceIndex=-1) {
    if(dispatchVehicle)dispatchVehicle.group.visible=false;
    for (const mesh of batches) mesh.count = 0;
    const {x, y} = flyState;
    vehicleBounds(time);
    for (let i = 0; i < fleet.length; i++) {
      const [cx, cy] = bounds[i];
      if (Math.abs(cy - y) > range) continue;
      const distance = Math.hypot(cx - x, cy - y);
      if (distance >= range) continue;
      const {side, index, speed} = fleet[i];
      car(cx, cy, -side, index, -side * time * speed, distance < 35,i===ambulanceIndex,time);
    }
    for(let i=0;i<parking.length;i++){
      const [cx,cy]=parking[i];
      const distance=Math.hypot(cx-x,cy-y);
      if(distance<range)car(cx,cy,i%2?1:-1,i,0,distance<35,false,0,true);
    }
    for (let road = -3; road <= 3; road++) {
      const center = road * 84;
      if (Math.abs(y - center) > range + 16) continue;
      for (const side of [-1, 1]) {
        const offset = (road + 3) * 53 + (side > 0 ? 11 : 0);
        const stride = time * (side > 0 ? 1.37 : 1.52);
        for (let i = 0; i < 42; i++) {
          const px = side * ((i * 20 + stride + offset) % 840 - 420);
          const sidewalk = road === 0 && Math.abs(px) < 100;
          const py = center + side * (road === 0 ? 15.8 : road === -2 ? 9.3 : 7.5);
          if (Math.hypot(px - x, py - y) < range * .68) {
            pedestrian(px, py, sidewalk ? .36 : 0, side, i + offset, stride + i * .38);
          }
        }
      }
    }
    // Keep decorative insects out of the relay's close-ups of the tracked fly.
    for (let i = -9; ambulanceIndex < 0 && i <= 9; i++) {
      const px = i * 10 + 2.6 * Math.sin(time * 1.2 + i);
      const py = 9 * Math.cos(i * 8) + 1.7 * Math.sin(time * 1.7 + i);
      if (Math.hypot(px - x, py - y) > 35) continue;
      const pz = 2.25 + .67 * Math.cos(time * 2.7 + i * 3);
      const beat = .38 + .7 * Math.sin(time * 39 + i);
      place(insects, 0x463626, px, py, pz, .10, .048, .046);
      for (const side of [-1, 1]) {
        place(wings, 0xe9f4f7, px, py + side * .081, pz + .04, .049, .097, .013, 0, 0, side * beat);
      }
    }
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  function setQuality(value) {
    range = value === "high" ? 146 : value === "low" ? 49 : 95;
  }

  return {update, setQuality, vehicleBounds};
}
