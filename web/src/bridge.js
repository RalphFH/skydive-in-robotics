// Python bridge. Opening index.html directly leaves the simulation fully offline.
(() => {
  if (
    location.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(location.hostname) ||
    !['/', '/index.html'].includes(location.pathname)
  )
    return;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const methods = new Set([
    'getState',
    'setJoints',
    'jogJoint',
    'moveEE',
    'setGripper',
    'listScenes',
    'selectScene',
    'setControls',
    'step',
    'reset',
    'capture',
    'observe',
    'observeRGBD',
  ]);
  let session;
  function post(name, data, keepalive = false) {
    return fetch('/bridge/' + name, {
      method: 'POST',
      mode: 'same-origin',
      cache: 'no-store',
      keepalive,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    });
  }

  async function connect() {
    if (session) return;
    try {
      const response = await fetch('/health', { mode: 'same-origin', cache: 'no-store' });
      if (!response.ok || (await response.json()).service !== 'skydive') return;
    } catch {
      return;
    }

    if (session) return;
    const tab = (session = crypto.randomUUID());
    let retry = 500;
    while (session === tab) {
      if (!window.skydive) {
        await sleep(250);
        continue;
      }
      try {
        const cmd = await post('poll', { tab });
        if (session !== tab) break;
        retry = 500;
        if (cmd.busy) {
          await sleep(1800);
          continue;
        }
        if (!cmd.id) continue;
        let reply;
        try {
          if (!methods.has(cmd.method) || !Array.isArray(cmd.args)) throw new Error('Invalid command.');
          const result = await window.skydive[cmd.method](...cmd.args);
          reply = { tab, id: cmd.id, ok: true, result };
        } catch (error) {
          reply = { tab, id: cmd.id, ok: false, error: error?.message || String(error) };
        }
        await post('result', reply);
      } catch {
        await sleep(retry);
        retry = Math.min(5000, retry * 2);
      }
    }
  }

  window.addEventListener('pagehide', () => {
    if (session) post('leave', { tab: session }, true).catch(() => {});
    session = null;
  });
  window.addEventListener('pageshow', connect);
  if (document.readyState === 'complete') connect();
})();
