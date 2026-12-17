// All times are relative to the local recorder, not the external Skydive session.
// Consume only robot feedback that the normal simulator API already exposes.
(() => {
  'use strict';

  const changed = (before, after) =>
    Math.abs(after.gripperMm - before.gripperMm) >= 0.02 ||
    before.jointsDeg.some((v, i) => Math.abs(after.jointsDeg[i] - v) >= 0.005);

  function trial(initial, settings, startedAt = new Date()) {
    const events = [];
    const report = {
      version: 1,
      startedAt: startedAt.toISOString(),
      timeOrigin: 'recording-start',
      sceneId: initial.sceneId,
      settings,
      initial,
      firstDepthMs: null,
      firstCommandMs: null,
      firstMotionMs: null,
      commandCount: 0,
      events,
    };
    let baseline, lastFeedback = -Infinity, pendingCommand = false;
    let hoverStart = -Infinity;
    const commanded = new Map();
    function event(ms, type, data) {
      if (type === 'depth-sample' && data.zMm != null) report.firstDepthMs ??= ms;
      // Keep the first hover and the last one in each short burst. Never
      // coalesce across a pin, camera swap, action or the first valid reading.
      const prev = events.at(-1);
      if (type === 'depth-sample' && data.kind === 'hover') {
        if (prev?.type !== type || prev.data.kind !== 'hover' ||
            prev.data.camera !== data.camera || ms - hoverStart >= 100) {
          hoverStart = ms;
        } else if (prev.ms !== hoverStart && prev.ms !== report.firstDepthMs) {
          prev.ms = ms;
          prev.data = data;
          return;
        }
      } else hoverStart = -Infinity;
      events.push({ ms, type, data });
    }

    function command(ms, getState, action) {
      const first = !baseline;
      if (first) {
        baseline = getState();
        report.firstCommandMs = ms;
        event(ms, 'before-command', baseline);
      }
      if (baseline.left && report.firstMotionMs === null) {
        for (const side of ['left', 'right']) {
          if (action[side] && !commanded.has(side))
            commanded.set(side, (first ? baseline : getState())[side]);
        }
      }
      report.commandCount++;
      pendingCommand = true;
      event(ms, 'command', action);
    }

    function state(ms, feedback) {
      if (!baseline) return;
      if (report.firstMotionMs === null) {
        const moved = baseline.left
          ? [...commanded].some(([side, before]) => changed(before, feedback[side]))
          : changed(baseline, feedback);
        if (moved) {
          report.firstMotionMs = ms;
          event(ms, 'first-motion', feedback);
          lastFeedback = ms;
          pendingCommand = false;
          return;
        }
      }
      if (pendingCommand || ms - lastFeedback >= 100) {
        event(ms, 'feedback', feedback);
        lastFeedback = ms;
        pendingCommand = false;
      }
    }

    function finish(durationMs, reason, final) {
      state(durationMs, final);
      return { ...report, durationMs, reason, final };
    }
    return { event, command, state, finish };
  }
  window.createTrialLog = trial;
})();
