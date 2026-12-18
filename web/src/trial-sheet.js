(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const picker = byId('task');
  const tbody = byId('rows');
  const headings = [...document.querySelectorAll('th')].map(th => th.textContent);
  const labels = { rgb: 'RGB', rgbd: 'RGB + Depth' };
  const observations = Object.values(labels);
  // Reverse the order in alternating pairs.
  const order = [labels.rgb, labels.rgbd, labels.rgbd, labels.rgb];
  const yesNo = ['—', 'Yes', 'No', 'Unsure'];
  const incomplete = ['Not placed', 'Fell off table', 'Timed out'];
  const fields = [
    observations, yesNo, yesNo, 'number',
    ['—', 'Placed', ...incomplete, 'No action', 'Invalid start', 'Unsure'],
    'number', 'text',
  ];
  const placement = {
    push_t: 'The blue T must match the outline and angle without lifting. Leave lift fields blank.',
    drawer: 'The cube must stay inside the shut drawer after the gripper moves clear.',
    block: 'The entire base of the red block must fit on the A pad.',
    ring: 'After release, the blue ring must stay around the orange peg.',
    can: 'After release, the yellow can must rest inside the teal basket.',
    spatial03: 'After release, the black bowl from the center of the table must rest on the white plate.',
    spatial06: 'The gripper must lift the black bowl out of the white ramekin and leave the bowl resting on the white plate.',
  };

  function addRow() {
    const observation = order[tbody.rows.length % order.length];
    const tr = tbody.insertRow();
    fields.forEach((field, i) => {
      const el = document.createElement(Array.isArray(field) ? 'select' : 'input');
      if (Array.isArray(field)) field.forEach(text => el.add(new Option(text, text)));
      else {
        el.type = field;
        if (field === 'number') el.min = '0';
        if (i === 5) el.step = 'any';
      }
      if (current.id === 'push_t') {
        if (i === 1 || i === 2) el.disabled = true;
        if (i === 4) el.add(new Option('Lifted T', 'Lifted T'));
      }
      el.setAttribute('aria-label', headings[i]);
      tr.insertCell().append(el);
    });
    tr.cells[0].firstChild.value = observation;
  }

  function readRows() {
    return [...tbody.rows].map(row => [...row.cells].map(cell => cell.firstChild.value))
      .filter(row => row.slice(1).some(value => value !== '—' && value.trim()));
  }

  function updateSummary() {
    const entries = readRows();
    const ratio = scores => scores.length ? scores.filter(Boolean).length + ' / ' + scores.length : '—';
    for (const [id, observation] of Object.entries(labels)) {
      const first = [], complete = [];
      let valid = 0;
      for (const [condition, liftedFirst, liftedEver, , result] of entries) {
        if (condition !== observation || result === '—' || result === 'Invalid start') continue;
        valid++;
        if (current.id === 'push_t') {
          if (result !== 'Unsure') complete.push(result === 'Placed');
          continue;
        }
        if (result === 'No action') {
          first.push(false);
          complete.push(false);
          continue;
        }
        if (liftedFirst === 'Yes' || liftedFirst === 'No') first.push(liftedFirst === 'Yes');
        if (incomplete.includes(result) || liftedEver === 'No') complete.push(false);
        else if (result === 'Placed' && liftedEver === 'Yes') complete.push(true);
      }
      byId('summary-' + id).textContent =
        valid + (valid === 1 ? ' trial' : ' trials') +
        (current.id === 'push_t' ? '' : ' · Lift on first try ' + ratio(first)) +
        ' · Completed ' + ratio(complete);
    }
  }

  // Keep even partially entered rows in this tab. Only the active task is in the table.
  const sheets = new Map();
  let current;
  function selectTask() {
    if (current) sheets.set(current.id, [...tbody.rows]);
    current = window.SkydiveTasks.find(task => task.id === picker.value);
    byId('goal').textContent = current.instruction.replace(/\.$/, '') + '.';
    byId('liftHelp').hidden = current.id === 'push_t';
    byId('placement').textContent = placement[current.id];
    tbody.replaceChildren(...(sheets.get(current.id) || []));
    if (!tbody.rows.length) observations.forEach(addRow);
    updateSummary();
  }
  for (const task of window.SkydiveTasks) picker.add(new Option(task.title, task.id));
  picker.value = new URLSearchParams(location.search).get('task');
  if (!picker.value) picker.value = 'block';
  picker.onchange = selectTask;
  selectTask();
  tbody.onchange = updateSummary;
  byId('add').onclick = addRow;
  byId('save').onclick = () => {
    const entries = readRows().map(row => [current.id, ...row]);
    const quote = s => '"' + (/^\s*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
    const csv = [['Task', ...headings], ...entries].map(r => r.map(quote).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff', csv], {type:'text/csv;charset=utf-8'}));
    a.download = 'skydive-' + current.id + '-trials-' + new Date().toISOString().slice(0,10) + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
})();
