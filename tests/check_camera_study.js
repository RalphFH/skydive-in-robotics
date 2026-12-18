// Run only in a fresh, unrecorded Ring placement / Camera study tab.
// Replays fixed commands. Object masks are computed offline, never fed to the arm.
(() => {
  'use strict';
  const T = THREE, api = window.skydive;
  const select = document.querySelector('#focusActions #fixedPreset');
  if (!select || select.disabled || api.getState().sceneId !== 'ring' || SkydiveRecorder.active)
    throw Error('Open a fresh Camera study ring trial first');
  const start = select.value;
  const choose = id => {
    select.value = id;
    select.dispatchEvent(new Event('change'));
  };
  const width = 640, height = 400;
  const buffer = new Uint8Array(width * height * 4);
  const target = new T.WebGLRenderTarget(width, height);
  const black = new T.MeshBasicMaterial({ color: 0 });
  const red = new T.MeshBasicMaterial({ color: 0xff0000 });
  const green = new T.MeshBasicMaterial({ color: 0x00ff00 });

  // Reuse geometry in a separate scene. Render the visible silhouettes and
  // each isolated silhouette with the same camera and single-sample raster.
  function visibility(scene, renderer, camera) {
    const mask = new T.Scene(), rest = new T.Group();
    mask.background = new T.Color(0);
    mask.add(rest);
    let ring, pin;
    scene.traverseVisible(m => {
      if (!m.isMesh) return;
      const color = m.material.color?.getHex();
      const material = color === 0x0b4cc9 ? red :
        color === 0xfc690e && m.geometry.type === 'LatheGeometry' ? green : black;
      const copy = new T.Mesh(m.geometry, material);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(m.matrixWorld);
      if (material === red) ring = copy;
      if (material === green) pin = copy;
      (material === black ? rest : mask).add(copy);
    });
    function count() {
      renderer.render(mask, camera);
      renderer.readRenderTargetPixels(target, 0, 0, width, height, buffer);
      let r = 0, g = 0;
      for (let i = 0; i < buffer.length; i += 4) {
        if (buffer[i]) r++;
        if (buffer[i + 1]) g++;
      }
      return [r, g];
    }
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      const [ringPx, pinPx] = count();
      rest.visible = pin.visible = false;
      const [ringFull] = count();
      ring.visible = false;
      pin.visible = true;
      const [, pinFull] = count();
      if (!ringFull || !pinFull) throw Error('Object outside the fixed view');
      return { ringPx, ringFull, ringPct: 100 * ringPx / ringFull, pinPx, pinFull, pinPct: 100 * pinPx / pinFull };
    } finally {
      renderer.setRenderTarget(previous);
    }
  }

  function projection(camera, tcp) {
    function point(x, y, z) {
      const p = new T.Vector3(tcp[0] + x, tcp[1] + y, tcp[2] + z).multiplyScalar(.001).project(camera);
      return new T.Vector2(width / 2 * (1 + p.x), height / 2 * (1 - p.y));
    }
    const p = point(0, 0, 0);
    const x = point(10, 0, 0).sub(p), y = point(0, 10, 0).sub(p), z = point(0, 0, 10).sub(p);
    const angle = (a, b) => Math.acos(a.dot(b) / (a.length() * b.length())) * 180 / Math.PI;
    return {
      tcpX: tcp[0], tcpY: tcp[1], tcpZ: tcp[2], x10: x.length(), y10: y.length(), z10: z.length(),
      xyAngle: angle(x, y), xzAngle: angle(x, z), dx27: point(27.058, 0, 0).distanceTo(p),
    };
  }

  const rows = [];
  const views = ['wide', 'tight', 'high', 'front'];
  function sample(pose) {
    let wrist;
    const images = new Set();
    for (const key of views) {
      choose(key);
      // Capture the actual 8:5 camera used in observe(), before the UI redraw.
      let camera, renderer, scene, shot;
      const proto = T.Scene.prototype, before = proto.onBeforeRender;
      const own = Object.hasOwn(proto, 'onBeforeRender');
      proto.onBeforeRender = function (r, s, c) {
        if (!camera && c.fov === 33) {
          renderer = r;
          scene = s;
          camera = c.clone();
        }
        return before?.apply(this, arguments);
      };
      try { shot = api.observe(); } finally {
        if (own) proto.onBeforeRender = before;
        else delete proto.onBeforeRender;
      }
      wrist ??= shot.wrist;
      if (shot.wrist !== wrist) throw Error('Wrist changed within a pose');
      images.add(shot.main);
      const projected = projection(camera, shot.state.tcp.positionMm);
      if (pose === 'miss' && key === 'front' &&
          (Math.abs(projected.dx27 - 13.0583) > .02 || Math.abs(projected.xzAngle - 168.3838) > .1))
        throw Error('Unexpected front camera projection');
      rows.push({ pose, key, ...projected, ...visibility(scene, renderer, camera) });
    }
    if (images.size !== views.length) throw Error('Repeated fixed view');
  }
  const move = (x, y, z) => api.moveEE([x, y, z, 0, 0, 0]);
  function approach(x, y, z) {
    api.reset();
    move(x, y, 0);
    move(0, 0, z);
  }
  try {
    api.reset();
    sample('home');
    approach(-70, 90, -140);
    sample('approach');
    approach(-70, 90, -200);
    sample('miss');
    approach(-43, 90, -200);
    sample('center');
    api.setGripper(0);
    move(0, 0, 100);
    move(155, -205, 0);
    sample('transfer');
    const offsets = [-20, -10, 0, 10, 20];
    for (const x of offsets) for (const y of offsets) {
      approach(-42.942466 + x, 90 + y, -180);
      sample('grid_' + x + '_' + y);
    }
    return rows;
  } finally {
    target.dispose();
    for (const m of [black, red, green]) m.dispose();
    choose(start);
    api.reset();
  }
})();
