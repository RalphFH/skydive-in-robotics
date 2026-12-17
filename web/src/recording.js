// A recording is always opt-in, local and silent. No queries to the desktop app.
(() => {
  'use strict';
  let current, button, getState, settings, captureToken;
  const elapsed = run => Math.round(performance.now() - run.armed);
  function shortTime(ms) {
    if (ms === null) return '未检测到';
    return (ms < 0 ? '操控前 ' : '') + (Math.abs(ms) / 1000).toFixed(3) + ' 秒';
  }
  const release = stream => stream?.getTracks().forEach(track => track.stop());
  const live = () => current && !current.report;
  const leave = e => { e.preventDefault(); e.returnValue = true; };

  function label(text, title, mode = 'idle') {
    button.dataset.mode = mode;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.querySelector('span').textContent = text;
    button.disabled = mode === 'busy';
  }
  function ready() {
    label('准备录制', '准备录制 · 请选择当前仿真标签页，不录音');
  }
  function tick(run) {
    const n = Math.floor((elapsed(run) - run.startMs) / 1000);
    const two = v => String(v).padStart(2, '0');
    const time = two(Math.floor(n / 60)) + ':' + two(n % 60);
    label('结束 ' + time, '结束并保存 · 已录制 ' + time, 'live');
  }

  function dialog(title, message) {
    const box = document.createElement('dialog');
    box.className = 'trial-result';
    box.setAttribute('aria-label', title);
    box.innerHTML = '<h2></h2><p></p><div class="trial-files"></div><button type="button">关闭</button>';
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
      mimeType: video.type, bytes: video.size, tabVerified: run.tabVerified, error: run.error || null,
    };
    const idle = report.firstCommandMs === null;
    const stem = report.sceneId + '_depth_' + report.settings.depth + '_' +
      (report.startedAt || report.armedAt).replace(/[-:]/g, '').replace('.', '_');
    const notes = {
      'sharing-ended': '浏览器已停止共享。',
      'scene-change': '已切换场景或布局。',
      reset: '场景已重置。',
      error: '录制中断，录像可能不完整。',
    };
    const summary = idle
      ? '未收到机械臂或夹爪指令，未生成录像。可下载等待期间的日志。'
      : '操控 ' + (report.durationMs / 1000).toFixed(1) + ' 秒，收到 ' + report.commandCount +
        ' 条控制指令。' + (video.size ? '请分别下载录像和日志。' : '未收到视频数据，可下载动作日志。');
    const box = dialog(idle ? '已结束等待' : '本轮录制已结束', (notes[report.reason] || '') + summary);
    const files = box.querySelector('.trial-files');
    const list = document.createElement('dl');
    for (const [name, ms] of [
      ['等待操控', report.waitMs],
      ...(['z', 'xyz'].includes(report.settings.depth) || report.firstDepthMs !== null
        ? [['首次深度取样', report.firstDepthMs]] : []),
      ['首条控制指令', report.firstCommandMs],
      ['首次运动反馈', report.firstMotionMs],
    ]) {
      const term = document.createElement('dt'), value = document.createElement('dd');
      term.textContent = name;
      value.textContent = shortTime(ms);
      list.append(term, value);
    }
    files.before(list);
    const urls = [];
    function download(blob, ext, text) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      urls.push(a.href);
      a.download = stem + '.' + ext;
      a.textContent = text;
      a.onclick = () => a.classList.add('requested');
      files.append(a);
    }
    if (video.size) download(video, video.type.includes('mp4') ? 'mp4' : 'webm', '下载录像');
    download(new Blob([JSON.stringify(report)], { type: 'application/json' }), 'json', '下载日志');
    const hint = document.createElement('small');
    hint.textContent = (idle ? '时间从授权算起。' : '操控从首条控制指令算起。') +
      '请先下载，关闭后将清除本轮文件。';
    files.after(hint);
    box.oncancel = e => {
      if (!files.querySelector('a:not(.requested)')) return;
      e.preventDefault();
      hint.textContent = '还有文件未下载。要放弃本轮文件，请点击「关闭」。';
    };
    files.querySelector('a').focus();
    box.addEventListener('close', () => {
      window.removeEventListener('beforeunload', leave);
      setTimeout(() => urls.forEach(url => URL.revokeObjectURL(url)), 30000);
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
    if (run !== current || run.report) return;
    run.report = run.log.finish(elapsed(run), reason, getState());
    clearInterval(run.timer);
    label('保存中', '正在整理录像', 'busy');
    if (run.recorder.state !== 'inactive') run.recorder.stop();
    release(run.stream);
    clearHandle();
    // An armed recorder never emits a stop event if start() was not called.
    if (!run.started) complete(run);
  }

  // The simulator calls this after validating the action and before applying
  // it. Never wait for permission or another animation frame on this path.
  function command(read, action) {
    if (!live()) return;
    const run = current;
    const ms = elapsed(run);
    if (run.started) return run.log.command(ms, read, action);
    if (run.track.readyState === 'ended') return finish(run, 'sharing-ended');
    run.log.command(ms, read, action, settings());
    run.startMs = ms;
    try {
      run.recorder.start(1000);
      run.started = true;
    } catch (e) {
      run.error = e.name || 'MediaRecorderError';
      finish(run, 'error');
      return;
    }
    run.timer = setInterval(() => tick(run), 500);
    tick(run);
  }

  async function arm() {
    if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
      dialog('当前页面无法录制', '请用支持共享标签页的桌面浏览器，在本机 localhost、127.0.0.1 或 HTTPS 打开仿真。');
      return;
    }
    label('选择中', '请选择当前仿真标签页', 'busy');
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
        throw new Error('请选择当前仿真标签页。窗口、整个屏幕或不支持共享标签页的浏览器无法用于本实验。');
      }
      if (!verify && !window.confirm('浏览器无法核对标签页。请确认已选择当前仿真标签页，确认后等待首次操控。')) {
        release(stream);
        clearHandle();
        ready();
        return;
      }
      const mimeType = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4']
        .find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
      const run = {
        recorder, stream, track, chunks: [], tabVerified: !!verify, started: false,
        armed: performance.now(), log: createTrialLog(getState(), settings()),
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
      label('等待操控', '等待操控 · 首条机械臂或夹爪指令开始录像，点击可结束等待并保存日志', 'armed');
    } catch (e) {
      release(stream);
      clearHandle();
      ready();
      const denied = e.name === 'NotAllowedError' || e.name === 'AbortError';
      dialog('未开始录制', denied ? '已取消或未授权共享。可以重新点击「准备录制」选择当前仿真标签页。' : e.message);
    }
  }

  function bind(anchor, readState, readSettings) {
    getState = readState;
    settings = readSettings;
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
    state(value) { if (live()) current.log.state(elapsed(current), value); },
    event(type, data) { if (live()) current.log.event(elapsed(current), type, data); },
    interrupt(reason) { if (live()) finish(current, reason); },
  };
})();
