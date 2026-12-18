(async function () {
  'use strict';
  const paths = {
    axes: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M18 9l3 3-3 3M9 18l3 3 3-3M6 9l-3 3 3 3"/>',
    orbit:
      '<ellipse cx="12" cy="12" rx="5" ry="10" transform="rotate(42 12 12)"/><ellipse cx="12" cy="12" rx="5" ry="10" transform="rotate(-42 12 12)"/><circle cx="12" cy="12" r="1.2"/>',
    inward: '<path d="M2 12h7M6 8l4 4-4 4m16-4h-7m3-4-4 4 4 4"/>',
    outward: '<path d="M10 12H3m4-4-4 4 4 4m7-4h7m-4-4 4 4-4 4"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff:
      '<path d="m3 3 18 18M10 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-3 4m-3 2.2a10 10 0 0 1-4 .8C5.6 19 2 12 2 12a18 18 0 0 1 5-5.7m3 3.7a3 3 0 0 0 4 4"/>',
    edit: '<path d="m15 5 4 4m-16 12 5-1L20 8a2.83 2.83 0 0 0-4-4L4 16Z"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    code: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
    reset: '<path d="M3 11a9 9 0 1 1 2.83 7.02M3 4v7h7"/>',
    cube: '<path d="m3 7 9-5 9 5v10l-9 5-9-5zm0 0 9 5 9-5m-9 5v10M7.5 4.5l9 5"/>',
    robot:
      '<path d="M3 21h12m-11 0v-3h10v3m-8-3L4 9m6 9L8 9m0-4 7-2m-6 6 7-2m2 0v5m-3 4v-2l3-2 3 2v2"/><circle cx="6" cy="7" r="3"/><circle cx="17" cy="5" r="2.5"/>',
    camera:
      '<rect x="2" y="5.5" width="14" height="13" rx="2.2"/><path d="m16 10 5-3a.55.55 0 0 1 1 .5v9a.55.55 0 0 1-1 .5l-5-3"/>',
    swap: '<path d="M3 8h18l-4-4M21 16H3l4 4"/>',
    grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>',
    focus:
      '<path d="M3 9V5a2 2 0 0 1 2-2h4m6 0h4a2 2 0 0 1 2 2v4m0 6v4a2 2 0 0 1-2 2h-4M3 15v4a2 2 0 0 0 2 2h4"/><circle cx="12" cy="12" r="4"/>',
    expand: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
    shrink: '<path d="M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6"/>',
    target:
      '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1.5v4m0 13v4m-10.5-10.5h4m13 0h4"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4.5 16A1.5 1.5 0 0 1 3 14.5v-10A1.5 1.5 0 0 1 4.5 3h10A1.5 1.5 0 0 1 16 4.5"/>',
    joint:
      '<path d="M3 6h3m4 0h11M3 12h10m4 0h4M3 18h4m4 0h10"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
    axis: '<path d="M12 3v11l-9 5m9-5 9 5M9 6l3-3 3 3M3 15v4l4 .6m14-4.6v4l-4 .6"/>',
    grip: '<path d="M8 3h8v4H8zm4 4v3M5 13v-3h14v3m-16 0h4v8H5l-2-3zm18 0h-4v8h2l2-3z"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    x: '<path d="m6 6 12 12M6 18 18 6"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    minus: '<path d="M5 12h14"/>',
  };
  const $ = (sel) => document.querySelector(sel);
  const params = new URLSearchParams(location.search);
  const trial = params.get('trial') === '1';
  // Older bookmarks used a letter pair for the depth comparison.
  const comparison = params.get('compare');
  const compare = comparison === 'ac' ? 'depth' : comparison;
  const cameraTrial = trial && compare === 'camera';
  const showsMap = mode => mode === 'dense' || mode === 'height';
  const fixedCameras = trial && (cameraTrial || showsMap(params.get('depth')) ||
    (compare === 'depth' && (params.get('depth') || 'off') === 'off'));
  const pairedTrial = fixedCameras && (compare === 'depth' || cameraTrial);
  const wristFirst = pairedTrial && !cameraTrial && params.get('first') === 'wrist';
  const icon = (name) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + paths[name] + '</svg>';
  document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
  const rad = Math.PI / 180;
  const limits = PandaKinematics.limits.map((pair) => pair.map((v) => v / rad));
  const names = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'];
  const btn = (sign, name, cls = '') =>
    '<button type="button" class="' +
    cls +
    '" aria-label="' +
    (sign > 0 ? 'Increase ' : 'Decrease ') +
    name +
    '">' +
    icon(sign > 0 ? 'plus' : 'minus') +
    '</button>';
  const joints = limits.map(([lo, hi], i) => {
    const name = 'J' + (i + 1);
    const row = document.createElement('div');
    row.className = 'joint';
    row.innerHTML =
      '<label for="j' +
      i +
      '">' +
      name +
      '</label>' +
      '<input id="j' +
      i +
      '" type="range" min="' +
      lo +
      '" max="' +
      hi +
      '" step="any" aria-label="' +
      name +
      ' angle slider">' +
      '<span class="angle"><input type="text" inputmode="decimal" aria-label="' +
      name +
      ' angle" spellcheck="false" title="Enter an angle from ' +
      lo.toFixed(2) +
      '° to ' +
      hi.toFixed(2) +
      '°">°</span>' +
      btn(-1, name, 'nudge') +
      btn(1, name, 'nudge');
    $('#joints').append(row);
    return {
      range: row.querySelector('input'),
      field: row.querySelector('.angle input'),
      buttons: row.querySelectorAll('button'),
    };
  });
  const readings = names.map((name, i) => {
    const el = document.createElement('div');
    el.className = 'reading axis' + (i % 3);
    el.innerHTML =
      '<label>' + name + '</label><strong></strong><small>' + (i < 3 ? 'mm' : '°') + '</small>';
    $('#readings').append(el);
    const pair = document.createElement('div');
    pair.className = 'pair axis' + (i % 3);
    pair.innerHTML = btn(-1, name) + '<span>' + name + '</span>' + btn(1, name);
    $(i < 3 ? '#trans .keypad' : '#rot .keypad').append(pair);
    return { value: el.querySelector('strong'), buttons: pair.querySelectorAll('button') };
  });
  let toastTimer,
    state,
    frame = 'world',
    swapped = wristFirst,
    inputs,
    gizmo,
    axisMode,
    compact;
  const fmt = (n, p = 1) => (Math.abs(n) < 0.5 * 10 ** -p ? (0).toFixed(p) : n.toFixed(p));
  function toast(text) {
    clearTimeout(toastTimer);
    const el = $('#toast');
    (document.fullscreenElement || document.body).append(el);
    el.textContent = text;
    el.hidden = false;
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2100);
  }
  function range(el, x) {
    el.value = x;
    el.style.setProperty('--value', ((x - el.min) / (el.max - el.min)) * 100 + '%');
  }
  const focusTask = $('#focusTask');
  let camera = 'wide';
  for (const task of window.SkydiveTasks) focusTask.add(new Option(task.title, task.id));
  function render(s) {
    if (!state || s.sceneId !== state.sceneId) {
      // Apply the same ring framing across observations, including in-place
      // task changes. Camera study keeps its explicitly selected preset.
      if (pairedTrial && !cameraTrial && view) {
        camera = s.sceneId === 'ring' ? 'front' : 'wide';
        view.setFixedView(camera);
      }
      focusTask.value = s.sceneId;
      $('#sceneTitle').textContent = s.sceneTitle;
      $('#instruction').textContent = s.instruction;
      for (const opt of $('#sceneList').children) {
        opt.setAttribute('aria-pressed', opt.dataset.id === s.sceneId);
        if (opt.dataset.id === s.sceneId) $('#sceneRef').textContent = opt.dataset.ref;
      }
    }
    for (const [key, panel, title] of [
      ['joint', '.joints', 'joint controls'],
      ['ee', '.cartesian', 'end effector controls'],
    ]) {
      const show = s.controls[key];
      if (state && state.controls[key] === show) continue;
      const b = $('#' + key + 'Eye');
      b.title = (show ? 'Hide ' : 'Show ') + title;
      b.setAttribute('aria-label', b.title);
      b.setAttribute('aria-expanded', show);
      b.innerHTML = icon(show ? 'eye' : 'eyeOff');
      $(panel).classList.toggle('closed', !show);
      $('.control-column').classList.toggle(key + '-hidden', !show);
    }
    state = s;
    joints.forEach(({ range: r, field }, i) => {
      const x = s.jointsDeg[i];
      range(r, x);
      if (field !== document.activeElement) field.value = fmt(x);
    });
    [...s.tcp.positionMm, ...s.tcp.rpyDeg].forEach(
      (v, i) => (readings[i].value.textContent = fmt(v, 2)),
    );
    range($('#gripper'), s.gripperMm);
    $('#width').innerHTML = fmt(s.gripperMm, 0) + '<small>mm</small>';
  }
  let api, view, manual, endAttempt, readGrasp, freshStart;
  try {
    const mj = await loadPhysicsEngine();
    ({ api, view, manual, endAttempt, readGrasp, freshStart } = createSimulation(mj, render, () => {
      inputs?.stop();
      gizmo?.stop();
    }, reason => {
      if (SkydiveRecorder.outcome(reason)) return;
      toast(reason === 'success' ? 'Task complete' :
        reason === 'item-fell' ? 'Task failed · Object fell off the table' :
          'Task failed · Destination fell off the table');
    }));
    window.skydive = api;
  } catch (e) {
    console.error(e);
    $('#fault').hidden = false;
    $('#fault').textContent =
      'The scene could not load. Use a browser with WebGL and WebAssembly support and keep the web folder intact.';
    return;
  }
  function command(fn) {
    try {
      fn();
      return true;
    } catch (e) {
      toast(e.message);
      render(state);
      return false;
    }
  }

  inputs = motionInput(api, () => frame, toast);
  gizmo = makeGizmo({ api: manual, getFrame: () => frame, stopKeys: inputs.stop });
  function setMode(axis) {
    if (axisMode === axis) return;
    inputs.stop();
    gizmo.stop();
    manual.stop();
    axisMode = axis;
    SkydiveRecorder.event('control-mode', { axisMode });
    document.body.classList.toggle('axis-mode', axis);
    $('#axisMode').setAttribute('aria-pressed', axis);
    $('#buttonMode').setAttribute('aria-pressed', !axis);
    if (axis) {
      showGrid(false);
      view.resetView();
    }
    syncCameras();
  }
  setMode(document.body.classList.contains('axis-mode'));
  $('#axisMode').onclick = () => setMode(true);
  $('#buttonMode').onclick = () => setMode(false);
  for (const key of ['joint', 'ee']) {
    $('#' + key + 'Eye').onclick = () => api.setControls({ [key]: !state.controls[key] });
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') manual.stop();
  });
  window.addEventListener('blur', manual.stop);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) manual.stop();
  });
  const choices = $('#sceneList'),
    trigger = $('#sceneChoice');
  function menu(open) {
    choices.hidden = !open;
    trigger.setAttribute('aria-expanded', open);
    inputs.stop();
    gizmo.stop();
    if (open) choices.querySelector('[aria-pressed=true]')?.focus();
  }
  for (const task of api.listScenes()) {
    const option = document.createElement('button');
    option.dataset.id = task.id;
    option.dataset.ref = task.ref.startsWith('LIBERO') ? 'Based on ' + task.ref : task.ref;
    option.setAttribute('aria-pressed', task.id === state.sceneId);
    option.innerHTML =
      '<span>' + task.title + '</span><small>' + option.dataset.ref + '</small>' + icon('check');
    option.onclick = () => {
      menu(false);
      trigger.focus();
      if (task.id === state.sceneId) return;
      command(() => {
        api.selectScene(task.id);
        swap(false);
      });
    };
    choices.append(option);
    if (task.id === state.sceneId) $('#sceneRef').textContent = option.dataset.ref;
  }
  trigger.onclick = () => menu(choices.hidden);
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!choices.hidden && !choices.contains(e.target) && !trigger.contains(e.target))
        menu(false);
    },
    true,
  );
  document.addEventListener('focusin', (e) => {
    if (!choices.hidden && !choices.contains(e.target) && !trigger.contains(e.target)) menu(false);
  });
  document.addEventListener('keydown', (e) => {
    if (choices.hidden) return;
    if (e.key === 'Escape') {
      menu(false);
      trigger.focus();
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const arr = [...choices.children];
      const current = arr.indexOf(document.activeElement);
      arr[(current + arr.length + (e.key === 'ArrowUp' ? -1 : 1)) % arr.length].focus();
      e.preventDefault();
    }
  });
  // Keep uncommitted text out of the motion scheduler, including held inputs.
  function stepPicker(id, presets, limit) {
    const field = $(id);
    const box = field.closest('.step-field');
    const group = box.closest('.step');
    box.insertAdjacentHTML('afterbegin', icon('edit'));
    const name = group.getAttribute('aria-label');
    const unit = box.querySelector('span').textContent;
    const step = { value: Number(field.value) };
    const buttons = presets.map((value) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.step = value;
      button.textContent = value;
      button.setAttribute('aria-label', name + ' ' + value + ' ' + unit);
      button.onclick = () => apply(value);
      group.insertBefore(button, box);
      return button;
    });
    function apply(value) {
      if (value !== step.value) SkydiveRecorder.event('step', { control: field.id, value });
      step.value = value;
      field.value = String(value);
      box.classList.toggle('custom', !presets.includes(value));
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', value === presets[i]));
    }
    field.onfocus = () => {
      inputs.stop();
      field.select();
    };
    field.onkeydown = (event) => {
      if (event.isComposing) return;
      if (event.key === 'Escape') field.value = String(step.value);
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        field.blur();
      }
    };
    field.onblur = () => {
      const text = field.value.trim().normalize('NFKC').replace(',', '.');
      const value = Number(text);
      if (/^(?:\d+\.?\d*|\.\d+)$/.test(text) && value > 0 && value <= limit) apply(value);
      else {
        apply(step.value);
        toast(name + ' must be greater than 0 and at most ' + limit + ' ' + unit);
      }
    };
    apply(step.value);
    return step;
  }
  const angles = [0.1, 0.5, 1, 2, 5, 10];
  const jointStep = stepPicker('#jointStep', angles, 360);
  const transStep = stepPicker('#transStep', [1, 2, 5, 10, 20, 50], 2000);
  const rotStep = stepPicker('#rotStep', angles, 360);
  joints.forEach(({ range: r, field, buttons }, i) => {
    const [lo, hi] = limits[i];
    function set(v) {
      const q = state.jointsDeg.slice();
      q[i] = v;
      api.setJoints(q);
    }
    function bump(sign) {
      const current = state.jointsDeg[i];
      const goal = Math.max(lo, Math.min(hi, current + sign * jointStep.value));
      if (Math.abs(goal - current) < 1e-6) throw new RangeError('J' + (i + 1) + ' is at its limit');
      set(goal);
    }
    buttons.forEach((b, k) =>
      inputs.bind(b, 'joint', i, k ? 1 : -1, (k ? '' : 'Shift+') + 'Digit' + (i + 1), jointStep),
    );
    r.oninput = () => command(() => set(Number(r.value)));
    r.onkeydown = (e) => {
      const direction = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[e.key];
      if (direction) {
        e.preventDefault();
        command(() => bump(direction));
      }
    };
    let edited = false;
    field.onfocus = () => {
      edited = false;
      field.select();
    };
    field.oninput = () => {
      edited = true;
    };
    field.onkeydown = (e) => {
      if (e.key === 'Escape') {
        edited = false;
        field.blur();
      }
      if (e.key === 'Enter') field.blur();
    };
    field.onblur = () => {
      if (edited)
        command(() => {
          const x = field.value.trim();
          if (!x || !Number.isFinite(Number(x))) throw new Error('Enter a valid angle.');
          set(Number(x));
        });
      field.value = fmt(state.jointsDeg[i]);
    };
  });
  const shortcuts = ['SW', 'DA', 'QE', 'KI', 'LJ', 'OU'];
  readings.forEach(({ buttons }, i) =>
    buttons.forEach((b, k) =>
      inputs.bind(b, 'ee', i, k ? 1 : -1, 'Key' + shortcuts[i][k], i < 3 ? transStep : rotStep),
    ),
  );
  const frameButtons = { world: ['#world', '#padWorld'], tool: ['#tool', '#padTool'] };
  for (const [name, ids] of Object.entries(frameButtons))
    for (const id of ids)
      $(id).onclick = () => {
        inputs.stop();
        gizmo.stop();
        manual.stop();
        frame = name;
        SkydiveRecorder.event('frame', { frame });
        for (const [key, buttons] of Object.entries(frameButtons))
          for (const b of buttons) $(b).setAttribute('aria-pressed', key === name);
      };
  $('#padClose').onclick = () => {
    gizmo.stop();
    command(() => manual.setGripper(0));
  };
  $('#padOpen').onclick = () => {
    gizmo.stop();
    command(() => manual.setGripper(80));
  };
  inputs.bind($('#lessGrip'), 'gripper', 0, -1, 'BracketLeft');
  inputs.bind($('#moreGrip'), 'gripper', 0, 1, 'BracketRight');
  $('#openGrip').onclick = () => command(() => manual.setGripper(80));
  $('#closeGrip').onclick = () => command(() => manual.setGripper(0));
  $('#gripper').oninput = (e) => command(() => manual.setGripper(Number(e.target.value)));
  const resetScene = $('#reset');
  const resetHome = resetScene.parentElement;
  resetScene.onclick = () => {
    $('#toast').hidden = true;
    api.reset();
    swap(compact && swapped);
    showGrid(false);
  };
  function swap(on) {
    if (fixedCameras && on !== wristFirst) return;
    gizmo.stop();
    swapped = on;
    SkydiveRecorder.event('cameras', { swapped });
    syncCameras();
  }
  function syncCameras() {
    view.setCameras(swapped, compact || !axisMode, fixedCameras);
    for (const [surface, label, main] of [
      [$('#mainView'), $('#mainLabel'), !swapped],
      [$('#wristView'), $('#wristLabel'), swapped],
    ]) {
      label.textContent = main ? (fixedCameras ? 'Fixed camera' : 'External camera') : 'Wrist camera';
      surface.setAttribute('aria-label', label.textContent);
      if (fixedCameras || compact || axisMode || $('#depthMode').value !== 'off') surface.removeAttribute('title');
      else surface.title = main ? 'Drag to orbit, scroll to zoom, right-drag to pan and double-click to reset.' : 'This camera moves with the gripper.';
    }
  }
  $('#swap').onclick = () => swap(!swapped);
  function showGrid(on) {
    view.grid(on);
    $('#grid').setAttribute('aria-pressed', on);
  }
  $('#grid').onclick = () => showGrid($('#grid').getAttribute('aria-pressed') !== 'true');
  $('#recenter').onclick = () => {
    swap(false);
    view.resetView();
  };
  const viewport = $('#viewport');
  function fsIcon() {
    const full = document.fullscreenElement || viewport.classList.contains('fullview');
    const b = $('#fullscreen');
    b.innerHTML = icon(full ? 'shrink' : 'expand');
    b.title = full ? 'Exit full screen' : 'Full screen';
    b.setAttribute('aria-label', b.title);
  }
  $('#fullscreen').onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (viewport.classList.contains('fullview')) viewport.classList.remove('fullview');
    else
      try {
        await viewport.requestFullscreen();
      } catch {
        viewport.classList.add('fullview');
      }
    fsIcon();
  };
  document.addEventListener('fullscreenchange', fsIcon);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      viewport.classList.remove('fullview');
      fsIcon();
    }
  });
  // The manual simulator reuses its scene in Focus. Paired trials return
  // to the task picker and start from a fresh scene on the next entry.
  const focusButton = $('#focusMode');
  const focusActions = $('#focusActions');
  const exitFocus = $('#exitFocus');
  const copySkydive = $('#copySkydive');
  const depthMode = $('#depthMode');
  const depthHome = depthMode.parentElement;
  const depthHint = depthMode.title;
  let fixedPreset;
  if (cameraTrial) {
    fixedPreset = document.createElement('select');
    fixedPreset.id = 'fixedPreset';
    fixedPreset.setAttribute('aria-label', 'Fixed camera preset');
    const locked = new Option('Fixed camera', '');
    locked.hidden = true;
    fixedPreset.add(locked);
    for (const [key, preset] of Object.entries(FixedViews))
      fixedPreset.add(new Option(preset.label, key));
    const selected = history.state?.camera || params.get('camera');
    camera = Object.hasOwn(FixedViews, selected) ? selected : 'front';
    fixedPreset.value = camera;
    view.setFixedView(camera);
    fixedPreset.onchange = () => {
      fixedPreset.blur();
      if (fixedPreset.disabled || !Object.hasOwn(FixedViews, fixedPreset.value)) {
        fixedPreset.value = fixedPreset.disabled ? '' : camera;
        return;
      }
      camera = fixedPreset.value;
      view.setFixedView(camera);
      saveTrialSelection();
    };
  }
  const posePanel = $('.pose');
  const focusTip = $('#focusTip');
  let tipDismissed = false;
  $('#dismissFocusTip').onclick = () => {
    tipDismissed = true;
    focusTip.hidden = true;
    focusButton.focus({ preventScroll: true });
  };
  function syncLayout() {
    const requested = location.hash === '#focus';
    // The welcome screen and #sim share a layout. Only prompt on simulator entry.
    if (requested) tipDismissed = true;
    focusTip.hidden = tipDismissed || location.hash !== '#sim';
    if (compact === requested) return;
    compact = requested;
    inputs.stop();
    gizmo.stop();
    manual.stop();
    if (!choices.hidden) menu(false);
    $('#toast').hidden = true;
    if ($('#docs').open) $('#docs').close();
    document.body.classList.toggle('focus-mode', compact);
    syncCameras();
    if (compact && !axisMode) $('#buttons').append(posePanel);
    else if (posePanel.parentNode !== $('.lower-deck')) $('.lower-deck').append(posePanel);
    if (compact) focusActions.append(recordTrial, copySkydive, resetScene, focusTask, fixedPreset || depthMode);
    else {
      $('.scene-header').append(copySkydive, recordTrial);
      resetHome.append(resetScene);
      depthHome.prepend(depthMode);
    }
    syncTrialControls(recordTrial.dataset.mode);
    copySkydive.querySelector('.prompt-name').textContent = compact ? ' Instrument' : ' prompt';
    copySkydive.setAttribute('aria-label', compact ? 'Copy Instrument' : 'Copy Skydive prompt');
    focusActions.hidden = !compact;
    SkydiveRecorder.event('layout', { compact });
    view.grid(!compact && $('#grid').getAttribute('aria-pressed') === 'true');
    window.scrollTo(0, 0);
  }
  const enterFocus = () => location.replace('#focus');
  focusButton.onclick = enterFocus;
  $('#tryFocus').onclick = enterFocus;
  if (pairedTrial) {
    exitFocus.title = cameraTrial ? 'Back to camera study (Esc)' : 'Back to task selection (Esc)';
    exitFocus.setAttribute('aria-label', exitFocus.title);
  }
  exitFocus.onclick = () => {
    if (!pairedTrial) return location.replace('#sim');
    if (recordTrial.dataset.mode !== 'idle' || $('dialog[open]')) {
      toast('Finish recording and save your files before leaving Focus.');
      return;
    }
    if (cameraTrial) return location.replace('camera-study.html');
    const setup = new URLSearchParams({
      task: state.sceneId, depth: depthMode.value, first: wristFirst ? 'wrist' : 'fixed',
    });
    location.replace('trials.html#' + setup);
  };
  window.addEventListener('hashchange', syncLayout);
  window.addEventListener('keydown', (event) => {
    if (
      event.key === 'Escape' &&
      !event.repeat &&
      !$('dialog[open]') &&
      !focusActions.hidden &&
      !event.target.matches('input[type="text"], textarea, select') &&
      !document.fullscreenElement
    ) {
      exitFocus.click();
    }
  });
  const scene = (pairedTrial && history.state?.task) || params.get('task') || (cameraTrial && 'ring');
  if (api.listScenes().some((s) => s.id === scene)) api.selectScene(scene);
  if (fixedCameras) {
    document.body.classList.add('fixed-cameras');
    // Fixed-camera comparisons never expose the legacy point probes.
    for (const option of depthMode.querySelectorAll('[value="z"], [value="xyz"]')) option.remove();
    for (const id of ['#swap', '#grid', '#recenter']) $(id).hidden = true;
  }
  const initialMode = cameraTrial ? 'off' : (pairedTrial && history.state?.observation) || params.get('depth');
  if ([...depthMode.options].some(o => o.value === initialMode)) depthMode.value = initialMode;
  function syncTrialControls(mode) {
    focusTask.disabled = mode !== 'idle';
    focusTask.title = focusTask.disabled ? 'Task is locked until recording ends.' : 'Start a different task';
    if (cameraTrial) {
      fixedPreset.disabled = mode !== 'idle';
      // Keep the preset name and pitch out of the agent's recording.
      fixedPreset.value = fixedPreset.disabled ? '' : camera;
      fixedPreset.title = fixedPreset.disabled ? 'Camera locked until recording ends.' : 'Change the fixed view without resetting';
    }
    depthMode.disabled = cameraTrial || (compact ? mode !== 'idle' : fixedCameras);
    depthMode.title = !compact ? depthHint : depthMode.disabled
      ? 'Observation is locked until recording ends.' : 'Change observation without resetting the scene';
  }
  let observation;
  function saveTrialSelection() {
    if (!pairedTrial) return;
    // Local files cannot reliably rewrite the query string. Keep both
    // selections in the current history entry so a reload restores them.
    const task = state.sceneId;
    if (location.protocol === 'file:') {
      history.replaceState({ ...history.state, task, observation, camera }, '');
    } else {
      const url = new URL(location.href);
      url.searchParams.set('task', task);
      url.searchParams.set('depth', observation);
      if (cameraTrial) url.searchParams.set('camera', camera);
      history.replaceState(history.state, '', url);
    }
  }
  focusTask.onchange = () => {
    const task = focusTask.value;
    focusTask.blur();
    // Selecting the current scene via the simulator API would reset it.
    if (focusTask.disabled || !task || task === state.sceneId) {
      focusTask.value = state.sceneId;
      return;
    }
    $('#toast').hidden = true;
    if (command(() => api.selectScene(task))) saveTrialSelection();
    else focusTask.value = state.sceneId;
  };
  function applyDepth() {
    observation = depthMode.value;
    const dense = showsMap(observation);
    document.body.classList.toggle('dense', dense);
    document.body.classList.toggle('paired', dense || ((fixedCameras || compare === 'depth') && observation === 'off'));
    view.setDepth(observation);
  }
  depthMode.onchange = () => {
    if (depthMode.disabled || !depthMode.value) {
      depthMode.value = observation;
      return;
    }
    SkydiveRecorder.event('depth-mode', { depth: depthMode.value });
    applyDepth();
    depthMode.blur();
    syncCameras();
    saveTrialSelection();
  };
  applyDepth();
  const recordTrial = SkydiveRecorder.bind(copySkydive, api.getState, () => ({
    arms: 1, frame, axisMode, compact, swapped, trial, fixedCameras,
    depth: depthMode.value, jointDeg: jointStep.value,
    ...(pairedTrial ? { camera, fixedView: FixedViews[camera] } : {}),
    ...(cameraTrial ? {
      compare, observation: 'RGB', freshStart: freshStart(),
      viewport: [innerWidth, innerHeight], fixedPixels: [$('#mainView').width, $('#mainView').height],
    } : {}),
    ...(compare === 'depth' && document.body.classList.contains('paired')
      ? { compare, observation: depthMode.selectedOptions[0].textContent } : {}),
    ...(depthMode.value === 'dense' ? { depthRangesMm: view.depthRanges } : {}),
    ...(depthMode.value === 'height' ? { heightRangeMm: view.heightRange, heightReference: 'table' } : {}),
    translationMm: transStep.value, rotationDeg: rotStep.value,
  }), () => {
    endAttempt();
    inputs.stop();
    gizmo.stop();
    manual.stop();
  }, syncTrialControls, cameraTrial ? readGrasp : undefined);
  syncLayout();

  SkydivePrompt.bind(copySkydive, () => SkydivePrompt.single(state, {
    axisMode, frame, depth: observation,
    // Older bookmarks can start with movable cameras. Changing the map
    // alone must not cause the prompt to claim that those views are fixed.
    trial: trial && (fixedCameras || !showsMap(observation)),
    compare: cameraTrial ? 'camera' : fixedCameras ? 'depth' : compare,
  }));

  async function copy(text) {
    const parent = $('#docs').open ? $('#docs') : document.body;
    if (!await SkydivePrompt.write(text, parent)) return toast('Clipboard access was denied. Select and copy the text manually.');
    if ($('#docs').open) {
      const b = $('#copyCode');
      b.textContent = 'Copied';
      setTimeout(() => {
        b.innerHTML = icon('copy') + 'Copy example';
      }, 1500);
    } else toast('Tool pose copied');
  }
  $('#copyPose').onclick = () => copy(JSON.stringify(state.tcp));
  const snippets = {
    js: [
      'const arm = window.skydive;',
      'console.table(arm.listScenes());',
      'arm.selectScene("block");',
      'arm.jogJoint(1, 5);          // Increase J1 by 5°',
      'arm.step({ee: [5, -5, 10, 0, 0, 0], gripper: -5});',
      'arm.setGripper(40);          // Set the gripper width to 40 mm',
      'console.log(arm.getState());',
    ],
    py: [
      'from example import call, snapshot',
      'print(call("listScenes"))',
      'call("selectScene", "block")',
      'call("jogJoint", 1, 5)',
      'call("step", {"ee": [5, -5, 10, 0, 0, 0]})',
      'call("setGripper", 40)',
      'print(call("getState"))',
      'snapshot("wrist")  # Save the wrist camera image',
    ],
  };
  function docs(lang) {
    $('#codeHint').textContent =
      lang === 'js'
        ? 'Run this example in the developer console for this page.'
        : 'From the bridge folder, run python3 server.py. Open http://127.0.0.1:8765/ and leave the tab open. Run the example from the same folder.';
    $('#code').textContent = snippets[lang].join('\n');
    for (const l of ['js', 'py']) $('#' + l + 'Tab').setAttribute('aria-pressed', l === lang);
  }
  $('#api').onclick = () => {
    inputs.stop();
    docs('js');
    $('#docs').showModal();
  };
  $('#dismiss').onclick = () => $('#docs').close();
  $('#docs').onclick = (e) => {
    if (e.target === $('#docs')) $('#docs').close();
  };
  $('#jsTab').onclick = () => docs('js');
  $('#pyTab').onclick = () => docs('py');
  $('#copyCode').onclick = () => copy($('#code').textContent);
})();
