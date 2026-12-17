/* Fixed, relative controls. Their layout and sensitivity are independent
   of both cameras, the robot pose, and the task objects. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s),
    P = (x = 0, y = 0) => new THREE.Vector2(x, y);
  const pi = Math.PI,
    rad = pi / 180,
    axis = ['X', 'Y', 'Z'],
    turn = ['Roll', 'Pitch', 'Yaw'];
  const colors = ['#e83d46', '#07986b', '#2269ef'];
  // Isometric projection of the right-handed X, Y, Z triad.
  const c = 1 / Math.sqrt(2),
    s = 1 / Math.sqrt(6);
  const basis = [P(c, s), P(c, -s), P(0, -2 * s)];
  const f = (x) => x.toFixed(2),
    pt = (p) => f(p.x) + ' ' + f(p.y);
  const line = (p, q) => 'M' + pt(p) + ' L' + pt(q);
  const pos = (p) => 'x="' + f(p.x) + '" y="' + f(p.y) + '"';
  const circle = (p) => 'cx="' + f(p.x) + '" cy="' + f(p.y) + '"';
  const marker = (p, d, size) => {
    const n = P(-d.y, d.x).multiplyScalar(0.47 * size);
    const start = p.clone().addScaledVector(d, -0.55 * size);
    const tip = p.clone().addScaledVector(d, 0.55 * size);
    return (
      '<path fill="currentColor" stroke="white" stroke-width="1.2" d="' +
      line(tip, start.clone().add(n)) +
      ' L' +
      pt(start.sub(n)) +
      ' Z"/>'
    );
  };
  const group = (h) =>
    '<g data-handle="' + h.key + '" aria-label="' + h.name + '" style="color:' + colors[h.i] + '">';
  const hub = (p, id) =>
    '<circle id="' +
    id +
    '" ' +
    circle(p) +
    ' r="7" fill="#253856" stroke="white" stroke-width="2"/>' +
    '<circle ' +
    circle(p) +
    ' r="2.4" fill="white"/>';
  const grab = (p, neg = false) =>
    '<circle ' +
    (neg ? 'class="negative"' : 'data-grip') +
    ' ' +
    circle(p) +
    ' r="12" fill="transparent"/>';

  function arrows(w, h, o) {
    const compact = w < 245,
      r = Math.min((h - 12) * 0.5 - 22, (w - 28) * 0.5 - 17, 144);
    const handles = axis.map((key, i) => {
      const dir = basis[i].clone().normalize();
      // Longer horizontal strokes on a wide pad increase the target area.
      const length = i === 2 ? r : Math.min(r * 1.48, (w * 0.5 - 36) / dir.x);
      const point = o.clone().addScaledVector(dir, length);
      const back = o.clone().addScaledVector(dir, -length);
      return { i, key, dir, point, back, name: 'Move along ' + key };
    });
    const text = handles
      .map((a) => {
        const { dir, point, back } = a;
        const label = (sign) => {
          const p = (sign > 0 ? point : back)
            .clone()
            .addScaledVector(dir, (a.i === 2 ? 17 : 21) * sign);
          return (
            '<text class="axis-text" style="font-size:' +
            (compact ? 12 : 15) +
            'px" ' +
            pos(p) +
            '>' +
            (sign > 0 ? '+' : '−') +
            a.key +
            '</text>'
          );
        };
        return (
          group(a) +
          '<path class="stroke axis-line" d="' +
          line(o, point) +
          '"/>' +
          '<path class="stroke back" d="' +
          line(o, back) +
          '"/>' +
          marker(point, dir, compact ? 13 : 17) +
          marker(back, dir.clone().negate(), compact ? 12 : 15) +
          '<path class="hit" d="' +
          line(point, back) +
          '"/>' +
          grab(point) +
          grab(back, true) +
          label(1) +
          label(-1) +
          '</g>'
        );
      })
      .join('');
    return { handles, markup: text + hub(o, 'gizmoCenter') };
  }

  function rings(w, h, o) {
    const compact = w < 255;
    const r = Math.min((h - 23) * 0.5, (w - (compact ? 7 : 148)) * 0.5, 144);
    const handles = axis.map((name, i) => {
      const u = basis[(i + 1) % 3],
        v = basis[(i + 2) % 3];
      const at = (t) =>
        o
          .clone()
          .addScaledVector(u, r * Math.cos(t))
          .addScaledVector(v, r * Math.sin(t));
      const angle = (p) => {
        const a = p.clone().sub(o);
        if (a.length() < r * 0.2) return null;
        // Invert the two projected basis vectors of this ring. The determinant
        // sign is essential for distinguishing the three positive directions.
        const det = u.cross(v);
        return Math.atan2(u.cross(a) / det, a.cross(v) / det);
      };
      const theta = [225, 315, 45][i] * rad;
      const point = at(theta),
        dir = at(theta + 0.01)
          .sub(at(theta - 0.01))
          .normalize();
      const view = [1, -1, 1];
      const phase = Math.atan2(-view[(i + 1) % 3], view[(i + 2) % 3]);
      const arc = (start, n) =>
        'M' + Array.from({ length: n + 1 }, (_, j) => pt(at(start + (j * pi) / 48))).join(' L');
      return {
        i,
        key: 'R' + name.toLowerCase(),
        name: turn[i] + ' around the ' + name + ' axis',
        point,
        angle,
        dir,
        at,
        theta,
        arc,
        phase,
        ring: true,
      };
    });
    const text = handles
      .map((a) => {
        const { point, dir, arc, phase } = a;
        const side = a.i === 2 ? 1 : -1;
        const x = o.x + (r + 46) * side;
        const label = compact
          ? ''
          : '<path stroke="currentColor" opacity=".62" stroke-width="1.6" d="' +
            line(point.clone().add(P(side * 12, 0)), P(x - side * 25, point.y)) +
            '"/>' +
            '<text class="label" x="' +
            f(x) +
            '" y="' +
            f(point.y) +
            '">' +
            turn[a.i] +
            '</text>';
        return (
          group(a) +
          '<path class="stroke back" d="' +
          arc(phase + pi, 48) +
          '"/>' +
          '<path class="stroke" d="' +
          arc(phase, 48) +
          '"/>' +
          '<path class="hit" data-arc d="' +
          arc(phase, 96) +
          '"/>' +
          marker(point, dir, compact ? 13 : 16) +
          grab(point) +
          label +
          '</g>'
        );
      })
      .join('');
    return { handles, markup: text + hub(o, 'ringCenter') };
  }

  window.makeGizmo = function ({ api, getFrame, stopKeys }) {
    let drag = null,
      fine = false;
    const pads = [$('#movePad'), $('#turnPad')],
      layouts = new Map();
    function draw(svg) {
      const { width: w, height: h } = svg.getBoundingClientRect();
      if (w < 70 || h < 85) return;
      const o = P(w / 2, h / 2);
      const data = (svg === pads[0] ? arrows : rings)(w, h, o);
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      svg.innerHTML = data.markup;
      layouts.set(svg, { o, ...data });
    }
    function highlight(svg, h) {
      for (const el of svg.querySelectorAll('[data-handle]')) {
        const match = el.dataset.handle === h?.key;
        el.classList.toggle('hot', match);
        el.classList.toggle('faint', !!h && !match);
      }
    }
    const local = (svg, e) => {
      const b = svg.getBoundingClientRect();
      return P(e.clientX - b.left, e.clientY - b.top);
    };
    function pick(svg, e) {
      const g = layouts.get(svg);
      const key = e.target.closest('[data-handle]')?.dataset.handle;
      if (!g || !key) return null;
      const p = local(svg, e);
      if (p.distanceTo(g.o) < 8) return null;
      let best = Infinity,
        choice;
      for (const a of g.handles) {
        const dist = Math.min(a.point.distanceTo(p), a.back ? a.back.distanceTo(p) : Infinity);
        if (dist < best) {
          best = dist;
          choice = a;
        }
      }
      if (best <= 12) return choice;
      // The wide touch paths overlap. Select the visible line nearest the finger.
      best = Infinity;
      for (const a of g.handles) {
        const t = a.ring ? a.angle(p) : null;
        const dist = a.ring
          ? t === null
            ? Infinity
            : p.distanceTo(a.at(t))
          : Math.abs(p.clone().sub(g.o).cross(a.dir));
        if (dist < best) {
          best = dist;
          choice = a;
        }
      }
      return choice;
    }
    function stop() {
      if (!drag) return;
      const { id, svg } = drag;
      drag = null;
      if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id);
      svg.classList.remove('manipulating');
      highlight(svg, null);
    }
    function begin(e) {
      if (e.button !== 0 || drag) return;
      const svg = e.currentTarget,
        h = pick(svg, e);
      if (!h) return;
      e.preventDefault();
      stopKeys();
      const p = local(svg, e);
      drag = {
        svg,
        id: e.pointerId,
        h,
        p,
        t: h.ring ? h.angle(p) : null,
        frame: getFrame(),
        scale: fine || e.shiftKey ? 0.2 : 1,
      };
      svg.setPointerCapture(e.pointerId);
      svg.classList.add('manipulating');
      highlight(svg, h);
    }
    // Fixed subdivisions depend only on the gesture. On rejection stop
    // immediately, without probing the environment to infer a contact point.
    function send(d, amount) {
      const delta = [0, 0, 0, 0, 0, 0],
        index = d.h.i + (d.h.ring ? 3 : 0);
      const max = d.h.ring ? 2 : 5;
      const length = Math.min(Math.abs(amount), d.h.ring ? 180 : 1250);
      if (length < 1e-5) return;
      const count = Math.ceil(length / max);
      delta[index] = (Math.sign(amount) * length) / count;
      for (let i = 0; i < count && drag === d; i++) {
        try {
          api.moveEE(delta, d.frame);
        } catch (err) {
          if (!(err instanceof RangeError)) throw err;
          return;
        }
      }
    }
    function move(e) {
      if (!drag) {
        highlight(e.currentTarget, pick(e.currentTarget, e));
        return;
      }
      const d = drag;
      if (e.pointerId !== d.id) return;
      const p = local(d.svg, e);
      if (d.h.ring) {
        const t = d.h.angle(p),
          last = d.t;
        d.t = t;
        if (t === null || last === null) return;
        const da = Math.atan2(Math.sin(t - last), Math.cos(t - last));
        if (Math.abs(da) < pi * 0.75) send(d, (da / rad) * d.scale);
      } else {
        const along = p.clone().sub(d.p).dot(d.h.dir);
        d.p = p;
        send(d, along * 2 * d.scale); // Standard sensitivity is 2 mm per CSS pixel.
      }
    }
    function release(e) {
      if (e.pointerId !== drag?.id) return;
      if (e.type === 'pointerup') move(e);
      stop();
    }
    const observer = new ResizeObserver((changes) => {
      for (const { target } of changes) {
        if (target === drag?.svg) stop();
        draw(target);
      }
    });
    for (const svg of pads) {
      observer.observe(svg);
      svg.addEventListener('pointerdown', begin);
      svg.addEventListener('pointermove', move);
      svg.addEventListener('pointerleave', () => {
        if (svg !== drag?.svg) highlight(svg, null);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
        svg.addEventListener(type, release);
      svg.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    for (const name of ['normal', 'fine'])
      $('#' + name).onclick = () => {
        stop();
        fine = name === 'fine';
        $('#normal').setAttribute('aria-pressed', !fine);
        $('#fine').setAttribute('aria-pressed', fine);
      };
    for (const type of ['blur', 'pagehide', 'resize']) window.addEventListener(type, stop);
    for (const type of ['fullscreenchange', 'visibilitychange'])
      document.addEventListener(type, stop);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') stop();
    });
    return { stop };
  };
})();
