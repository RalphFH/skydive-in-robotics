// Keep the start page independent of WebGL initialization. A direct #sim
// bookmark works for repeat visits, screen-only trials and the local bridge.
(() => {
  const welcome = document.getElementById('welcome');

  const simulator = document.getElementById('simulator');
  // Choose once on entry. Rotating a phone or resizing a desktop window must
  // never start a new simulation or interrupt an existing one.
  const phone =
    /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 560);

  // Keep the model and MuJoCo downloads behind the selected entry point.
  // Install the template once, even when switching between #sim and #focus.
  function start() {
    if (!simulator.isConnected) return;
    const content = document.importNode(simulator.content, true);
    for (const script of content.querySelectorAll('script')) script.async = false;
    simulator.replaceWith(content);
  }

  if (simulator.dataset.mode === 'dual') {
    if (phone) location.replace('../index.html');
    else start();
    return;
  }

  if (phone) {
    simulator.remove();
    welcome.classList.add('phone');
    welcome
      .querySelectorAll(
        '.welcome-header, .welcome-footer, .welcome-eyebrow, .welcome-question, .launch, .welcome-thanks',
      )
      .forEach((element) => element.remove());
    welcome.querySelector('.phone-note').hidden = false;
    welcome.show();
    return;
  }

  function showRoute() {
    // The start screen can be used before the physics engine finishes loading.
    document.body.classList.toggle('focus-mode', location.hash === '#focus');
    if (location.hash === '#sim' || location.hash === '#focus') {
      if (welcome.open) welcome.close();
      start();
    } else if (!welcome.open) {
      welcome.showModal();
      document.getElementById('welcomeTitle').focus({ preventScroll: true });
      welcome.scrollTop = 0;
    }
  }

  welcome.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.target.closest('a, button')) {
      event.preventDefault();
      document.getElementById('enterSim').click();
    }
  });
  welcome.addEventListener('cancel', (event) => {
    event.preventDefault();
    document.getElementById('enterSim').click();
  });
  window.addEventListener('hashchange', showRoute);
  showRoute();

  // Preserve automatic single-arm connection for the local Python bridge.
  if (location.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(location.hostname)) {
    start();
  }
})();
