// Optional observations only. No object IDs, task metadata, or contact state.
(() => {
  'use strict';
  const T = THREE;

  // Both the metric API and the visible color pass use positive camera Z (mm).
  const vertexShader = `
        varying float z;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.);
          z = -p.z * 1000.;
          gl_Position = projectionMatrix * p;
        }`;
  const heightRange = [0, 250];
  const colors = ['#fde749', '#76dc74', '#15b8b5', '#305cac', '#18173f'];

  function depthPass(renderer, scene, material, render) {
    const hidden = [];
    const background = scene.background, override = scene.overrideMaterial;
    const clear = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
    const previous = renderer.getRenderTarget();
    const shadows = renderer.shadowMap.needsUpdate;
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
      renderer.shadowMap.needsUpdate = false;
      renderer.setClearColor(0, 0);
      render();
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clear, alpha);
      renderer.shadowMap.needsUpdate = shadows;
      scene.overrideMaterial = override;
      scene.background = background;
      for (const o of hidden) o.visible = true;
    }
  }

  // An unlit RGBA8 target works without floating point render-target extensions.
  function sensor(renderer, scene) {
    const material = new T.ShaderMaterial({
      vertexShader,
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
      depthPass(renderer, scene, material, () => {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
      });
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

  // Interpolate in display RGB so the shader matches the CSS scale. Fixed
  // camera-specific ranges make a given depth the same color across frames.
  function colorMaterial() {
    return new T.ShaderMaterial({
      vertexShader,
      uniforms: {
        range: { value: new T.Vector2() },
        useHeight: { value: false },
        rayXY: { value: new T.Vector4() },
        ramp: { value: colors.map(hex => new T.Color(hex).convertLinearToSRGB()) },
      },
      fragmentShader: `
        varying float z;
        uniform vec2 range;
        uniform bool useHeight;
        uniform vec4 rayXY;
        uniform vec3 ramp[5];
        void main() {
          float mm = z;
          if (useHeight) {
            // Back-project axial depth along the current pixel's ray. Three.js
            // looks down -Z. The table is at base Z=0 and viewMatrix column 2
            // is the base up vector expressed in the current camera frame.
            vec3 ray = vec3(gl_FragCoord.xy * rayXY.xy + rayXY.zw, -1.);
            mm = cameraPosition.z * 1000. + z * dot(viewMatrix[2].xyz, ray);
          }
          float t = 4. * clamp((mm - range.x) / (range.y - range.x), 0., 1.);
          int i = min(3, int(t));
          gl_FragColor = vec4(mix(ramp[i], ramp[i+1], t - float(i)), 1.);
        }`,
    });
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
    const ranges = { main: [1200, 2200], wrist: [40, 440] };
    const ray = new T.Raycaster();
    const tcp = new T.Vector3();
    let readFrame, color, mode = 'off';
    const showsMap = () => mode === 'dense' || mode === 'height';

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
          <button type="button" aria-pressed="false">Depth map</button>
          <div class="depth-scale" hidden></div>
        </div>`;
      surface.after(root);
      const dense = document.createElement('canvas');
      dense.className = 'dense-map';
      const legend = document.createElement('div');
      legend.className = 'dense-legend';
      legend.innerHTML = '<b></b><i><span></span></i><em></em>';
      legend.querySelector('i').style.background = 'linear-gradient(to right,' + colors.join(',') + ')';
      root.after(dense, legend);
      const ctx = dense.getContext('2d', { alpha: false });
      let lastCamera;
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
          ? 'From gripper · Base  ' + deltaMm.map((mm, i) =>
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
        button.textContent = map.hidden ? 'Depth map' : 'Back to RGB';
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
          lastCamera = null;
          root.hidden = mode === 'off' || showsMap();
        },
        drawDense(cam) {
          const name = cam === orbit ? 'main' : 'wrist';
          const height = mode === 'height';
          const [low, high] = height ? heightRange : ranges[name];
          if (cam !== lastCamera) {
            lastCamera = cam;
            const metric = height ? 'Height' : 'Depth';
            dense.setAttribute('aria-label', (name === 'main' ? 'External' : 'Wrist') + ' camera ' + metric.toLowerCase() + ' map');
            legend.dataset.metric = metric + ' (mm)';
            legend.querySelector('b').textContent = height ? 'High ' + high : 'Near ' + low;
            legend.querySelector('span').textContent = (low + high) / 2;
            legend.querySelector('em').textContent = height ? low + ' Table' : high + ' Far';
          }
          const { width: w, height: h } = surface;
          if (dense.width !== w || dense.height !== h) {
            dense.width = w;
            dense.height = h;
          }
          const { range, rayXY, useHeight } = color.uniforms;
          useHeight.value = height;
          if (height) {
            // gl_FragCoord is bottom-up, centered on the pixel. Both camera
            // viewports start at (0,0), even when their sizes differ.
            const p = cam.projectionMatrix.elements;
            rayXY.value.set(2 / (w * p[0]), 2 / (h * p[5]), (p[8] - 1) / p[0], (p[9] - 1) / p[5]);
            range.value.set(high, low);
          } else range.value.set(low, high);
          renderer.setViewport(0, 0, w, h);
          renderer.render(scene, cam);
          const source = renderer.domElement;
          ctx.drawImage(source, 0, source.height - h, w, h, 0, 0, w, h);
        },
        draw(cam, distance) {
          if (root.hidden) return;
          camera = cam;
          orbitDistance = Math.round(distance * 1000);
          $('.depth-camera').textContent = (cam === orbit ? 'External' : 'Wrist') + ' · Depth';
          probe();
          if (!map.hidden) paint();
        },
      };
    }

    const panels = surfaces.map(panel);
    return {
      ranges,
      heightRange,
      reset(next = mode) {
        mode = next;
        for (const p of panels) p.reset();
      },
      update(position) {
        tcp.fromArray(position);
      },
      drawDense(major, minor) {
        if (!showsMap()) return;
        color ??= colorMaterial();
        depthPass(renderer, scene, color, () => {
          panels[0].drawDense(major);
          panels[1].drawDense(minor);
        });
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
