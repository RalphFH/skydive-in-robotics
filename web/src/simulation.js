// Geometry and spawn coordinates belong to the simulator, never the IK.
(function () {
  'use strict';
  const K = PandaKinematics,
    T = THREE,
    rad = Math.PI / 180;
  const quat = (q) => new T.Quaternion().fromArray(q);
  const tasks = [
    {
      id: 'spatial03',
      start: [0.448, 0, 0],
      goal: [0.526, 0.205, 0.006],
    },
    {
      id: 'spatial06',
      start: [0.398, -0.095, 0.041],
      goal: [0.55, 0.16, 0.006],
    },
    {
      id: 'block',
      start: [0.42, -0.085, 0],
      goal: [0.55, 0.15, 0.004],
    },
    {
      id: 'can',
      start: [0.46, 0.055, 0],
      goal: [0.395, -0.205, 0.009],
    },
    {
      id: 'ring',
      start: [0.405, 0.09, 0],
      goal: [0.56, -0.115, 0.012],
    },
    {
      id: 'push_t',
      start: [.410, -.065, .0002],
      goal: [.55, .115, 0],
      yaw: 40 * rad,
    },
    {
      id: 'drawer',
      start: [.52, -.195, .0002],
      goal: [.43, .16, 0],
    },
  ].map(scene => ({ ...window.SkydiveTasks.find(task => task.id === scene.id), ...scene }));
  const vector = (a, n) => {
    if (
      !(Array.isArray(a) || ArrayBuffer.isView(a)) ||
      a.length !== n ||
      !Array.from(a).every(Number.isFinite)
    )
      throw new TypeError('Expected ' + n + ' finite numbers.');
    return Array.from(a);
  };
  const rounded = (x) => Math.round(x * 1e6) / 1e6 || 0;
  const mm = (p) => p.map((x) => rounded(x * 1000));
  const rpy = (q) => {
    const r = new T.Euler().setFromQuaternion(quat(q), 'ZYX');
    return [r.x, r.y, r.z].map((x) =>
      Math.abs(x) < 1e-9 ? 0 : Math.abs(Math.abs(x) - Math.PI) < 1e-8 ? 180 : rounded(x / rad),
    );
  };
  // Minimum height of the actual visual vertices in the world frame. Tests
  // the table plane only, not self-collisions or contacts with scenery.
  function penetrates(pose, body) {
    const [x, y, z, w] = pose.q,
      h = pose.p[2] + 0.00005;
    const a = 2 * (x * z - y * w),
      b = 2 * (y * z + x * w),
      c = 1 - 2 * (x * x + y * y);
    for (const part of PandaAssets[body]) {
      const v = part.positions;
      for (let i = 0; i < v.length; i += 3)
        if (v[i] * a + v[i + 1] * b + v[i + 2] * c + h < 0) return true;
    }
    return false;
  }
  function checkPlane(m) {
    if (
      penetrates(m.left, 'finger') ||
      penetrates(m.right, 'finger') ||
      penetrates(m.hand, 'hand') ||
      m.links.some((pose, i) => i > 1 && penetrates(pose, 'link' + i))
    )
      throw new RangeError('This motion would cross the tabletop.');
  }

  // Recording is optional. A failed recording must never block the robot.
  function notifyRecorder(notify) {
    try {
      const recorder = window.SkydiveRecorder;
      if (recorder && recorder.active !== false) notify(recorder);
    } catch (error) {
      console.error(error);
    }
  }

  window.createSimulation = function (mj, onState, onInterrupt = () => {}, onOutcome) {
    let config = tasks[0],
      controls = { joint: false, ee: true };
    const view = SkyViewport(config);
    let physics = buildPhysics(mj, view.objects());
    let score = null, attempted = false, grasp = null;
    const listeners = new Set();
    let serial = 0,
      reported = null,
      lag = 0,
      last = performance.now();

    function feedback() {
      const { joints, width, left, right } = physics.read();
      const model = K.fk(joints, width / 1000);
      // A real contact can make the finger slide coordinates slightly unequal.
      if (Math.abs(left - right) > 1e-7) {
        model.left = K.fk(joints, left * 2).left;
        model.right = K.fk(joints, right * 2).right;
      }
      return { joints, width, model };
    }
    // Allowlist robot feedback only. Images contain the visible consequences
    // of physics. Free body poses, contacts and object IDs stay private.
    function getState() {
      const { model, joints, width } = feedback(),
        tcp = model.tcp;
      return {
        revision: serial,
        jointsDeg: joints.map((x) => rounded(x / rad)),
        tcp: {
          positionMm: mm(tcp.p),
          rpyDeg: rpy(tcp.q),
          quaternion: tcp.q.map((x) => Math.round(x * 1e9) / 1e9 || 0),
        },
        gripperMm: Math.round(width * 100) / 100,
        sceneId: config.id,
        sceneTitle: config.title,
        instruction: config.instruction,
        controls: { ...controls },
      };
    }
    function refresh(command = false, elapsed = 0) {
      const changed = physics.paint();
      const { model, joints, width } = feedback();
      const moved =
        !reported ||
        Math.abs(reported.width - width) > 0.004 ||
        joints.some((q, i) => Math.abs(q - reported.joints[i]) > 1e-6);
      if (changed || moved || command) view.update(model);
      // A stationary arm can still be waiting for the object to settle.
      // Keep scoring private and independent of the feedback change filter.
      if (score) {
        try {
          const reason = score(model.tcp.p, elapsed);
          if (reason) {
            score = null;
            onOutcome(reason);
          }
        } catch (error) {
          score = null;
          console.error('Automatic scoring unavailable', error);
        }
      }
      if (!moved && !command) return;
      reported = { joints, width };
      serial++;
      const state = getState();
      onState(state);
      notifyRecorder((recorder) => recorder.state(state));
      for (const f of listeners) {
        try {
          f(state);
        } catch (e) {
          console.error(e);
        }
      }
      return state;
    }
    function checkJoints(deg) {
      return vector(deg, 7).map((x, i) => {
        const [lo, hi] = K.limits[i];
        if (x * rad < lo - 1e-8 || x * rad > hi + 1e-8)
          throw new RangeError('J' + (i + 1) + ' exceeds its joint limits.');
        return Math.max(lo, Math.min(hi, x * rad));
      });
    }
    function validateGap(gap) {
      if (!Number.isFinite(gap) || gap < 0 || gap > 80)
        throw new RangeError('Gripper width must be between 0 and 80 mm.');
      return gap;
    }
    function recordCommand(q, gap, input) {
      let recordingStarted = false;
      notifyRecorder((recorder) => {
        const target = {};
        if (q) target.jointsDeg = Array.from(q, (v) => rounded(v / rad));
        if (gap !== undefined) target.gripperMm = gap;
        if (input) {
          const delta = {};
          if (input.joints) delta.jointsDeg = Array.from(input.joints);
          if (input.ee) {
            delta.eeMmDeg = Array.from(input.ee);
            delta.frame = input.frame ?? 'world';
          }
          if (input.gripper !== undefined) delta.gripperMm = input.gripper;
          target.delta = delta;
        }
        recordingStarted = recorder.command(getState, target) === true;
      });
      // Never carry a lift from a previous attempt into a new recording.
      if (onOutcome && (!attempted || recordingStarted)) {
        attempted = true;
        score = window.createTaskScorer(config, view.objects(), physics);
        grasp = score?.grasp;
      }
      if (gap !== undefined && score?.grip) {
        const { model, width } = feedback();
        score.grip(model.tcp.p, width, gap);
      }
    }
    function execute(q, gap, input) {
      if (q) checkPlane(K.fk(q, physics.read().width / 1000));
      if (gap !== undefined) validateGap(gap);
      recordCommand(q, gap, input);
      physics.drive(q, gap);
      last = performance.now();
      lag = 0;
      return refresh(true);
    }
    function setJoints(deg) {
      return execute(checkJoints(deg));
    }
    function jogJoint(i, deg) {
      if (!Number.isInteger(i) || i < 1 || i > 7 || !Number.isFinite(deg))
        throw new RangeError('Use joint numbers 1–7 and a step in degrees.');
      const joints = Array(7).fill(0);
      joints[i - 1] = deg;
      return step({ joints });
    }
    function moveEE(delta, frame = 'world') {
      return execute(K.solveIncrement(physics.read().joints, delta, frame), undefined, {
        ee: delta,
        frame,
      });
    }
    function step(action) {
      if (
        !action ||
        typeof action !== 'object' ||
        Array.isArray(action) ||
        !['joints', 'ee', 'gripper'].some((k) => Object.hasOwn(action, k)) ||
        Object.keys(action).some((k) => !['joints', 'ee', 'frame', 'gripper'].includes(k))
      )
        throw new TypeError('Use joints, ee or gripper in a step command.');
      if ('frame' in action && !['world', 'tool'].includes(action.frame))
        throw new TypeError('Use world or tool for the reference frame.');
      const { joints } = physics.read();
      let q = null,
        gap;
      if ('joints' in action)
        q = checkJoints(vector(action.joints, 7).map((v, i) => v + joints[i] / rad));
      if ('ee' in action) q = K.solveIncrement(q || joints, action.ee, action.frame);
      if ('gripper' in action) {
        if (!Number.isFinite(action.gripper)) throw new TypeError('The gripper step must be a finite number.');
        gap = getState().gripperMm + action.gripper;
      }
      return execute(q, gap, action);
    }
    // Pointer drags and the gripper run in real time, accumulating short IK
    // references while the physical joints are still following the last one.
    const manual = {
      moveEE(delta, frame) {
        const q = K.solveIncrement(physics.seed(), delta, frame);
        checkPlane(K.fk(q, physics.read().width / 1000));
        recordCommand(q, undefined, { ee: delta, frame });
        physics.track(q);
      },
      setGripper(gap) {
        validateGap(gap);
        recordCommand(null, gap);
        physics.jaw(gap);
      },
      stop() {
        physics.stop();
      },
    };
    function restart() {
      attempted = false;
      score = null;
      grasp = null;
      view.resetView();
      lag = 0;
      last = performance.now();
      return refresh(true);
    }
    function reset() {
      notifyRecorder((recorder) => recorder.interrupt('reset'));
      onInterrupt();
      physics.reset();
      return restart();
    }
    function listScenes() {
      return tasks.map(({ id, title, instruction, ref }) => ({ id, title, instruction, ref }));
    }
    function selectScene(id) {
      const next = tasks.find((task) => task.id === id);
      if (!next) throw new RangeError('Unknown scene.');
      if (next === config) return reset();
      notifyRecorder((recorder) => recorder.interrupt('scene-change'));
      onInterrupt();
      view.changeScene(next);
      let fresh;
      try {
        fresh = buildPhysics(mj, view.objects());
      } catch (err) {
        view.changeScene(config);
        throw err;
      }
      physics.dispose();
      physics = fresh;
      config = next;
      return restart();
    }
    function setControls(flags) {
      if (
        !flags ||
        typeof flags !== 'object' ||
        !Object.keys(flags).length ||
        Object.entries(flags).some(
          ([k, v]) => !['joint', 'ee'].includes(k) || typeof v !== 'boolean',
        )
      )
        throw new TypeError('Set joint or ee to true or false to show or hide its controls.');
      onInterrupt();
      physics.stop();
      controls = { ...controls, ...flags };
      return refresh(true);
    }
    const api = Object.freeze({
      listScenes,
      selectScene,
      setControls,
      step,
      getState,
      setJoints,
      jogJoint,
      moveEE,
      setGripper: (mm) => execute(null, validateGap(mm)),
      reset,
      capture: (camera) => view.capture(camera),
      observe: () => ({ state: getState(), ...view.observe() }),
      observeRGBD: () => ({ state: getState(), ...view.observe(true) }),
      subscribe(fn) {
        if (typeof fn !== 'function') throw new TypeError('Pass a callback function.');
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    });
    function loop(now) {
      lag += Math.max(0, Math.min((now - last) * 0.001, 0.1));
      last = Math.max(last, now);
      const n = Math.floor(lag / physics.dt);
      if (n) {
        physics.live(n);
        lag -= n * physics.dt;
        refresh(false, n * physics.dt);
      }
      view.draw();
      requestAnimationFrame(loop);
    }
    restart();
    requestAnimationFrame(loop);
    // The recorder can end the attempt on its own clock while the object
    // is still settling. Do not announce a second result after the deadline.
    return {
      view, api, manual, endAttempt() { score = null; },
      freshStart: () => !attempted,
      readGrasp: () => grasp && { ...grasp },
    };
  };
})();
