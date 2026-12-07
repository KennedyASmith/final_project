(() => {
  'use strict';

  if (new URLSearchParams(location.search).get('pane') === '1') return;

  const key = 'sorlo.setup';
  const defaults = { name: '' };
  const $ = id => document.getElementById(id);
  const dialog = $('sorlo-setup');
  const panels = [...dialog.querySelectorAll('[data-setup-panel]')];
  const steps = [...dialog.querySelectorAll('[data-setup-step]')];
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
  let current = 0;
  let unmountChatModel;

  function showStep(index) {
    unmountChatModel?.();
    unmountChatModel = null;
    current = index;
    if (index === panels.length - 1) unmountChatModel = window.sorloSettingsUI.mountChatModel($('setup-chat-model-controls'));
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

  function open() {
    if (dialog.open) return;
    appearanceAtOpen = displayFields.map(({ setting, select }) => {
      select.value = setting.value;
      return setting.value;
    });
    const welcome = $('setup-title');
    welcome.textContent = preferences.name ? 'Welcome, ' + preferences.name : 'Welcome to Sorlo';
    $('setup-name').value = preferences.name;
    $('setup-skip').textContent = saved ? 'Cancel' : 'Skip setup';
    dialog.showModal();
    showStep(0);
  }

  function close(keepChanges) {
    if (keepChanges) {
      preferences = {
        name: $('setup-name').value.trim()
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
    unmountChatModel?.();
    unmountChatModel = null;
    dialog.close();
    window.dispatchEvent(new Event('sorlo-setup-changed'));
  }

  window.sorloSetup = { preferences: () => ({ ...preferences }), open };
  $('open-setup').addEventListener('click', () => { document.getElementById('sorlo-settings')?.close(); open(); });
  $('setup-skip').addEventListener('click', () => close(false));
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(false); });
  steps.forEach((step, index) => step.addEventListener('click', () => showStep(index)));
  $('setup-back').addEventListener('click', () => showStep(current - 1));
  $('setup-next').addEventListener('click', () => {
    if (current < panels.length - 1) showStep(current + 1);
    else close(true);
  });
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
