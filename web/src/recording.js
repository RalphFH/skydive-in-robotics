// A recording is always opt-in, local and silent. No queries to the desktop app.
(() => {
  'use strict';
  let current, button, getState, settings, captureToken, onAutoStop, onModeChange, readGrasp;
  const limitMs = 4 * 60 * 1000;
  const outcomes = new Set(['success', 'item-fell', 'target-fell', 'tile-lifted']);
  const elapsed = run => Math.round(performance.now() - run.armed);
  function shortTime(ms) {
    if (ms === null) return 'Not detected';
    return (Math.abs(ms) / 1000).toFixed(3) + (ms < 0 ? ' s before start' : ' s');
  }
  const release = stream => stream?.getTracks().forEach(track => track.stop());
  const live = () => current && !current.report;
  const leave = e => { e.preventDefault(); e.returnValue = true; };

  function label(text, title, mode = 'idle') {
    const changed = button.dataset.mode !== mode;
    button.dataset.mode = mode;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.querySelector('span').textContent = text;
    button.disabled = mode === 'busy';
    if (changed) onModeChange?.(mode);
  }
  function ready() {
    label('Record', 'Record this simulator tab without audio');
  }
  function tick(run) {
    if (run !== current || run.report) return;
    const ms = elapsed(run);
    if (ms >= run.deadline) return finish(run, 'timeout');
    const duration = ms - run.startMs;
    const n = Math.floor(duration / 1000);
    const two = v => String(v).padStart(2, '0');
    const time = two(Math.floor(n / 60)) + ':' + two(n % 60);
    label('Stop ' + time, 'Stop recording and save · ' + time, 'live');
    // Schedule against the original clock, even if a physics step delayed a tick.
    run.timer = setTimeout(() => tick(run), 1000 - duration % 1000);
  }

  function dialog(title, message) {
    const box = document.createElement('dialog');
    box.className = 'trial-result';
    box.setAttribute('aria-label', title);
    box.innerHTML = '<h2></h2><p></p><div class="trial-files"></div><button type="button">Close</button>';
    box.querySelector('h2').textContent = title;
    box.querySelector('p').textContent = message;
    box.querySelector('button').onclick = () => box.close();
    box.onkeydown = e => e.stopPropagation();
    box.onclose = () => box.remove();
    document.body.append(box);
    box.showModal();
    return box;
  }

  function results(run) {
    const { report, chunks } = run;
    const mime = run.recorder.mimeType || chunks[0]?.type;
    const video = new Blob(chunks, { type: mime });
    report.video = {
      mimeType: video.size ? video.type : null, bytes: video.size, tabVerified: run.tabVerified, error: run.error || null,
    };
    const idle = report.firstCommandMs === null;
    const condition = report.settings.compare === 'camera'
      ? 'camera_' + report.settings.camera : 'depth_' + report.settings.depth;
    const stem = report.sceneId + '_' + condition + '_' +
      (report.startedAt || report.armedAt).replace(/[-:]/g, '').replace('.', '_');
    const notes = {
      success: 'Recording stopped automatically. ',
      'item-fell': 'The object fell off the table. Recording stopped automatically. ',
      'tile-lifted': 'The T left the table. Recording stopped automatically. ',
      'target-fell': 'The destination fell off the table. Recording stopped automatically. ',
      timeout: 'The four-minute limit was reached. Recording stopped automatically. ',
      'sharing-ended': 'Tab sharing ended. ',
      'scene-change': 'The scene or layout changed. ',
      reset: 'The scene was reset. ',
      error: 'Recording was interrupted. The video may be incomplete. ',
    };
    const summary = idle
      ? 'No arm or gripper commands were received. Only the log is available.'
      : report.commandCount + (report.commandCount === 1 ? ' command' : ' commands') +
        ' in ' + (report.durationMs / 1000).toFixed(1) + ' s. ' +
        (video.size ? 'Download the MP4 and JSON log together.' : 'No video data was received. You can still download the log.');
    const title = report.success ? 'Task complete' : report.reason === 'timeout' ? 'Time limit reached' :
      report.success === false ? 'Task failed' : idle ? 'No video recorded' : 'Recording ended';
    const box = dialog(title, (notes[report.reason] || '') + summary);
    const files = box.querySelector('.trial-files');
    const list = document.createElement('dl');
    for (const [name, ms] of [
      ['Time waiting', report.waitMs],
      ...(['z', 'xyz'].includes(report.settings.depth) || report.firstDepthMs !== null
        ? [['First depth sample', report.firstDepthMs]] : []),
      ['First command', report.firstCommandMs],
      ['First motion', report.firstMotionMs],
    ]) {
      const term = document.createElement('dt'), value = document.createElement('dd');
      term.textContent = name;
      value.textContent = shortTime(ms);
      list.append(term, value);
    }
    files.before(list);
    const close = box.querySelector('button');
    const download = document.createElement('button');
    download.type = 'button';
    download.textContent = 'Download';
    files.append(download, close);
    const hint = document.createElement('small');
    hint.setAttribute('role', 'status');
    hint.textContent = RunDownload.hint();
    files.after(hint);
    let saved = false;
    download.onclick = async () => {
      if (download.disabled || saved) return;
      download.disabled = close.disabled = true;
      download.textContent = 'Saving…';
      try {
        hint.textContent = await RunDownload.save(stem, report, video);
        saved = true;
        download.textContent = 'Done';
        download.dataset.saved = 'true';
      } catch (error) {
        hint.textContent = error.name === 'AbortError' ? 'Save canceled. Your run is still here.' :
          'Could not save this run. Check the folder or restart the local server and try again before closing.';
        download.disabled = false;
        download.textContent = 'Download';
      } finally {
        close.disabled = false;
      }
    };
    box.oncancel = e => {
      if (saved) return;
      e.preventDefault();
      if (!close.disabled) hint.textContent = 'This run is unsaved. Select Close to discard it.';
    };
    download.focus();
    box.addEventListener('close', () => {
      window.removeEventListener('beforeunload', leave);
    });
  }

  // An optional capture handle distinguishes this simulation from another
  // tab of the same origin. Only a fresh random value is exposed.
  function identifyTab() {
    const devices = navigator.mediaDevices;
    if (!devices.setCaptureHandleConfig || !crypto.randomUUID) return;
    try {
      const token = crypto.randomUUID();
      devices.setCaptureHandleConfig({
        handle: token,
        permittedOrigins: location.protocol === 'file:' ? ['*'] : [location.origin],
      });
      captureToken = token;
    } catch { /* No capture handles in this context. */ }
  }
  function clearHandle() {
    if (!captureToken) return;
    captureToken = null;
    try { navigator.mediaDevices.setCaptureHandleConfig({}); } catch {}
  }

  function complete(run) {
    if (current !== run) return;
    current = null;
    ready();
    results(run);
  }

  function finish(run, reason) {
    if (!run || run !== current || run.report) return false;
    const ms = elapsed(run);
    // A late timer must not let an over-limit placement win the race.
    if (ms >= run.deadline && (outcomes.has(reason) || reason === 'manual')) reason = 'timeout';
    const scored = outcomes.has(reason) || reason === 'timeout';
    if (scored && (!run.started || run.recorder.state !== 'recording' ||
        run.track.readyState !== 'live')) return false;
    run.report = run.log.finish(ms, reason, getState());
    if (run.started && readGrasp) run.report.grasp = readGrasp();
    if (scored) {
      run.report.success = reason === 'success';
      if (run.report.success) run.report.successMs = run.report.durationMs;
    }
    clearTimeout(run.timer);
    label('Saving…', 'Preparing downloads', 'busy');
    if (run.recorder.state !== 'inactive') run.recorder.stop();
    release(run.stream);
    clearHandle();
    if (scored) onAutoStop?.();
    // An armed recorder never emits a stop event if start() was not called.
    if (!run.started) complete(run);
    return true;
  }

  // A command or feedback frame may arrive before the scheduled clock tick.
  function logTime(run) {
    const ms = elapsed(run);
    if (ms < run.deadline) return ms;
    finish(run, 'timeout');
    return null;
  }

  // The simulator calls this after validating the action and before applying
  // it. Never wait for permission or another animation frame on this path.
  function command(read, action) {
    if (!live()) return;
    const run = current;
    const ms = logTime(run);
    if (ms === null) return;
    if (run.started) {
      run.log.command(ms, read, action);
      return;
    }
    if (run.track.readyState === 'ended') {
      finish(run, 'sharing-ended');
      return;
    }
    const controlSettings = settings();
    run.log.command(ms, read, action, controlSettings);
    run.startMs = ms;
    try {
      run.recorder.start(1000);
      run.started = true;
    } catch (e) {
      run.error = e.name || 'MediaRecorderError';
      finish(run, 'error');
      return;
    }
    run.deadline = ms + limitMs;
    tick(run);
    return true; // Only the command that started the recording resets the task checker.
  }

  async function arm() {
    if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
      dialog('Recording unavailable', 'Open the simulator on localhost, 127.0.0.1, or HTTPS in a desktop browser that supports tab sharing.');
      return;
    }
    const formats = ['video/mp4;codecs=avc1', 'video/mp4'];
    // Only the dedicated local server can convert a WebM capture to MP4.
    if (RunDownload.canConvert) formats.push('video/webm;codecs=vp8', 'video/webm');
    const mimeType = formats.find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      dialog('MP4 unavailable', 'Open the local run server or use a browser with MP4 recording support.');
      return;
    }
    label('Select tab', 'Choose the current simulator tab', 'busy');
    let stream;
    try {
      identifyTab();
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser', frameRate: { ideal: 30, max: 30 } },
        audio: false, preferCurrentTab: true, selfBrowserSurface: 'include',
        monitorTypeSurfaces: 'exclude', surfaceSwitching: 'exclude',
      });
      const track = stream.getVideoTracks()[0];
      const sameTab = () => track.getCaptureHandle()?.handle === captureToken;
      const verify = captureToken && typeof track?.getCaptureHandle === 'function';
      const surface = track?.getSettings().displaySurface;
      if (!track || track.readyState === 'ended' || (surface && surface !== 'browser') ||
          (verify ? !sameTab() : surface !== 'browser')) {
        throw new Error('Share only the current simulator tab. This trial requires a browser that supports tab sharing.');
      }
      if (!verify && !window.confirm('The browser cannot verify the shared tab. Did you select this simulator tab? Recording will start with the first command.')) {
        release(stream);
        clearHandle();
        ready();
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType });
      const run = {
        recorder, stream, track, chunks: [], tabVerified: !!verify, started: false,
        armed: performance.now(), deadline: Infinity, log: createTrialLog(getState(), settings()),
      };
      track.onended = () => finish(run, 'sharing-ended');
      if (verify) track.addEventListener('capturehandlechange', () => {
        if (current === run && !run.report && !sameTab()) finish(run, 'sharing-ended');
      });
      recorder.ondataavailable = e => { if (e.data.size) run.chunks.push(e.data); };
      recorder.onerror = e => {
        run.error = e.error?.name || 'MediaRecorderError';
        finish(run, 'error');
      };
      recorder.onstop = () => {
        if (current !== run) return;
        finish(run, 'sharing-ended');
        complete(run);
      };
      current = run;
      window.addEventListener('beforeunload', leave);
      label('Waiting', 'Waiting for the first arm or gripper command. Click to stop waiting and save the log.', 'armed');
    } catch (e) {
      release(stream);
      clearHandle();
      ready();
      const denied = e.name === 'NotAllowedError' || e.name === 'AbortError';
      dialog('Recording did not start', denied ? 'Sharing was canceled or denied. Select Record and choose this simulator tab to try again.' : e.message);
    }
  }

  function bind(anchor, readState, readSettings, stopControls, modeChanged, graspSummary) {
    getState = readState;
    settings = readSettings;
    onAutoStop = stopControls;
    onModeChange = modeChanged;
    readGrasp = graspSummary;
    button = document.createElement('button');
    button.type = 'button';
    button.id = 'recordTrial';
    button.innerHTML = '<i aria-hidden="true"></i><span></span>';
    anchor.after(button);
    ready();
    button.onclick = () => {
      button.blur();
      if (live()) finish(current, 'manual');
      else if (!current) arm();
    };
    return button;
  }

  window.SkydiveRecorder = {
    bind,
    get active() { return !!live(); },
    command,
    outcome(reason) { return outcomes.has(reason) && finish(current, reason); },
    state(value) {
      const ms = live() ? logTime(current) : null;
      if (ms !== null) current.log.state(ms, value);
    },
    event(type, data) {
      const ms = live() ? logTime(current) : null;
      if (ms !== null) current.log.event(ms, type, data);
    },
    interrupt(reason) { if (live()) finish(current, reason); },
  };
})();
