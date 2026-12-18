// Evaluate in a fresh RGB, RGB + Depth or RGB + Height trial. No commands or recording.
(() => {
  'use strict';
  const check = (value, message) => { if (!value) throw new Error(message); };
  const $ = s => document.querySelector(s);
  const api = window.skydive;
  const front = api.getState().sceneId === 'ring';
  const mode = $('#depthMode').value;
  const height = mode === 'height';
  const dense = mode === 'dense' || height;
  check(dense || mode === 'off', 'Unexpected observation mode');
  check(document.body.classList.contains('fixed-cameras'), 'Expected a fixed-camera trial');
  const selector = $('#focusActions #depthMode');
  check(selector?.clientWidth && !selector.disabled, 'Observation selector unavailable before recording');
  check(Array.from(selector.options, option => option.value).join(',') === 'off,dense,height',
    'Expected only the three comparison modes');
  check($('#swap').hidden && $('#recenter').hidden, 'Camera controls still enabled');
  const wristFirst = new URLSearchParams(location.search).get('first') === 'wrist';
  const [main, wrist] = wristFirst ? [$('#wristView'), $('#mainView')] : [$('#mainView'), $('#wristView')];
  check($('#mainLabel').textContent === (wristFirst ? 'Wrist camera' : 'Fixed camera'), 'Wrong camera order');
  check(!main.classList.contains('orbit-control'), 'Orbit controls still enabled');
  check(!$('.depth-layer:not([hidden])'), 'Point observations exposed');
  const before = api.capture('main');
  for (const button of [0, 2]) {
    for (const [type, x] of [['pointerdown', 10], ['pointermove', 90], ['pointerup', 90]]) {
      main.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 8, button, clientX: x, clientY: x }));
    }
  }
  main.dispatchEvent(new WheelEvent('wheel', { deltaY: 400 }));
  check(before === api.capture('main'), 'Gesture changed the external camera');

  for (const rgb of [main, wrist]) {
    const map = rgb.parentElement.querySelector('.dense-map');
    check(rgb.width * 5 === rgb.height * 8, 'Camera aspect changed');
    check(!!map.clientWidth === dense, 'Unexpected map visibility');
    if (dense) {
      check(map.width === rgb.width && map.height === rgb.height, 'Render sizes differ');
      check(map.clientWidth === rgb.clientWidth && map.clientHeight === rgb.clientHeight, 'Display sizes differ');
    }
  }
  if (!dense) return { observation: 'RGB' };

  // Independently lift raw axial depths at pixel centers. Each coefficient
  // below is the base-Z component of a camera axis (right, down, forward).
  function heightReader({ fx, fy, cx, cy, width }, name, state) {
    let origin, right, down, forward;
    if (name === 'main') {
      const pitch = front ? 38.9223 * Math.PI / 180 : 0.445;
      origin = front ? 75 + 820 * Math.sin(pitch) : 314 + 1711 * Math.sin(pitch);
      right = 0;
      down = -Math.cos(pitch);
      forward = -Math.sin(pitch);
    } else {
      const angles = state.jointsDeg.map(d => d * Math.PI / 180);
      const { hand } = PandaKinematics.fk(angles, state.gripperMm / 1000);
      const up = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion().fromArray(hand.q).invert());
      // In hand coordinates the camera is at (-52, 0, 52) mm, looks at
      // (0, 0, 149) mm and takes +X as its up hint.
      const length = Math.hypot(52, 97);
      origin = 1000 * hand.p[2] - 52 * up.x + 52 * up.z;
      right = up.y;
      down = (-97 * up.x + 52 * up.z) / length;
      forward = (52 * up.x + 97 * up.z) / length;
    }
    return (pixel, z) => origin + z * (forward + right * (pixel % width - cx) / fx +
      down * (Math.floor(pixel / width) - cy) / fy);
  }

  // Compare the visible GPU colors to the independent 16-bit readback. Render
  // at API resolution and allow for antialiasing on mesh silhouettes.
  const style = document.createElement('style');
  const ratio = Math.min(2, devicePixelRatio);
  style.textContent = '#mainView, #wristView, .dense-map { width: ' + Math.ceil(640 / ratio) +
    'px !important; height: ' + Math.ceil(400 / ratio) + 'px !important }';
  document.head.append(style);
  try {
    const { depth, state } = api.observeRGBD();
    const ramp = [[253,231,73], [118,220,116], [21,184,181], [48,92,172], [24,23,63]];
    const result = { observation: height ? 'RGB + Height' : 'RGB + Depth' };
    for (const [name, rgb, near, far] of [
      ['main', main, ...(front ? [300, 1300] : [1200, 2200])], ['wrist', wrist, 40, 440],
    ]) {
      const map = rgb.parentElement.querySelector('.dense-map');
      check(map.width === 640 && map.height === 400, 'Unexpected test dimensions');
      const pixels = map.getContext('2d').getImageData(0, 0, 640, 400).data;
      const raw = atob(depth[name].mm16le);
      const heightAt = height && heightReader(depth[name], name, state);
      let match = 0, inRange = 0, table = 0, raised = 0, raisedMatch = 0;
      for (let j = 0; j < raw.length; j += 2) {
        const z = raw.charCodeAt(j) + 256 * raw.charCodeAt(j + 1);
        if (z > near && z < far) inRange++;
        const h = height && z ? heightAt(j / 2, z) : 0;
        if (height && z && Math.abs(h) < 1) table++;
        const elevated = h > 10 && h < 245;
        if (elevated) raised++;
        const fraction = height ? 1 - h / 250 : (z - near) / (far - near);
        const t = 4 * Math.max(0, Math.min(1, fraction));
        const i = Math.min(3, Math.floor(t));
        if (ramp[i].every((v, c) => {
          const expected = z ? v + (t - i) * (ramp[i + 1][c] - v) : 0;
          // The API rounds axial depth to a millimeter before back-projection.
          return Math.abs(pixels[2 * j + c] - expected) <= (height ? 3 : 2);
        })) {
          match++;
          if (elevated) raisedMatch++;
        }
      }
      result[name] = match / (640 * 400);
      check(inRange > 10000 && result[name] > 0.97, name + ' color mismatch ' + result[name]);
      if (height) {
        check(table > 10000, name + ' missing tabletop at 0 mm');
        check(raised > 1500 && raisedMatch / raised > 0.9, name + ' elevated surface colors mismatch');
      }
    }
    return result;
  } finally {
    style.remove();
    api.capture('main');
  }
})();
