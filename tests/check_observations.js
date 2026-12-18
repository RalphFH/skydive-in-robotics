// Evaluate in a fresh RGB or RGB + Depth trial. No commands or recording.
(() => {
  'use strict';
  const check = (value, message) => { if (!value) throw new Error(message); };
  const $ = s => document.querySelector(s);
  const api = window.skydive;
  const mode = $('#depthMode').value;
  const dense = mode === 'dense';
  check(dense || mode === 'off', 'Unexpected observation mode');
  check(document.body.classList.contains('fixed-cameras'), 'Expected a fixed-camera trial');
  const selector = $('#focusActions #depthMode');
  check(selector?.clientWidth && !selector.disabled, 'Observation selector unavailable before recording');
  check(Array.from(selector.options, option => option.value).join(',') === 'off,dense',
    'Expected only RGB and RGB + Depth');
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

  // Compare the visible GPU colors to the independent 16-bit readback. Render
  // at API resolution and allow for antialiasing on mesh silhouettes.
  const style = document.createElement('style');
  const ratio = Math.min(2, devicePixelRatio);
  style.textContent = '#mainView, #wristView, .dense-map { width: ' + Math.ceil(640 / ratio) +
    'px !important; height: ' + Math.ceil(400 / ratio) + 'px !important }';
  document.head.append(style);
  try {
    const { depth } = api.observeRGBD();
    const ramp = [[253,231,73], [118,220,116], [21,184,181], [48,92,172], [24,23,63]];
    const result = { observation: 'RGB + Depth' };
    for (const [name, rgb, near, far] of [
      ['main', main, 300, 1300], ['wrist', wrist, 40, 440],
    ]) {
      const map = rgb.parentElement.querySelector('.dense-map');
      check(map.width === 640 && map.height === 400, 'Unexpected test dimensions');
      const pixels = map.getContext('2d').getImageData(0, 0, 640, 400).data;
      const raw = atob(depth[name].mm16le);
      let match = 0, inRange = 0;
      for (let j = 0; j < raw.length; j += 2) {
        const z = raw.charCodeAt(j) + 256 * raw.charCodeAt(j + 1);
        if (z > near && z < far) inRange++;
        const fraction = (z - near) / (far - near);
        const t = 4 * Math.max(0, Math.min(1, fraction));
        const i = Math.min(3, Math.floor(t));
        if (ramp[i].every((v, c) => {
          const expected = z ? v + (t - i) * (ramp[i + 1][c] - v) : 0;
          // The API rounds axial depth to a millimeter before back-projection.
          return Math.abs(pixels[2 * j + c] - expected) <= 2;
        })) {
          match++;
        }
      }
      result[name] = match / (640 * 400);
      check(inRange > 10000 && result[name] > 0.97, name + ' color mismatch ' + result[name]);
    }
    return result;
  } finally {
    style.remove();
    api.capture('main');
  }
})();
