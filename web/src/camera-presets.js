// External camera only. Positions are in base-frame metres, angles in radians.
// All close views share the same optical target, range and lens.
(() => {
  const preset = (label, elevation, distance, center, yaw = -1.018) => Object.freeze({
    label, yaw, elevation, distance, center: Object.freeze(center), verticalFovDeg: 33,
  });
  const area = [.445, 0, .075];
  window.FixedViews = Object.freeze({
    wide: preset('Wide · 25.5°', .445, 1.711, [.345, .01, .314]),
    tight: preset('Tight · 25.5°', .445, .82, area),
    high: preset('Tight · 53.1°', 53.13 * Math.PI / 180, .82, area),
    // LIBERO-Pro-style agent view from +X, facing the arm across the table.
    front: preset('Front · 38.9°', 38.9223 * Math.PI / 180, .82, area, 0),
  });
})();
