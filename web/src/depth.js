// Optional observations only. No object IDs, task metadata, or contact state.
(() => {
  'use strict';
  const T = THREE;

  // Encode linear, positive view-space Z before the perspective divide. An
  // unlit RGBA8 target works without floating point render-target extensions.
  function sensor(renderer, scene) {
    const material = new T.ShaderMaterial({
      vertexShader: `
        varying float z;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.);
          z = -p.z * 1000.;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        varying float z;
        void main() {
          float mm = floor(z + 0.5);
          gl_FragColor = vec4(mod(mm, 256.), floor(mm / 256.), 0., 255.) / 255.;
        }`,
    });
    const target = new T.WebGLRenderTarget(640, 400);
    let pixels = new Uint8Array(640 * 400 * 4);
    return (camera, w, h) => {
      target.setSize(w, h);
      if (pixels.length !== 4 * w * h) pixels = new Uint8Array(4 * w * h);
      const hidden = [];
      const background = scene.background, override = scene.overrideMaterial;
      const clear = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
      const previous = renderer.getRenderTarget();
      try {
        // Exclude grid lines and the transparent planes used for fake shadows.
        scene.traverseVisible((o) => {
          if (o.isLine || o.material?.depthWrite === false) {
            hidden.push(o);
            o.visible = false;
          }
        });
        scene.background = null;
        scene.overrideMaterial = material;
        renderer.setClearColor(0, 0);
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
      } finally {
        renderer.setRenderTarget(previous);
        renderer.setClearColor(clear, alpha);
        scene.overrideMaterial = override;
        scene.background = background;
        for (const o of hidden) o.visible = true;
      }
      // WebGL starts at the bottom left. The PNG and depth start at the top left.
      const bytes = new Uint8Array(2 * w * h);
      for (let y = h - 1, i = 0; y >= 0; y--) {
        for (let j = 4 * w * y, end = j + 4 * w; j < end; j += 4) {
          bytes[i++] = pixels[j];
          bytes[i++] = pixels[j + 1];
        }
      }
      return bytes;
    };
  }

  function encode(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 16384)
      bin += String.fromCharCode(...bytes.subarray(i, i + 16384));
    return btoa(bin);
  }

  // The on-screen projections differ from the fixed 640 x 400 API frames.
  // Sample the displayed camera at full pointer precision, even on a HiDPI screen.
  window.makeDepth = function (renderer, scene, orbit, surfaces) {
    const ray = new T.Raycaster();
    const tcp = new T.Vector3();
    let readFrame, mode = 'off';

    function panel(surface) {
      const root = document.createElement('div');
      root.className = 'depth-layer';
      root.hidden = true;
      root.innerHTML = `
        <canvas class="depth-map" hidden></canvas>
        <span class="depth-point"></span>
        <div class="depth-info">
          <div><span class="depth-camera"></span> <strong></strong></div>
          <div class="depth-offset"></div>
          <button type="button" aria-pressed="false">深度图</button>
          <div class="depth-scale" hidden></div>
        </div>`;
      surface.after(root);
      const $ = (s) => root.querySelector(s);
      const point = $('.depth-point'), map = $('canvas'), button = $('button');
      const cursor = new T.Vector2();
      // Keep a separate target per display so dissimilar aspect ratios never
      // reallocate the other camera's framebuffer on each draw.
      let camera, readMap, orbitDistance;
      // A click retains a pixel (not an object). On hover, preview the new pixel.
      const pin = new T.Vector2();
      const cameraName = () => camera === orbit ? 'main' : 'wrist';
      function probe(kind) {
        if (!camera || root.hidden) return;
        const x = (cursor.x + 1) / 2, y = (1 - cursor.y) / 2;
        point.style.left = x * 100 + '%';
        point.style.top = y * 100 + '%';
        ray.setFromCamera(cursor, camera);
        // Raycaster alone would also hit cached, invisible task scenes.
        const meshes = [];
        scene.traverseVisible((o) => {
          if (o.isMesh && o.material.depthWrite) meshes.push(o);
        });
        const hit = ray.intersectObjects(meshes, false).find(({ point }) => {
          const z = -point.clone().applyMatrix4(camera.matrixWorldInverse).z;
          return z >= camera.near && z <= camera.far;
        });
        const p = hit?.point;
        const zMm = p ? Math.round(-p.clone().applyMatrix4(camera.matrixWorldInverse).z * 1000) : null;
        $('strong').textContent = p ? zMm + ' mm' : '—';
        const offset = $('.depth-offset');
        offset.hidden = mode !== 'xyz';
        const deltaMm = mode === 'xyz' && p
          ? p.sub(tcp).toArray().map((v) => Math.round(v * 1000)) : null;
        offset.textContent = deltaMm
          ? '相对夹爪 · 基座系  ' + deltaMm.map((mm, i) =>
              'XYZ'[i] + (mm > 0 ? '+' : '') + mm).join('  ') + ' mm'
          : '';
        // Camera redraws and restoring the pin also refresh the readout.
        // Only pointer samples are evidence of interaction.
        if (kind) window.SkydiveRecorder?.event('depth-sample', {
          camera: cameraName(), mode, kind, x, y, zMm, map: !map.hidden,
          ...(mode === 'xyz' ? { deltaMm } : {}),
        });
      }
      let hoverFrame = null;
      function cancelHover() {
        if (hoverFrame !== null) cancelAnimationFrame(hoverFrame);
        hoverFrame = null;
      }
      function locate(e) {
        const r = surface.getBoundingClientRect();
        cursor.set(2 * (e.clientX - r.left) / r.width - 1, 1 - 2 * (e.clientY - r.top) / r.height)
          .clampScalar(-1, 1);
      }
      surface.addEventListener('pointermove', (e) => {
        if (root.hidden || e.buttons) return;
        locate(e);
        hoverFrame ??= requestAnimationFrame(() => {
          hoverFrame = null;
          probe('hover');
        });
      });
      let start;
      surface.addEventListener('pointerdown', (e) => {
        start = [e.clientX, e.clientY];
      });
      surface.addEventListener('click', (e) => {
        if (root.hidden || !start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 3) return;
        cancelHover();
        locate(e);
        pin.copy(cursor);
        probe('pin');
      });
      surface.addEventListener('pointerleave', () => {
        cancelHover();
        cursor.copy(pin);
        probe();
      });
      function paint() {
        const near = camera === orbit ? Math.max(15, orbitDistance - 800) : 35;
        const far = camera === orbit ? orbitDistance + 1000 : 450;
        const w = 640, h = Math.round(w / camera.aspect);
        const bytes = (readMap ??= sensor(renderer, scene))(camera, w, h);
        if (map.width !== w || map.height !== h) {
          map.width = w;
          map.height = h;
        }
        const ctx = map.getContext('2d'), img = ctx.createImageData(w, h);
        for (let i = 0, j = 0; i < bytes.length; i += 2, j += 4) {
          const mm = bytes[i] + 256 * bytes[i + 1];
          img.data[j + 3] = 255;
          if (!mm) continue;
          const k = Math.max(0, Math.min(1, (mm - near) / (far - near)));
          img.data[j] = 248 - 225 * Math.min(1, k * 2);
          img.data[j + 1] = 225 - 204 * Math.max(0, k * 2 - 1);
          img.data[j + 2] = 96 + 110 * (1 - Math.abs(k * 2 - 1)) - 49 * k;
        }
        ctx.putImageData(img, 0, 0);
        $('.depth-scale').innerHTML = near + ' <i></i> ' + far + ' mm';
      }
      function toggleMap() {
        map.hidden = !map.hidden;
        $('.depth-scale').hidden = map.hidden;
        button.setAttribute('aria-pressed', !map.hidden);
        button.textContent = map.hidden ? '深度图' : '返回 RGB';
        if (!map.hidden) paint();
      }
      button.onclick = () => {
        toggleMap();
        window.SkydiveRecorder?.event('depth-map', { camera: cameraName(), mode, enabled: !map.hidden });
      };
      return {
        reset() {
          cancelHover();
          start = undefined;
          pin.set(0, 0);
          cursor.copy(pin);
          if (!map.hidden) toggleMap();
          root.hidden = mode === 'off';
        },
        draw(cam, distance) {
          if (root.hidden) return;
          camera = cam;
          orbitDistance = Math.round(distance * 1000);
          $('.depth-camera').textContent = (cam === orbit ? '主相机' : '腕相机') + ' · 光轴深度';
          probe();
          if (!map.hidden) paint();
        },
      };
    }

    const panels = surfaces.map(panel);
    return {
      reset(next = mode) {
        mode = next;
        for (const p of panels) p.reset();
      },
      update(position) {
        tcp.fromArray(position);
      },
      draw(major, minor, distance) {
        panels[0].draw(major, distance);
        panels[1].draw(minor, distance);
      },
      frame(camera, width, height) {
        readFrame ??= sensor(renderer, scene);
        const p = camera.projectionMatrix.elements;
        return {
          width, height, fx: width * p[0] / 2, fy: height * p[5] / 2,
          cx: (width - 1) / 2, cy: (height - 1) / 2,
          mm16le: encode(readFrame(camera, width, height)),
        };
      },
    };
  };
})();
