// Each pointer and physical key owns its press. Commands due in the same
// frame share a single motion step.
(function () {
  'use strict';
  window.motionInput = function (api, getFrame, toast) {
    const $ = (sel) => document.querySelector(sel);
    const active = new Map(),
      keys = new Map(),
      operations = [];
    const firstRepeat = 330,
      interval = 90;
    let raf = 0;
    const visible = (op) =>
      !document.body.classList.contains('axis-mode') &&
      (op.type === 'gripper' || api.getState().controls[op.type]);
    function highlight() {
      const held = new Set([...active.values()].map((press) => press.op));
      for (const op of operations) op.el.classList.toggle('held', held.has(op));
    }
    function stop() {
      active.clear();
      cancelAnimationFrame(raf);
      raf = 0;
      highlight();
    }
    function execute(list) {
      const unique = new Set(list);
      const sums = { joint: Array(7).fill(0), ee: Array(6).fill(0), gripper: [0] };
      const state = api.getState();
      for (const op of unique) {
        if (!visible(op)) continue;
        const step = op.step?.value ?? 1;
        sums[op.type][op.index] += op.sign * step;
      }
      // Opposite directions cancel, including when one of the two presses
      // entered its repeat phase a few milliseconds before the other.
      for (const { op } of active.values()) {
        if (op.sign * sums[op.type][op.index] < 0) sums[op.type][op.index] = 0;
      }
      const data = {};
      const joints = sums.joint.map((v, i) => {
        if (v === 0) return 0;
        const [lo, hi] = PandaKinematics.limits[i].map((a) => (a * 180) / Math.PI);
        const at = state.jointsDeg[i];
        const d = Math.max(lo, Math.min(hi, at + v)) - at;
        return Math.abs(d) < 1e-6 ? 0 : d;
      });
      if (joints.some(Boolean)) data.joints = joints;
      if (sums.ee.some(Boolean)) {
        data.ee = sums.ee;
        data.frame = getFrame();
      }
      const grip = state.gripperMm;
      const dg = Math.max(0, Math.min(80, grip + sums.gripper[0])) - grip;
      if (dg) data.gripper = dg;
      if (!Object.keys(data).length) return;
      try {
        api.step(data);
      } catch (e) {
        stop();
        toast(e.message);
      }
    }
    function advance(now) {
      const commands = [];
      for (const press of active.values()) {
        if (press.pending || now >= press.next) {
          commands.push(press.op);
          if (!press.pending) press.next = now + interval;
          press.pending = false;
        }
      }
      if (commands.length) execute(commands);
    }
    function pump() {
      raf = 0;
      advance(performance.now());
      if (active.size) raf = requestAnimationFrame(pump);
    }
    function begin(id, op) {
      if (active.has(id)) return;
      const now = performance.now();
      let next = now + firstRepeat;
      for (const held of active.values()) if (now - held.start < 35) next = held.next;
      active.set(id, { op, pending: true, start: now, next });
      highlight();
      if (!raf) raf = requestAnimationFrame(pump);
    }
    function finish(id, cancel = false) {
      const press = active.get(id);
      if (!press) return;
      // A quick press can be released before the browser paints its first frame.
      if (!cancel && press.pending) advance(performance.now());
      active.delete(id);
      if (!active.size) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      highlight();
    }
    function wire(el, op) {
      el.onpointerdown = (e) => {
        if (e.button !== 0 || el.disabled || !visible(op)) return;
        e.preventDefault();
        if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
        // The browser may not offer capture to synthetic/remote events.
        try {
          el.setPointerCapture(e.pointerId);
        } catch {}
        begin('p' + e.pointerId, op);
      };
      el.onlostpointercapture = (e) => finish('p' + e.pointerId, true);
      el.oncontextmenu = (e) => e.preventDefault();
      el.onclick = (e) => {
        // Real mouse/touch clicks have already been processed on pointerdown.
        if (e.detail || el.disabled || !visible(op)) return;
        execute([op]);
      };
    }
    function bind(el, type, index, sign, shortcut, step) {
      const op = { el, type, index, sign, step };
      el.dataset.motion =
        (type === 'joint'
          ? 'J' + (index + 1)
          : type === 'ee'
            ? ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'][index]
            : 'G') + (sign > 0 ? '+' : '-');
      el.title =
        el.getAttribute('aria-label') +
        ' · ' +
        shortcut
          .replace('Key', '')
          .replace('Digit', '')
          .replace('BracketLeft', '[')
          .replace('BracketRight', ']') +
        ' · Hold to repeat';
      keys.set(shortcut, op);
      operations.push(op);
      wire(el, op);
    }
    window.addEventListener('pointerup', (e) => finish('p' + e.pointerId), true);
    window.addEventListener('pointercancel', (e) => finish('p' + e.pointerId, true), true);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        stop();
        return;
      }
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.isComposing ||
        $('dialog[open]') ||
        !$('#sceneList').hidden ||
        e.target.matches('input,select,textarea,[contenteditable]')
      )
        return;
      const shortcut = (e.shiftKey && e.code.startsWith('Digit') ? 'Shift+' : '') + e.code;
      const op = keys.get(shortcut);
      if (!op || !visible(op)) return;
      e.preventDefault();
      if (e.repeat) return;
      begin('k' + e.code, op);
    });
    window.addEventListener('keyup', (e) => finish('k' + e.code));
    window.addEventListener('blur', stop);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', stop);
    return { bind, stop };
  };
})();
