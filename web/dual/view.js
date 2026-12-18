/* UR5e pair with parallel hands. Lighting adapted from Skydive in Robotics, MIT. */
(function () {
  'use strict';
  const T = THREE,
    { PI } = Math;
  const vec = (...args) => new T.Vector3(...args);
  const up = vec(0, 0, 1);
  const put = (parent, child, x = 0, y = 0, z = 0) => {
    child.position.set(x, y, z);
    parent.add(child);
    return child;
  };
  const group = (parent, ...p) => put(parent, new T.Group(), ...p);
  const surface = (color, roughness = 0.55, metalness = 0, extra = {}) =>
    new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const mesh = (parent, geometry, mat, ...p) => {
    const m = put(parent, new T.Mesh(geometry, mat), ...p);
    m.castShadow = m.receiveShadow = true;
    return m;
  };

  // Softened solid edges with planar UVs and a continuous edge normal.
  function rounded(w, d, h, r) {
    const g = new T.BoxGeometry(w, d, h, 5, 5, 5);
    const pos = g.attributes.position,
      n = g.attributes.normal;
    const dim = vec(w, d, h).multiplyScalar(0.5),
      core = dim.clone().subScalar(r);
    const a = vec(),
      b = vec(),
      c = vec();
    for (let i = 0; i < pos.count; i++) {
      a.fromBufferAttribute(pos, i);
      for (let k of ['x', 'y', 'z']) {
        const magnitude = Math.abs(a[k] / dim[k]);
        a[k] = Math.sign(a[k]) * (core[k] + (magnitude > 0.9 ? r : magnitude > 0.5 ? r * 0.56 : 0));
        b[k] = Math.sign(a[k]) * core[k];
      }
      c.copy(a).sub(b).normalize();
      a.copy(b).addScaledVector(c, r);
      pos.setXYZ(i, ...a.toArray());
      n.setXYZ(i, ...c.toArray());
    }
    // Reproject the UV coordinates on each of the six original faces.
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const side = Math.floor((6 * i) / pos.count);
      let s = side < 2 ? pos.getZ(i) / h : pos.getX(i) / w;
      let t = side < 2 || side >= 4 ? pos.getY(i) / d : pos.getZ(i) / h;
      uv.setXY(i, s + 0.5, t + 0.5);
    }
    return g;
  }
  function box(parent, mat, w, d, h, x = 0, y = 0, z = 0, r = 0) {
    return mesh(
      parent,
      r ? rounded(w, d, h, Math.min(w / 2, d / 2, h / 2, r)) : new T.BoxGeometry(w, d, h),
      mat,
      x,
      y,
      z,
    );
  }
  function cylinder(parent, mat, r, h, x = 0, y = 0, z = 0, segments = 48) {
    const obj = mesh(parent, new T.CylinderGeometry(r, r, h, segments), mat, x, y, z);
    obj.rotation.x = PI / 2;
    return obj;
  }
  function paint(w, h, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }
  const shade = paint(128, 128, (c) => {
    const fill = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, a] of [
      [0, 1],
      [0.37, 0.83],
      [0.64, 0.4],
      [0.86, 0.08],
      [1, 0],
    ])
      fill.addColorStop(k, 'rgba(35,19,10,' + a + ')');
    c.fillStyle = fill;
    c.fillRect(0, 0, 128, 128);
  });
  const ao = (parent, x, y, w, d, opacity = 0.38, z = 0.0006) =>
    put(
      parent,
      new T.Mesh(
        new T.PlaneGeometry(w, d),
        new T.MeshBasicMaterial({
          map: shade,
          opacity,
          transparent: true,
          depthWrite: false,
        }),
      ),
      x,
      y,
      z,
    );
  function studio(renderer) {
    const space = new T.Scene();
    space.background = new T.Color(0xb1bac5);
    for (let [x, y, z, w, h, power] of [
      [0, 1, 5, 4, 2, 2.6],
      [-3, 1, 1, 1.2, 4, 5.5],
      [0.7, -4, 1, 3, 2, 1.4],
      [4, 3, 1, 1, 4, 4.8],
      [1, 0, -4, 12, 12, 0.1],
      [-1, 4, 0, 4, 2, 0.07],
      [4, -2, -0.2, 4, 2, 0.06],
    ]) {
      const panel = new T.Mesh(
        new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({ color: new T.Color().setScalar(power) }),
      );
      put(space, panel, x, y, z).lookAt(0, 0, 0);
    }
    const pmrem = new T.PMREMGenerator(renderer);
    const map = pmrem.fromScene(space, 0.025, 0.05, 20);
    pmrem.dispose();
    return map.texture;
  }

  // Geometry is unpacked once, from the local bundle. No network request.
  let linkMeshes;
  window.loadDualMeshes = async () => {
    const [parts, encoded] = window.UR5eMeshData;
    const raw = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
    const buffer = await new Response(stream).arrayBuffer();
    linkMeshes = {};
    let offset = 0;
    for (const [index, material, n, bytes] of parts) {
      const data = new Int16Array(buffer, offset, n * 6);
      const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
        positions[i*3+j] = data[i*6+j] / 50000;
        normals[i*3+j] = data[i*6+3+j] / 32767;
      }
      const indices = new Uint16Array(buffer, offset + n*12, (bytes-n*12)/2);
      (linkMeshes['link' + index] ??= []).push({ material, positions, normals, indices });
      offset += bytes;
    }
    delete window.UR5eMeshData;
  };

  function robot(scene) {
    const materials = {
      urblue: surface(0x78b4db, .34, .14),
      jointgray: surface(0x83919d, .36, .45),
      linkgray: surface(0xd5dce2, .31, .55),
      white: surface(0xf6f8fc, 0.32, 0.09),
      off_white: surface(0xd8dee5, 0.41, 0.12),
      black: surface(0x20232b, 0.33, 0.39),
      green: surface(0x12de95, 0.3, 0.1, { emissive: 0x057457 }),
      light_blue: surface(0x167cee, 0.28, 0.24),
    };
    function body(name) {
      const g = group(scene);
      for (const part of linkMeshes[name] ?? PandaAssets[name]) {
        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.BufferAttribute(part.positions, 3));
        geometry.setAttribute('normal', new T.BufferAttribute(part.normals, 3));
        geometry.setIndex(new T.BufferAttribute(part.indices, 1));
        mesh(g, geometry, materials[part.material]);
      }
      return g;
    }
    const links = Array.from({ length: 7 }, (_, i) => body('link' + i));
    return { links, hand: body('hand'), left: body('finger'), right: body('finger') };
  }

  // A single WebGL context renders three actual cameras. The two wrist
  // transforms are fixed on the hands, independent of the head camera.
  window.createDualView = function ({ bases, table }) {
    const main = document.querySelector('#mainView');
    const renderer = new T.WebGLRenderer({
      canvas: main,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const scene = new T.Scene();
    scene.background = new T.Color(0xd2dde9);
    scene.fog = new T.FogExp2(0xd2dde9, 0.123);
    scene.environment = studio(renderer);
    const sun = put(scene, new T.DirectionalLight(0xfff6e8, 1.84), -1.08, -1.02, 2.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, {
      left: -1.18,
      right: 1.18,
      top: 1.13,
      bottom: -1.13,
      near: 0.1,
      far: 5,
    });
    sun.shadow.bias = -0.00008;
    sun.shadow.normalBias = 0.00085;
    put(scene, new T.DirectionalLight(0xd2e5ff, 0.72), 1.7, -0.45, 1.52);
    let dirty = true,
      shadows = true;
    const wood = new T.TextureLoader().load(window.WOOD, () => {
      dirty = true;
    });
    wood.colorSpace = T.SRGBColorSpace;
    wood.anisotropy = 8;
    const oak = surface(0xffffff, 0.54, 0, { map: wood });
    oak.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n diffuseColor.rgb=diffuseColor.rgb*vec3(1.15,1.37,1.62)+vec3(.148,.13,.11);',
      );
    };
    const dark = surface(0x263248, 0.36, 0.32),
      steel = surface(0xb4c4d4, 0.31, 0.66);
    const [w, d] = table;
    box(scene, oak, w, d, 0.055, 0, 0, -0.0275, 0.009).castShadow = false;
    box(scene, dark, w - 0.032, d - 0.032, 0.045, 0, 0, -0.0775, 0.005);
    for (const x of [-0.755, 0.755])
      for (const y of [-0.41, 0.41]) {
        box(scene, dark, 0.072, 0.068, 0.65, x, y, -0.415, 0.008);
        box(scene, steel, 0.037, 0.07, 0.644, x, y, -0.417, 0.004);
      }
    const grid = paint(512, 512, (c) => {
      c.fillStyle = '#b7c4d3';
      c.fillRect(0, 0, 512, 512);
      c.strokeStyle = '#a3b5c9';
      c.lineWidth = 1.2;
      c.strokeRect(0, 0, 512, 512);
    });
    grid.wrapS = grid.wrapT = T.RepeatWrapping;
    grid.repeat.set(88, 88);
    mesh(
      scene,
      new T.PlaneGeometry(56, 56),
      surface(0xffffff, 0.9, 0, { map: grid }),
      0,
      0,
      -0.74,
    ).castShadow = false;
    ao(scene, 0, 0, 3.3, 2.15, 0.33, -0.739);
    const mounts = {};
    const cameras = {};
    const sides = Object.keys(bases);
    for (const side of sides) {
      const base = bases[side];
      const anchor = group(scene, ...base.pos);
      anchor.rotation.z = base.yaw;
      const tint = surface(side === 'left' ? 0x2665ee : 0xcc5928, 0.38, 0.15);
      box(anchor, dark, 0.258, 0.222, 0.01, -0.036, 0, -0.001, 0.004);
      for (const sign of [-1, 1]) {
        box(anchor, tint, 0.148, 0.009, 0.001, -0.036, sign * 0.103, 0.004, 0.0004);
        for (const x of [-0.15, 0.078]) {
          cylinder(anchor, steel, 0.007, 0.003, x, sign * 0.09, 0.005, 28);
          cylinder(anchor, dark, 0.003, 0.001, x, sign * 0.09, 0.0066, 6);
        }
      }
      ao(anchor, -0.036, 0, 0.36, 0.34, 0.44);
      mounts[side] = { arm: robot(anchor), anchor };
      const canvas = document.querySelector('#' + side + 'Wrist');
      cameras[side] = {
        cam: new T.PerspectiveCamera(84, 1, 0.004, 8),
        canvas,
        ctx: canvas.getContext('2d', { alpha: false }),
      };
    }
    // Head camera on the midline, looking toward +Y. No user orbit or zoom.
    const head = new T.PerspectiveCamera(42, 1.6, .01, 8);
    function home() {
      head.position.set(0, -.60, .88);
      head.up.copy(up);
      head.lookAt(0, 0, .08);
      dirty = true;
    }
    home();
    const setPose = (obj, pose) => {
      obj.position.fromArray(pose.p);
      obj.quaternion.fromArray(pose.q);
    };
    function update(models) {
      for (const side of sides) {
        const { arm, anchor } = mounts[side],
          m = models[side],
          { cam } = cameras[side];
        m.links.forEach((link, i) => setPose(arm.links[i], link));
        for (const name of ['hand', 'left', 'right']) setPose(arm[name], m[name]);
        const q = anchor.quaternion.clone().multiply(arm.hand.quaternion);
        const hand = arm.hand.position
          .clone()
          .applyQuaternion(anchor.quaternion)
          .add(anchor.position);
        const at = (x, z) => vec(x, 0, z).applyQuaternion(q).add(hand);
        cam.position.copy(at(-0.052, 0.052));
        cam.up.copy(vec(1, 0, 0).applyQuaternion(q));
        cam.lookAt(at(0, 0.149));
      }
      dirty = shadows = true;
    }
    function draw() {
      if (!dirty) return;
      const W = main.clientWidth,
        H = main.clientHeight;
      if (!W || !H) return;
      dirty = false;
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1950000 / (W * H)));
      const units = Math.max(1, Math.floor(Math.min(W/8, H/5) * ratio));
      const w = units * 8, h = units * 5;
      if (w !== main.width || h !== main.height) renderer.setSize(w, h, false);
      if (shadows) {
        renderer.shadowMap.needsUpdate = true;
        shadows = false;
      }
      for (const { cam, canvas, ctx } of Object.values(cameras)) {
        const wristUnits = Math.min(units, Math.max(65, Math.floor(canvas.clientWidth * ratio / 8)));
        const sw = 8 * wristUnits, sh = 5 * wristUnits;
        if (canvas.width !== sw || canvas.height !== sh) {
          canvas.width = sw;
          canvas.height = sh;
        }
        cam.aspect = 1.6;
        cam.updateProjectionMatrix();
        renderer.setViewport(0, 0, sw, sh);
        renderer.render(scene, cam);
        ctx.drawImage(main, 0, h - sh, sw, sh, 0, 0, sw, sh);
      }
      renderer.setViewport(0, 0, w, h);
      renderer.render(scene, head);
    }
    const resize = new ResizeObserver(() => {
      dirty = true;
    });
    for (const c of [main, cameras.left.canvas, cameras.right.canvas]) resize.observe(c);
    const frames = { main, leftWrist: cameras.left.canvas, rightWrist: cameras.right.canvas };
    function capture(camera) {
      if (!Object.hasOwn(frames, camera))
        throw new RangeError('Choose "main", "leftWrist" or "rightWrist".');
      draw();
      return frames[camera].toDataURL('image/png');
    }
    return {
      scene,
      update,
      draw,
      home,
      capture,
      invalidate() {
        dirty = shadows = true;
      },
    };
  };
})();
