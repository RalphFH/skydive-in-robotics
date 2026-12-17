(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const tasks = window.SkydiveTasks;
  const swap = $('#swapPreview');
  let showDepth = false;

  for (const task of tasks) {
    const row = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'task';
    radio.value = task.id;
    const label = document.createElement('span');
    label.textContent = task.title;
    row.append(radio, label);
    $('#tasks').append(row);
  }

  function render() {
    const id = $('input[name=task]:checked').value;
    const task = tasks.find(t => t.id === id);
    const first = $('input[name=first]:checked').value;
    const depth = $('input[name=depth]:checked').value;
    const setup = { task: task.id, first, depth };
    const prefix = 'assets/previews/' + task.id + '-' + first;
    if (depth !== 'dense') showDepth = false;

    $('#title').textContent = task.title;
    $('#goal').textContent = task.instruction + '.';
    $('#preview').src = prefix + (showDepth ? '-depth.webp' : '-rgb.webp');
    $('#preview').alt = task.title + ', ' + first + ' camera' + (showDepth ? ' depth map' : ' preview');
    swap.hidden = depth !== 'dense';
    if (!swap.hidden) {
      $('#inset').src = prefix + (showDepth ? '-rgb.webp' : '-depth.webp');
      swap.querySelector('span').textContent = showDepth ? 'RGB' : 'Depth';
      swap.title = showDepth ? 'Enlarge RGB preview' : 'Enlarge depth map';
      swap.setAttribute('aria-label', swap.title);
    }

    $('#log').href = 'trial-log.html?task=' + task.id;
    const params = new URLSearchParams({ ...setup, trial: '1', compare: 'depth' });
    $('#enterFocus').href = 'index.html?' + params + '#focus';
    return setup;
  }

  function restore() {
    const params = new URLSearchParams(location.hash.slice(1) || location.search);
    for (const name of ['task', 'first', 'depth']) {
      const choices = [...document.getElementsByName(name)];
      const selected = choices.find(input => input.value === params.get(name));
      (selected || choices[0]).checked = true;
    }
    render();
  }

  swap.onclick = () => {
    showDepth = !showDepth;
    render();
  };
  document.querySelector('main').onchange = () => {
    const setup = render();
    // The fragment also works from the local file and survives browser Back.
    history.replaceState(null, '', '#' + new URLSearchParams(setup));
  };
  window.addEventListener('hashchange', restore);
  restore();
})();
