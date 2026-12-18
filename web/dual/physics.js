/* Two UR5e arms and all dynamic objects in the same MuJoCo world.
 * Each flange carries the same parallel gripper as the single-arm model.
 * The only equality constraints pair the two sliding fingers on each hand.
 */
(function () {
  'use strict';
  const K = window.UR5eKinematics, armModel = window.UR5e;
  const dof = K.limits.length;
  const sides = ['left', 'right'];
  const dt = 0.002;
  // Arm bodies and drives are emitted in the same order. Each arm contributes
  // six hinges and two finger slides before the free-body poses.
  const offset = (side) => {
    if (side === 'left') return 0;
    if (side === 'right') return dof + 2;
    throw new RangeError('Unknown arm.');
  };
  const fmt = (a) => Array.from(a, (x) => Number(x.toPrecision(10))).join(' ');
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const pairs = (xs) => xs.map((x) => x * 0.5);
  const wxyz = ([x,y,z,w]) => fmt([w,x,y,z]);
  function modelText({ bases, table, props }) {
    const meshes = [],
      shapeCache = new Map(),
      drives = [];
    function geom(s, attrs) {
      let desc = 'type="' + s.type + '"';
      if (s.type === 'hull') {
        const points = fmt(s.vertices.flat());
        if (!shapeCache.has(points)) {
          const id = 'part' + meshes.length;
          meshes.push('<mesh name="' + id + '" inertia="convex" vertex="' + points + '"/>');
          shapeCache.set(points, id);
        }
        desc = 'type="mesh" mesh="' + shapeCache.get(points) + '"';
      } else {
        const size = s.size.slice();
        if (s.type === 'cylinder') size[1] *= 0.5;
        desc += ' size="' + fmt(s.type === 'box' ? pairs(size) : size) + '"';
      }
      if (s.fromto) desc += ' fromto="' + fmt(s.fromto) + '"';
      if (s.pos) desc += ' pos="' + fmt(s.pos) + '"';
      if (s.euler) desc += ' euler="' + fmt(s.euler) + '"';
      return '<geom ' + desc + ' ' + attrs + '/>';
    }
    // Objects=1, left arm=2, workbench=4, right arm=8. Adjacent collision
    // proxies on one arm overlap. Only the *opposite* arm is in its arm mask.
    const pairsOfFingers = [];
    function arm(side) {
      const { pos, yaw } = bases[side];
      const bit = side === 'left' ? 2 : 8;
      const other = side === 'left' ? 8 : 2;
      const body = (key) => {
        const mask = 1 | other | (key === 'link0' || key === 'link1' ? 0 : 4);
        return (armModel.shapes[key] || window.robotShapes[key])
          .map((s) => {
            const contact = s.pad
              ? `priority="2" condim="6" friction="${fmt(s.friction)}" solref=".005 1"`
              : 'friction=".48 .002 .00015"';
            return geom(s, `contype="${bit}" conaffinity="${mask}" ${contact}`);
          })
          .join('');
      };
      let xml = `<body name="${side}_base" pos="${fmt(pos)}" euler="0 0 ${yaw}">${body('link0')}`;
      for (let i = 0; i < dof; i++) {
        const [p, q] = armModel.offsets[i],
          [m, cm, I] = armModel.inertia[i];
        const name = side + '_J' + (i + 1);
        const kp = [16000, 20000, 12000, 5000, 4800, 3600][i];
        const kd = [300, 430, 210, 70, 64, 48][i];
        const limit = i < 3 ? 150 : 28;
        xml += `<body name="${side}_link${i + 1}" gravcomp="1" pos="${fmt(p)}" quat="${wxyz(q)}">
          <inertial mass="${m}" pos="${fmt(cm)}" diaginertia="${fmt(I)}"/>
          <joint name="${name}" axis="${fmt(armModel.axes[i])}" armature=".1" range="${fmt(K.limits[i])}"/>
          ${body('link' + (i + 1))}`;
        drives.push(
          `<position joint="${name}" kp="${kp}" kv="${kd}" forcerange="-${limit} ${limit}"/>`,
        );
      }
      xml += `<body name="${side}_hand" gravcomp="1" pos="${fmt(armModel.mount.p)}" quat="${wxyz(armModel.mount.q)}">
        <inertial mass=".73" pos="-.01 0 .03" diaginertia=".001 .0025 .0017"/>${body('hand')}`;
      for (const finger of sides) {
        const name = side + '_' + finger;
        const quat = finger === 'left' ? '1 0 0 0' : '0 0 0 1';
        xml += `<body name="${name}" gravcomp="1" pos="0 0 .0584" quat="${quat}">
          <inertial mass=".015" pos="0 .007 .029" diaginertia=".000004 .000004 .000001"/>
          <joint name="${name}" type="slide" axis="0 1 0" range="0 .04" armature=".045" damping="55"/>
          ${body('finger')}</body>`;
        drives.push(`<position joint="${name}" kp="3200" forcerange="-7 7" ctrlrange="0 .04"/>`);
      }
      pairsOfFingers.push(
        `<joint joint1="${side}_left" joint2="${side}_right" polycoef="0 1 0 0 0" solref=".005 1"/>`,
      );
      return xml + '</body>'.repeat(dof + 2);
    }
    const [width, depth] = table;
    const bench = geom(
      { type: 'box', pos: [0, 0, -0.0275], size: [width, depth, 0.055] },
      'contype="4" conaffinity="1" friction=".58 .003 .0003"',
    );
    const arms = sides.map(arm).join('');
    const objects = props
      .map(({ pos, quat, mass, shapes, friction = 0.65 }, i) => {
        const [x, y, z, w] = quat;
        const total = shapes.reduce((a, s) => a + (s.weight || 1), 0);
        const hulls = shapes
          .map((s) => {
            const partMass = (mass * (s.weight || 1)) / total;
            return geom(s, `mass="${partMass}" friction="${friction} .002 .00025"`);
          })
          .join('');
        return `<body name="prop${i}" pos="${fmt(pos)}" quat="${fmt([w, x, y, z])}"><freejoint/>${hulls}</body>`;
      })
      .join('');
    return `<mujoco model="skydive_dual">
      <compiler angle="radian" autolimits="true" alignfree="false"/>
      <option timestep="${dt}" integrator="implicitfast" solver="Newton" cone="elliptic"
              impratio="12" iterations="25" tolerance="1e-9" gravity="0 0 -9.81"/>
      <default><geom contype="1" conaffinity="15" condim="4" solref=".006 1" solimp=".94 .99 .001"/></default>
      <asset>${meshes.join('')}</asset>
      <worldbody>
        <geom type="plane" pos="0 0 -.74" size="4 4 .05" contype="4" conaffinity="1"/>
        ${bench}${arms}${objects}
      </worldbody>
      <equality>${pairsOfFingers.join('')}</equality>
      <actuator>${drives.join('')}</actuator>
    </mujoco>`;
  }

  window.buildDualPhysics = function (mj, config) {
    const model = mj.MjModel.from_xml_string(modelText(config));
    const data = new mj.MjData(model);
    const objects = config.props.map((p, i) => ({
      node: p.node,
      index: mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, 'prop' + i),
    }));
    const bodyId = name => mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, name);
    const fingers = ['left_left','left_right','right_left','right_right'].map(bodyId);
    const geomBody = model.geom_bodyid.slice(), geomType = model.geom_contype.slice();
    // Scoring is a separate reader. No object state enters step() or the GUI.
    function contacts() {
      const hits = objects.map(() => ({ pads: 0, arm: false, support: false, other: false }));
      const count = data.ncon, list = data.contact;
      try {
        for (let i = 0; i < count; i++) {
          const c = list.get(i);
          try {
            if (c.exclude || c.dist > 0) continue;
            for (const [k, o] of objects.entries()) {
              const g = geomBody[c.geom1] === o.index ? c.geom2 : geomBody[c.geom2] === o.index ? c.geom1 : -1;
              if (g < 0) continue;
              const pad = fingers.indexOf(geomBody[g]);
              if (pad >= 0) hits[k].pads |= 1 << pad;
              if (geomType[g] & 10) hits[k].arm = true;
              if (geomType[g] & 4) hits[k].support = true;
              if (geomType[g] & 1) hits[k].other = true;
            }
          } finally { c.delete(); }
        }
      } finally { list.delete(); }
      return hits;
    }
    const advance = (n) => {
      for (let k = 0; k < n; k++) mj.mj_step(model, data);
    };
    function read(side) {
      const j = offset(side),
        q = data.qpos;
      const joints = K.limits.map(([lo, hi], i) => clamp(q[j + i], lo, hi));
      const left = clamp(q[j + dof], 0, 0.04),
        right = clamp(q[j + dof + 1], 0, 0.04);
      if (!joints.every(Number.isFinite) || !Number.isFinite(left + right))
        throw new Error('Invalid physics state. Reset the scene to continue.');
      return { joints, left, right, width: clamp((left + right) * 1000, 0, 80) };
    }
    function reset() {
      mj.mj_resetData(model, data);
      for (const side of sides) {
        const home = [...K.home, 0.04, 0.04];
        data.qpos.set(home, offset(side));
        data.ctrl.set(home, offset(side));
      }
      mj.mj_forward(model, data);
      advance(125);
    }
    function paint() {
      mj.mj_kinematics(model, data);
      const p = data.xpos,
        q = data.xquat;
      let moved = false;
      for (const { node, index: i } of objects) {
        const v = node.position,
          t = node.quaternion;
        if (
          Math.abs(v.x - p[3 * i]) + Math.abs(v.y - p[3 * i + 1]) + Math.abs(v.z - p[3 * i + 2]) <
            0.000015 &&
          Math.abs(t.x - q[4 * i + 1]) +
            Math.abs(t.y - q[4 * i + 2]) +
            Math.abs(t.z - q[4 * i + 3]) +
            Math.abs(t.w - q[4 * i]) <
            0.00015
        )
          continue;
        moved = true;
        node.position.set(p[3 * i], p[3 * i + 1], p[3 * i + 2]);
        node.quaternion.set(q[4 * i + 1], q[4 * i + 2], q[4 * i + 3], q[4 * i]);
      }
      return moved;
    }
    function drive(goals) {
      // Prepare *both* sides before moving any actuator. All requested joints
      // share one smooth ramp and advance together on the same physics ticks.
      const ramps = [],
        jaws = [];
      let distance = 0,
        jawTime = 0;
      for (const side of Object.keys(goals)) {
        const j = offset(side);
        const { q, gap } = goals[side];
        if (gap !== undefined) {
          if (!Number.isFinite(gap) || gap < 0 || gap > 80) throw new RangeError('Gripper opening is out of range.');
          jawTime = Math.max(jawTime, 0.22 + Math.abs(gap - read(side).width) / 240);
          jaws.push({ j, target: gap / 2000 });
        }
        if (q == null) continue;
        if (
          q.length !== dof ||
          K.limits.some(
            ([lo, hi], i) => !Number.isFinite(q[i]) || q[i] < lo - 1e-8 || q[i] > hi + 1e-8,
          )
        )
          throw new RangeError('Target exceeds the joint limits.');
        const start = Array.from(data.ctrl.subarray(j, j + dof));
        const delta = start.map((v, i) => q[i] - v);
        distance = Math.max(distance, ...delta.map(Math.abs));
        ramps.push({ j, start, delta });
      }
      for (const { j, target } of jaws) data.ctrl[j + dof] = data.ctrl[j + dof + 1] = target;
      const duration = Math.max(0.025, (1.5 * distance) / 0.8, Math.sqrt((6 * distance) / 8));
      const count = ramps.length ? Math.ceil(duration / dt) : 0;
      let elapsed = 0;
      while (elapsed < count) {
        const t = ++elapsed / count,
          u = t * t * (3 - 2 * t);
        const ctrl = data.ctrl;
        for (const { j, start, delta } of ramps) {
          for (let i = 0; i < dof; i++) ctrl[j + i] = start[i] + delta[i] * u;
        }
        mj.mj_step(model, data);
        // Joint tracking errors alone stop a blocked synchronized motion.
        // No object poses, contacts or task IDs enter the controller.
        const q = data.qpos;
        if (
          ramps.some(({ j, start }) =>
            start.some((_, i) => Math.abs(ctrl[j + i] - q[j + i]) > 0.045),
          )
        ) {
          for (const { j } of ramps) ctrl.set(q.subarray(j, j + dof), j);
          break;
        }
      }
      advance(Math.max(count ? 125 : 0, Math.ceil(jawTime / dt) - elapsed));
    }
    function dispose() {
      data.delete();
      model.delete();
    }
    reset();
    return { read, drive, advance, paint, reset, dispose, dt, contacts };
  };
})();
