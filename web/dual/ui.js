(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const sides = ['left', 'right'],
    names = { left: 'Left', right: 'Right' };
  const axes = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'];
  const icon = (name) => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
  let api,
    linked = false, mirrored = false,
    frame = 'world',
    timer;
  function warn(error) {
    clearTimeout(timer);
    $('message').textContent = error.message || String(error);
    $('message').hidden = false;
    timer = setTimeout(() => {
      $('message').hidden = true;
    }, 2200);
  }
  function run(fn) {
    try {
      return fn();
    } catch (e) {
      stop();
      warn(e);
    }
  }
  function pressed(el, value) {
    el.setAttribute('aria-pressed', String(value));
  }
  function stepPicker(id, units, values, limit) {
    const input = $(id),
      label = input.parentElement;
    let current = +input.value;
    const choices = values.map((n) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.step = n;
      btn.textContent = n;
      btn.setAttribute('aria-label', id === 'mm' ? 'Move ' + n + ' mm' : 'Rotate ' + n + '°');
      label.before(btn);
      btn.onclick = () => set(n);
      return btn;
    });
    function set(v) {
      if (!Number.isFinite(v) || v < 0.01 || v > limit) {
        warn(new Error('Choose a step from 0.01 to ' + limit + (units === '°' ? '°' : ' mm') + '.'));
        v = current;
      }
      if (current !== v) SkydiveRecorder.event('step', { control: id, value: v });
      current = v;
      input.value = v;
      for (const c of choices) pressed(c, +c.dataset.step === v);
      label.classList.toggle('custom', !values.includes(v));
    }
    input.onfocus = () => input.select();
    input.onblur = () => set(Number(input.value.trim()));
    input.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        input.value = current;
        input.blur();
      }
      if (e.key === 'Enter') input.blur();
    };
    set(current);
    return () => current;
  }
  const mm = stepPicker('mm', 'mm', [1, 2, 5, 10, 20, 50], 100);
  const deg = stepPicker('deg', '°', [0.1, 0.5, 1, 2, 5, 10], 45);
  const active = new Map();
  let pending = [],
    request = 0;
  function stop() {
    for (const press of active.values()) press.el.classList.remove('held');
    active.clear();
    pending = [];
    cancelAnimationFrame(request);
    request = 0;
  }
  function send(batch) {
    const state = api.getState(),
      commands = {};
    // Contacts from different fingers or pointers are processed in the same
    // frame. The same linked button pressed on both panels counts only once.
    const seen = new Set();
    for (const part of batch) {
      for (const side of linked ? sides : [part.side]) {
        // Reflect a translation in X, and an axial rotation in Y and Z.
        const flip = mirrored && side !== part.side && [0,4,5].includes(part.axis);
        const key = side + ':' + (flip ? axes[part.axis] + (part.value < 0 ? '+' : '-') : part.code);
        if (seen.has(key)) continue;
        seen.add(key);
        const cmd = (commands[side] ??= { frame, ee: [0, 0, 0, 0, 0, 0] });
        if (part.axis !== undefined) {
          cmd.ee[part.axis] += (flip ? -1 : 1) * part.value * (part.axis < 3 ? mm() : deg());
        } else {
          const opening = state[side].gripperMm;
          const target =
            part.gap ?? Math.min(80, Math.max(0, opening + (cmd.gripper || 0) + part.value));
          cmd.gripper = target - opening;
        }
      }
    }
    if (Object.keys(commands).length) api.step(commands);
  }
  function pump(now) {
    request = 0;
    const batch = pending;
    pending = [];
    for (const press of active.values()) {
      if (now >= press.next) {
        batch.push(press.part);
        press.next = now + 105;
      }
    }
    if (batch.length) run(() => send(batch));
    if (active.size && !request) request = requestAnimationFrame(pump);
  }
  function enqueue(part) {
    pending.push(part);
    if (!request) request = requestAnimationFrame(pump);
  }
  function bind(el, part) {
    el.dataset.motion = part.side + '-' + part.code;
    el.oncontextmenu = (e) => e.preventDefault();
    el.onpointerdown = (e) => {
      if (e.button !== 0) return;
      if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
      e.preventDefault();
      if (e.isTrusted) el.setPointerCapture(e.pointerId);
      enqueue(part);
      if (part.gap === undefined) {
        active.set(e.pointerId, { el, part, next: performance.now() + 350 });
        el.classList.add('held');
      }
    };
    el.onclick = (e) => {
      if (e.detail === 0) enqueue(part);
    };
    el.onlostpointercapture = release;
  }
  function release(e) {
    const press = active.get(e.pointerId);
    if (press) {
      press.el.classList.remove('held');
      active.delete(e.pointerId);
    }
  }
  for (const event of ['pointerup', 'pointercancel']) window.addEventListener(event, release, true);
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', stop);
  function button(parent, aria, content, part, cls = '') {
    const el = document.createElement('button');
    el.className = cls;
    el.type = 'button';
    el.innerHTML = content;
    el.setAttribute('aria-label', aria);
    parent.append(el);
    bind(el, part);
  }
  const indicators = {};
  for (const side of sides) {
    const name = names[side],
      panel = document.createElement('section');
    panel.className = 'panel ' + side;
    panel.setAttribute('aria-label', name + ' arm controls');
    panel.innerHTML =
      '<header><h2><b>' +
      (side === 'left' ? 'L' : 'R') +
      '</b>' +
      name +
      ' arm</h2>' +
      '<div class="grip"><div class="arm-value">' +
      icon('hand') +
      '<output></output>mm</div></div></header>';
    const grip = panel.querySelector('.grip');
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = 0;
    slider.max = 80;
    slider.step = 1;
    slider.setAttribute('aria-label', name + ' gripper opening in millimeters');
    button(grip, 'Close ' + side + ' gripper', 'Close', { side, code: 'close', gap: 0 });
    button(grip, 'Narrow ' + side + ' gripper by 1 mm', icon('minus'), { side, code: 'gap-', value: -1 }, 'nudge');
    grip.append(slider);
    button(grip, 'Widen ' + side + ' gripper by 1 mm', icon('plus'), { side, code: 'gap+', value: 1 }, 'nudge');
    button(grip, 'Open ' + side + ' gripper', 'Open', { side, code: 'open', gap: 80 });
    let sliding = false;
    slider.oninput = () => {
      sliding = true;
      slider.style.setProperty('--fill', slider.value * 1.25 + '%');
    };
    slider.onchange = () => {
      sliding = false;
      run(() => send([{ side, code: 'slider', gap: +slider.value }]));
    };
    slider.onpointercancel = () => {
      sliding = false;
      render(api.getState());
    };
    indicators[side] = { slider, out: grip.querySelector('output'), sliding: () => sliding };
    for (let row = 0; row < 2; row++) {
      const axesRow = document.createElement('div');
      axesRow.className = 'axes';
      axesRow.setAttribute('aria-label', row ? 'Rotate' : 'Move');
      for (let i = 3 * row; i < 3 * row + 3; i++) {
        const pair = document.createElement('div'),
          label = document.createElement('b');
        pair.className = 'pair';
        label.textContent = axes[i];
        for (const value of [-1, 1]) {
          const code = axes[i] + (value < 0 ? '-' : '+');
          if (value === 1) pair.append(label);
          button(pair, name + ' arm ' + code, icon(value < 0 ? 'minus' : 'plus'), {
            side,
            code,
            axis: i,
            value,
          });
        }
        axesRow.append(pair);
      }
      panel.append(axesRow);
    }
    $('panels').append(panel);
  }
  function render(state) {
    $('task').value = state.sceneId;
    if ($('goal').textContent !== state.instruction) $('goal').textContent = state.instruction;
    $('task').title = state.instruction;
    for (const side of sides) {
      const width = state[side].gripperMm;
      const { slider, out, sliding } = indicators[side];
      if (!sliding()) {
        slider.value = width;
        slider.style.setProperty('--fill', width * 1.25 + '%');
      }
      if (out.value !== width.toFixed(1)) out.value = width.toFixed(1);
    }
  }
  function sync(on, mirror = false) {
    stop();
    linked = on;
    mirrored = mirror;
    SkydiveRecorder.event('sync', { linked, mirrored });
    pressed($('independent'), !linked);
    pressed($('sync'), linked && !mirrored);
    pressed($('mirror'), mirrored);
    document.body.classList.toggle('linked', on);
  }
  function change(fn) {
    sync(false);
    $('message').hidden = true;
    run(fn);
    render(api.getState());
  }
  $('independent').onclick = () => sync(false);
  $('sync').onclick = () => sync(!linked || mirrored);
  $('mirror').onclick = () => sync(!mirrored, !mirrored);
  $('back').onclick = e => {
    if (SkydiveRecorder.active) { e.preventDefault(); warn('Finish your recording first.'); }
  };
  window.SkydivePrompt.bind($('copySkydive'), () => {
    const coordinates =
      frame === 'world'
        ? 'Base is selected. In the global view +X goes right, +Y goes away and +Z goes up.'
        : 'Tool is selected. Each arm moves along its own gripper axes.';
    return [
      'Complete “' + $('task').selectedOptions[0].text + '” in the dual-arm simulator.',
      api.getState().instruction,
      'Use only the fixed global and two wrist views and the on-screen arm, gripper and step controls.',
      coordinates,
      'Coordination starts in ' + (mirrored ? 'Mirror' : linked ? 'Sync' : 'Separate') + '. Separate controls each arm independently. Sync applies the same command to both. In Base, Mirror reflects X, Ry and Rz for the opposite arm. Press Esc to unlink.',
      'You have 4 minutes from the first arm or gripper command. Stop when the result appears. Do not reset, shuffle, change task, inspect source code or call an API.',
      'Report the outcome from the camera views and mention any uncertainty.',
    ].join(' ');
  });
  for (const key of ['world', 'tool'])
    $(key).onclick = () => {
      stop();
      frame = key;
      if (mirrored && key === 'tool') sync(false);
      $('mirror').disabled = key === 'tool';
      SkydiveRecorder.event('frame', { frame });
      for (const k of ['world', 'tool']) pressed($(k), k === key);
    };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') sync(false);
  });
  $('task').onchange = () => change(() => api.selectScene($('task').value));
  $('reset').onclick = () => change(() => api.reset());
  $('shuffleTask').onclick = () => change(() => api.randomize());
  function fatal(e) {
    stop();
    document.querySelector('main').inert = true;
    $('busy').textContent = 'Unable to run the simulator. Try a browser with WebGL and WebAssembly support. ' + e.message;
    $('busy').hidden = false;
    console.error(e);
  }
  document.querySelector('main').inert = true;
  (async () => {
    const [mj] = await Promise.all([window.loadPhysicsEngine(), window.loadDualMeshes()]);
    api = window.createDualSimulation(mj, render, fatal, reason => {
      stop();
      if (!SkydiveRecorder.outcome(reason)) warn(reason === 'success' ? 'Task complete' : 'Task failed · Object fell off the table');
    });
    window.skydive = api;
    const record = SkydiveRecorder.bind($('copySkydive'), api.getState, () => ({
      arms: 2, robot: 'UR5e', gripper: 'parallel-80mm', observation: 'RGB',
      fixedCameras: true, cameras: ['global','leftWrist','rightWrist'], layout: api.layout,
      globalView: { position: [0,-.60,.88], target: [0,0,.08], verticalFovDeg: 42 },
      depth: 'off', frame, linked, mirrored, translationMm: mm(), rotationDeg: deg(),
    }), stop, mode => {
      $('task').disabled = $('shuffleTask').disabled = mode !== 'idle';
    });
    $('back').after(record);
    $('busy').hidden = true;
    document.querySelector('main').inert = false;
  })().catch(fatal);
})();
