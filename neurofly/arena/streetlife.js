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
  const cars = batch("Enamel bodies", shell([
    [-2.31,.77,.42,.87,.72], [-2.19,.93,.33,1.02,.89], [-1.65,.99,.30,1.05,.93],
    [.95,.99,.30,1,.92], [2.05,.96,.33,.92,.88], [2.30,.78,.40,.79,.73]
  ]), lacquer, 72);
  const cabins = batch("Tinted glass", shell([
    [-1.84,.83,.92,1.05,.81], [-1.04,.90,.96,1.57,.71], [-.68,.90,.96,1.64,.70],
    [.40,.90,.93,1.61,.69], [1.24,.84,.91,.99,.81]
  ]), mat(0xffffff, {metalness:.43, roughness:.15}), 72);
  const wheel = new T.CylinderGeometry(1, 1, 1, 16).rotateX(Math.PI / 2);
  const wheels = batch("Tires and rims", wheel, mat(0xffffff, {roughness:.48}), 576);
  const trimParts = batch("Body trim", new T.BoxGeometry(), lacquer, 1536);
  const lamps = batch("Running lights", new T.BoxGeometry(), new T.MeshBasicMaterial({
    toneMapped:false
  }), 360, false);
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
  }), 160, false);

  const carColors = [0x214158, 0xe4b14b, 0x8a2730, 0xcacbc0, 0x2c5552, 0x98a8bc, 0x563c48];
  function car(x, y, direction, index, distance, detail) {
    const yaw = direction > 0 ? 0 : Math.PI;
    const color = carColors[index % carColors.length];
    const tall = index % 3 === 0;
    const height = tall ? 1.13 : 1;
    place(shadows, 0xffffff, x, y, .009, 6.4, 3.1, 1);
    place(cars, color, x, y, 0, 1, 1, 1, yaw);
    place(cabins, 0x263e4e, x, y, .94 * (1 - height), tall ? 1.07 : 1, 1, height, yaw);
    place(trimParts, color, x - direction * .26, y, .95 + .67 * height, 1.44, 1.29, .065);
    for (const side of [-1, 1]) {
      place(lamps, 0xfff0bd, x + direction * 2.204, y + side * .63, .746, .18, .33, .11, -side * direction * .22);
      place(lamps, 0xf6372e, x - direction * 2.256, y + side * .64, .790, .16, .32, .145);
      if (detail) {
        place(trimParts, 0x15202a, x - direction * .25, y + side * .806, 1.27, .115, .108, .61 * height, 0, 0, side * .30);
        place(trimParts, color, x + direction * .78, y + side, 1.091, .25, .23, .14);
        place(trimParts, 0x242930, x, y + side * .978, .39, 2.41, .065, .11);
      }
      for (const axle of [-1, 1]) {
        const hub = x + axle * 1.48;
        place(wheels, 0x131820, hub, y + side * .902, .405, .405, .255, .405);
        place(wheels, 0x8d9da5, hub, y + side * 1.031, .405, .26, .016, .26);
        if (detail) {
          for (let spoke = 0; spoke < 3; spoke++) {
            place(trimParts, 0x29333e, hub, y + side * 1.043, .405, .41, .014, .059,
                  0, (distance / .405) + spoke * Math.PI / 3);
          }
        }
      }
    }
    if (detail) {
      place(trimParts, 0x1a2227, x + direction * 2.30, y, .59, .035, 1.03, .22);
      place(trimParts, 0xebdbb1, x - direction * 2.31, y, .61, .037, .45, .155);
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

  function update(time, flyState) {
    for (const mesh of batches) mesh.count = 0;
    const {x, y} = flyState;
    vehicleBounds(time);
    for (let i = 0; i < fleet.length; i++) {
      const [cx, cy] = bounds[i];
      if (Math.abs(cy - y) > range) continue;
      const distance = Math.hypot(cx - x, cy - y);
      if (distance >= range) continue;
      const {side, index, speed} = fleet[i];
      car(cx, cy, -side, index, -side * time * speed, distance < 35);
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
    // The insects circle fixed points in the environment, independent of the camera.
    for (let i = -9; i <= 9; i++) {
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
