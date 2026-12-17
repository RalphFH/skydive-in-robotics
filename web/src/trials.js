(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const tasks = window.SkydiveTasks;
  const swap = $('#swapPreview');
  let showMap = false;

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
    const mapName = depth === 'height' ? 'Height' : 'Depth';
    const map = prefix + '-' + mapName.toLowerCase() + '.webp';
    const rgb = prefix + '-rgb.webp';
    if (depth === 'off') showMap = false;

    $('#title').textContent = task.title;
    $('#goal').textContent = task.instruction + '.';
    $('#preview').src = showMap ? map : rgb;
    $('#preview').alt = task.title + ', ' + first + ' camera ' + (showMap ? mapName.toLowerCase() + ' map' : 'preview');
    swap.hidden = depth === 'off';
    $('#mapNote').textContent = swap.hidden ? '' : depth === 'height'
      ? 'Both cameras show height above the table, from dark blue at 0 mm to yellow at 250 mm.'
      : 'Yellow is near and dark blue is far. Each camera has its own depth scale.';
    if (!swap.hidden) {
      $('#inset').src = showMap ? rgb : map;
      swap.querySelector('span').textContent = showMap ? 'RGB' : mapName;
      swap.title = showMap ? 'Enlarge RGB preview' : 'Enlarge ' + mapName.toLowerCase() + ' map';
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
    showMap = !showMap;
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
