/* World coordinates are shared. Each IK solve takes place in that robot's
 * unrotated base frame. The controller only reads joint and finger feedback. */
(function (root) {
  'use strict';
  const K = root.UR5eKinematics,
    T = root.THREE;
  const sides = ['left', 'right'];
  const bases = {
    left: { pos: [-0.648, 0, 0], yaw: 0 },
    right: { pos: [0.648, 0, 0], yaw: Math.PI },
  };
  const table = [1.68, 1];
  const tasks = {
    lift_pot: 'Grip both handles and hold the pot level at least 80 mm above the table.',
    carry_pot: 'Lift the pot 80 mm by both handles, carry it over the white circle and set it down. Open both grippers.',
    swap_blocks: 'Exchange the two blocks so each matches its colored outline. Release both.',
    stack_blocks_two: 'Place the red block inside the marked area, stack the green block on top and open both grippers.',
  };
  const number = (x) => Math.round(x * 1e6) / 1e6 || 0;
  const deg = 180 / Math.PI;
  const quat = (q) => new T.Quaternion().fromArray(q);
  function feedback(side, reading) {
    const { joints, width, left, right } = reading,
      base = bases[side];
    const m = K.fk(joints, width / 1000);
    // A real pair of coupled fingers may deflect by different amounts.
    if (Math.abs(left - right) > 1e-8) {
      m.left = K.fk(joints, 2 * left).left;
      m.right = K.fk(joints, 2 * right).right;
    }
    const rotation = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), base.yaw);
    const p = new T.Vector3(...m.tcp.p).applyQuaternion(rotation).add(new T.Vector3(...base.pos));
    const q = rotation.multiply(quat(m.tcp.q));
    const sensed = {
      jointsDeg: joints.map((v) => number(v * deg)),
      gripperMm: number(width),
      tcp: {
        positionMm: p.toArray().map((v) => number(v * 1000)),
        quaternion: q.toArray().map(number),
      },
    };
    return { model: m, sensed };
  }

  function validateObject(obj, allowed) {
    if (
      !obj ||
      typeof obj !== 'object' ||
      Array.isArray(obj) ||
      !Object.keys(obj).length ||
      Object.keys(obj).some((k) => !allowed.includes(k))
    )
      throw new TypeError('Invalid dual-arm command.');
  }
  function plan(side, input, measured) {
    validateObject(input, ['frame', 'ee', 'gripper']);
    const { ee = [0, 0, 0, 0, 0, 0], frame = 'world', gripper = 0 } = input;
    if (!Object.hasOwn(input, 'ee') && !Object.hasOwn(input, 'gripper'))
      throw new TypeError('Specify an end effector or gripper increment.');
    if (!['tool', 'world'].includes(frame)) throw new TypeError('Frame must be "world" or "tool".');
    if (
      !Array.isArray(ee) ||
      ee.length !== 6 ||
      !Array.from(ee).every(Number.isFinite) ||
      !Number.isFinite(gripper)
    )
      throw new TypeError('Use six finite numbers for the end effector and one for the gripper.');
    if (Math.hypot(...ee.slice(0, 3)) > 300 || Math.hypot(...ee.slice(3)) > 90)
      throw new RangeError('Each step can move up to 300 mm and rotate up to 90°.');
    const target = {};
    if (gripper !== 0) {
      const width = number(measured.width) + gripper;
      if (width < -1e-6 || width > 80.000001) throw new RangeError('Gripper opening must be between 0 and 80 mm.');
      target.gap = Math.min(80, Math.max(0, width));
    }
    if (ee.some(Boolean)) {
      const local = ee.slice();
      if (frame === 'world') {
        // Transform both the translation and the rotation vector by R_base^-1.
        const a = bases[side].yaw,
          c = Math.cos(a),
          s = Math.sin(a);
        for (const i of [0, 3]) {
          local[i] = c * ee[i] + s * ee[i + 1];
          local[i + 1] = -s * ee[i] + c * ee[i + 1];
        }
      }
      target.q = K.solveIncrement(measured.joints, local, frame);
    }
    return target;
  }

  // Recording is optional. A failed recording must never block the robot.
  function notifyRecorder(notify) {
    try {
      const recorder = root.SkydiveRecorder;
      if (recorder && recorder.active !== false) notify(recorder);
    } catch (error) {
      console.error(error);
    }
  }

  root.createDualSimulation = function (mj, onState, onError, onOutcome) {
    const view = root.createDualView({ bases, table });
    let physics,
      props,
      task, seed,
      last,
      lag = 0,
      serial = 0,
      previous,
      disposed = false;
    const getState = () => {
      const result = { revision: serial, sceneId: task, instruction: tasks[task] };
      for (const side of sides) result[side] = feedback(side, physics.read(side)).sensed;
      return result;
    };
    let score = null, attempted = false, recorded = false;
    function sync(force = false, elapsed = 0) {
      const readings = sides.map((side) => physics.read(side));
      const observed = readings.flatMap((s) => [...s.joints, s.left, s.right]);
      const propMoved = physics.paint();
      if (recorded && !root.SkydiveRecorder?.active) score = null;
      if (score) {
        const result = score(elapsed);
        if (result) {
          score = null;
          onOutcome(result);
        }
      }
      if (!force && previous && observed.every((v, i) => Math.abs(v - previous[i]) < 1e-6)) {
        if (propMoved) view.invalidate();
        return;
      }
      previous = observed;
      const models = {},
        state = { revision: serial, sceneId: task, instruction: tasks[task] };
      sides.forEach((side, i) => {
        const { model, sensed } = feedback(side, readings[i]);
        models[side] = model;
        state[side] = sensed;
      });
      view.update(models);
      onState(state);
      notifyRecorder((recorder) => recorder.state(state));
    }
    function commit(home = false) {
      // Count accepted actions and scene changes, never object motion or repaints.
      serial++;
      if (home) view.home();
      sync(true);
      last = performance.now();
      lag = 0;
      return getState();
    }
    function selectScene(name, layout = 0) {
      if (!Object.hasOwn(tasks, name)) throw new RangeError('Unknown dual-arm task.');
      if (physics) notifyRecorder((recorder) => recorder.interrupt('scene-change'));
      const next = root.DualTasks.create(view.scene, name, layout);
      let nextPhysics;
      try {
        nextPhysics = root.buildDualPhysics(mj, { bases, table, props: next.props });
      } catch (e) {
        next.dispose();
        throw e;
      }
      physics?.dispose();
      props?.dispose();
      props = next;
      physics = nextPhysics;
      task = name;
      seed = layout;
      attempted = recorded = false;
      score = null;
      return commit(true);
    }
    const reset = () => {
      notifyRecorder((recorder) => recorder.interrupt('reset'));
      physics.reset();
      attempted = recorded = false;
      score = null;
      return commit(true);
    };
    function step(action) {
      validateObject(action, sides);
      const goals = {};
      // Solve and validate all requested arms before changing either controller.
      for (const side of Object.keys(action)) {
        goals[side] = plan(side, action[side], physics.read(side));
      }
      // One linked gesture yields one event, in the original coordinate frame.
      let started = false;
      notifyRecorder((recorder) => {
        const targets = {};
        for (const [side, { q, gap }] of Object.entries(goals)) {
          const { ee, frame = 'world', gripper } = action[side];
          const target = { delta: {} };
          if (q) target.jointsDeg = Array.from(q, (v) => number(v * deg));
          if (gap !== undefined) target.gripperMm = gap;
          if (ee) {
            target.delta.eeMmDeg = Array.from(ee);
            target.delta.frame = frame;
          }
          if (gripper !== undefined) target.delta.gripperMm = gripper;
          targets[side] = target;
        }
        started = recorder.command(getState, targets) === true;
      });
      if (onOutcome && (!attempted || started)) {
        recorded = started;
        attempted = true;
        score = root.createDualScorer(task, props.props, physics);
      }
      physics.drive(goals);
      return commit();
    }
    function observe() {
      view.draw();
      return {
        state: getState(),
        main: view.capture('main'),
        leftWrist: view.capture('leftWrist'),
        rightWrist: view.capture('rightWrist'),
      };
    }
    function loop(now) {
      if (disposed) return;
      try {
        lag += Math.min(0.08, Math.max(0, (now - last) / 1000));
        last = Math.max(last, now);
        const n = Math.floor(lag / physics.dt);
        if (n) {
          physics.advance(n);
          lag -= n * physics.dt;
          sync(false, n * physics.dt);
        }
        view.draw();
      } catch (e) {
        onError(e);
        return;
      }
      requestAnimationFrame(loop);
    }
    const params = new URLSearchParams(location.search);
    selectScene(Object.hasOwn(tasks, params.get('task')) ? params.get('task') : 'lift_pot');
    view.draw();
    requestAnimationFrame(loop);
    window.addEventListener(
      'pagehide',
      (e) => {
        if (!e.persisted) {
          disposed = true;
          props.dispose();
          physics.dispose();
        }
      },
      { once: true },
    );
    return Object.freeze({
      getState,
      step,
      reset,
      observe,
      capture: view.capture,
      selectScene,
      randomize: () => selectScene(task, crypto.getRandomValues(new Uint32Array(1))[0] || 1),
      listScenes: () => Object.entries(tasks).map(([id, instruction]) => ({ id, instruction })),
      get layout() { return seed; },
      resetView: view.home,
    });
  };
})(window);
