(() => {
  'use strict';

  if (new URLSearchParams(location.search).get('pane') === '1') return;

  const key = 'sorlo.setup';
  const defaults = { name: '', uses: [], local: false, hosted: false, folder: '' };
  const $ = id => document.getElementById(id);
  const dialog = $('sorlo-setup');
  const panels = [...dialog.querySelectorAll('[data-setup-panel]')];
  const steps = [...dialog.querySelectorAll('[data-setup-step]')];
  const purposes = [...dialog.querySelectorAll('[name="setup-use"]')];
  const workflowIdeas = {
    work: ['Review project downloads', 'Open Downloads and review recent files before deciding which belong in a project folder.'],
    school: ['Review course downloads', 'Review recent downloads and choose which files belong with your course materials.'],
    personal: ['Tidy recent downloads', 'Review large or older downloads and decide what to keep.']
  };
  const displayFields = [
    ['theme-select', 'Theme'], ['font-select', 'Font'], ['font-size-select', 'Text size'],
    ['contrast-select', 'Contrast'], ['background-select', 'Background']
  ].map(([id, label]) => {
    const setting = $(id);
    const field = document.createElement('label');
    field.textContent = label;
    const select = document.createElement('select');
    select.replaceChildren(...[...setting.options].map(option => option.cloneNode(true)));
    select.addEventListener('change', () => {
      setting.value = select.value;
      setting.dispatchEvent(new Event('change'));
    });
    field.append(select);
    $('setup-display-controls').append(field);
    return { setting, select };
  });

  let saved;
  try { saved = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* Setup can run for this session. */ }
  let preferences = { ...defaults, ...saved };
  let appearanceAtOpen;
  let folder = '';
  let current = 0;

  function showStep(index) {
    current = index;
    panels.forEach((panel, position) => { panel.hidden = position !== index; });
    steps.forEach((step, position) => {
      if (position === index) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    });
    $('setup-back').disabled = index === 0;
    $('setup-next').textContent = index === panels.length - 1
      ? (saved ? 'Save setup' : 'Open Sorlo') : 'Continue';
    const heading = panels[index].querySelector('h1');
    dialog.setAttribute('aria-labelledby', heading.id);
    heading.focus();
  }

  function renderWorkflows() {
    const ideas = purposes.filter(input => input.checked).map(input => {
      const [name, description] = workflowIdeas[input.value];
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'Preview workflow · ' + name;
      const text = document.createElement('p');
      text.textContent = description;
      details.append(summary, text);
      return details;
    });
    $('setup-workflow-list').replaceChildren(...ideas);
  }

  function renderPrivacy() {
    const enabled = $('setup-local').checked;
    $('setup-hosted').disabled = !enabled;
    $('setup-choose-folder').disabled = !enabled;
    $('setup-clear-folder').hidden = !folder;
    $('setup-folder-name').textContent = folder || 'No folder selected';
  }

  function open() {
    if (dialog.open) return;
    appearanceAtOpen = displayFields.map(({ setting, select }) => {
      select.value = setting.value;
      return setting.value;
    });
    const welcome = $('setup-title');
    welcome.textContent = preferences.name ? 'Welcome, ' + preferences.name : 'Welcome to Sorlo';
    $('setup-name').value = preferences.name;
    purposes.forEach(input => { input.checked = preferences.uses.includes(input.value); });
    $('setup-local').checked = preferences.local;
    $('setup-hosted').checked = preferences.hosted;
    folder = preferences.folder;
    $('setup-skip').textContent = saved ? 'Cancel' : 'Skip setup';
    renderWorkflows();
    renderPrivacy();
    dialog.showModal();
    showStep(0);
  }

  function close(keepChanges) {
    if (keepChanges) {
      preferences = {
        name: $('setup-name').value.trim(),
        uses: purposes.filter(input => input.checked).map(input => input.value),
        local: $('setup-local').checked,
        hosted: $('setup-local').checked && $('setup-hosted').checked,
        folder: $('setup-local').checked ? folder : ''
      };
    } else {
      displayFields.forEach(({ setting }, index) => {
        if (setting.value === appearanceAtOpen[index]) return;
        setting.value = appearanceAtOpen[index];
        setting.dispatchEvent(new Event('change'));
      });
    }
    saved = preferences;
    try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* Retain the session choices. */ }
    dialog.close();
    window.dispatchEvent(new Event('sorlo-setup-changed'));
  }

  window.sorloSetup = { preferences: () => ({ ...preferences }), open };
  $('open-setup').addEventListener('click', open);
  $('setup-skip').addEventListener('click', () => close(false));
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(false); });
  steps.forEach((step, index) => step.addEventListener('click', () => showStep(index)));
  $('setup-back').addEventListener('click', () => showStep(current - 1));
  $('setup-next').addEventListener('click', () => {
    if (current < panels.length - 1) showStep(current + 1);
    else close(true);
  });
  purposes.forEach(input => input.addEventListener('change', renderWorkflows));
  $('setup-local').addEventListener('change', renderPrivacy);
  $('setup-choose-folder').addEventListener('click', async () => {
    try {
      const selected = await window.filemeadow.chooseSetupFolder();
      if (selected && dialog.open) { folder = selected; renderPrivacy(); }
    } catch { $('setup-folder-name').textContent = 'Could not open the folder picker.'; }
  });
  $('setup-clear-folder').addEventListener('click', () => { folder = ''; renderPrivacy(); });
  window.addEventListener('storage', event => {
    if (event.key !== key) return;
    try {
      saved = JSON.parse(event.newValue);
      preferences = { ...defaults, ...saved };
      window.dispatchEvent(new Event('sorlo-setup-changed'));
    } catch { /* Keep the current preferences. */ }
  });
  if (!saved) open();
  window.dispatchEvent(new Event('sorlo-setup-changed'));
})();
