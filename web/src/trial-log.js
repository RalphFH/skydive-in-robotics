// Inputs use elapsed time since the tab was armed. Rebase once on export so
// starting the first control never has to walk a long list of depth samples.
// Consume only robot feedback that the normal simulator API already exposes.
(() => {
  'use strict';

  const changed = (before, after) =>
    Math.abs(after.gripperMm - before.gripperMm) >= 0.02 ||
    before.jointsDeg.some((v, i) => Math.abs(after.jointsDeg[i] - v) >= 0.005);

  function trial(initial, settings, armedAt = new Date()) {
    const armedMs = armedAt.getTime();
    const events = [];
    const report = {
      version: 2,
      armedAt: armedAt.toISOString(),
      sceneId: initial.sceneId,
      settings,
      initial,
      firstDepthMs: null,
      firstCommandMs: null,
      firstMotionMs: null,
      commandCount: 0,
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

    function command(ms, getState, action, controlSettings) {
      const first = !baseline;
      if (first) {
        baseline = getState();
        report.initial = baseline;
        report.sceneId = baseline.sceneId ?? report.sceneId;
        report.settings = controlSettings ?? report.settings;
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

    function finish(ms, reason, final) {
      state(ms, final);
      const started = report.firstCommandMs !== null;
      const waitMs = report.firstCommandMs ?? ms;
      const offset = report.firstCommandMs ?? 0;
      const relative = value => value === null ? null : value - offset;
      return {
        ...report,
        timeOrigin: started ? 'first-command' : 'armed',
        startedAt: started ? new Date(armedMs + waitMs).toISOString() : null,
        waitMs,
        durationMs: ms - waitMs,
        firstCommandMs: relative(report.firstCommandMs),
        firstDepthMs: relative(report.firstDepthMs),
        firstMotionMs: relative(report.firstMotionMs),
        events: events.map(e => ({ ...e, ms: relative(e.ms) })),
        reason,
        final,
      };
    }
    return { event, command, state, finish };
  }
  window.createTrialLog = trial;
})();
