(() => {
  'use strict';
  const keys = Object.keys(FixedViews);
  const label = key => FixedViews[key].label;
  // Each ordered pair occurs once within a round across the full schedule.
  const order = [
    ['wide', 'tight', 'high', 'front'],
    ['tight', 'front', 'wide', 'high'],
    ['front', 'high', 'tight', 'wide'],
    ['high', 'wide', 'front', 'tight'],
  ];
  const $ = id => document.getElementById(id);
  for (const camera of keys) {
    const link = document.createElement('a');
    const query = new URLSearchParams({ task: 'ring', trial: '1', depth: 'off', first: 'fixed', compare: 'camera', camera });
    link.href = 'index.html?' + query + '#focus';
    const img = new Image(640, 400);
    img.src = 'assets/previews/study-' + camera + '.webp';
    img.alt = '';
    link.append(img, label(camera));
    $('views').append(link);
  }
  for (const round of order) {
    const li = document.createElement('li');
    li.textContent = round.map(label).join(' → ');
    $('schedule').append(li);
  }

  const rate = (count, total) => total ? count + '/' + total : '—';
  function render(groups) {
    $('scores').replaceChildren();
    for (const key of keys) {
      const rows = groups[key] || [];
      const closes = rows.filter(r => r.grasp.firstCloseMm);
      const lifts = rows.filter(r => r.grasp.firstLift);
      const mean = i => closes.length
        ? (closes.reduce((sum, r) => sum + Math.abs(r.grasp.firstCloseMm[i]), 0) / closes.length).toFixed(1) + ' mm'
        : '—';
      const tr = $('scores').insertRow();
      for (const value of [
        label(key), rows.length, closes.length, mean(0), mean(1), rate(lifts.length, rows.length),
        rate(lifts.filter(r => r.grasp.slip).length, lifts.length), rate(rows.filter(r => r.success).length, rows.length),
      ]) tr.insertCell().textContent = value;
    }
  }
  render({});

  function eligible(report) {
    const { settings: s, grasp: g, reason } = report || {};
    const d = g?.firstCloseMm;
    return report?.sceneId === 'ring' && s?.compare === 'camera' && keys.includes(s.camera) &&
      s.freshStart && s.compact && s.fixedCameras && !s.swapped && s.depth === 'off' &&
      !s.axisMode && s.frame === 'world' && report.startedAt && report.firstCommandMs === 0 &&
      ['success', 'item-fell', 'target-fell', 'timeout'].includes(reason) && report.success === (reason === 'success') &&
      (d === null || (Array.isArray(d) && d.length === 2 && d.every(Number.isFinite))) &&
      typeof g.firstLift === 'boolean' && typeof g.slip === 'boolean' &&
      (!g.firstLift || d !== null) && (!g.slip || g.firstLift);
  }
  $('logs').onchange = async event => {
    const input = event.target;
    const files = Array.from(input.files);
    if (!files.length) return;
    const groups = {}, seen = new Set(), layouts = new Set();
    let duplicate = 0, excluded = 0;
    input.disabled = true;
    for (const file of files) {
      let report;
      try { report = JSON.parse(await file.text()); } catch { excluded++; continue; }
      if (!eligible(report)) { excluded++; continue; }
      if (seen.has(report.startedAt)) { duplicate++; continue; }
      seen.add(report.startedAt);
      const s = report.settings;
      layouts.add(JSON.stringify([s.viewport, s.fixedPixels, s.translationMm, s.rotationDeg]));
      (groups[s.camera] ??= []).push(report);
    }
    render(groups);
    $('status').textContent = seen.size + ' included · ' + duplicate + ' duplicate · ' + excluded + ' excluded' +
      (layouts.size > 1 ? '. Window size, resolution or initial step sizes differed across trials.' : '');
    input.disabled = false;
    input.value = '';
  };
})();
