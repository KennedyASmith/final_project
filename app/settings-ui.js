'use strict';

(() => {
  const prefs = window.sorloSettings;
  const trigger = document.getElementById('open-settings');
  const paneMode = new URLSearchParams(location.search).get('pane') === '1';
  const make = (tag, text, className) => { const node = document.createElement(tag); if (text) node.textContent = text; if (className) node.className = className; return node; };
  const categories = [
    { id: 'view', group: 'File editor', label: 'View', rows: [
      ['layoutMode', 'File layout', 'Choose the layout used by file panes.', [['comfortable-list', 'List'], ['compact-list', 'Compact list'], ['medium-icons', 'Medium icons'], ['large-icons', 'Large icons'], ['tree', 'Tree']]],
      ['sortKey', 'Sort files by', 'Recent and least recent use local Sorlo viewing history.', [['name', 'Name'], ['modified', 'Modified'], ['kind', 'Type'], ['size', 'Size'], ['recent', 'Most recently viewed'], ['least', 'Least recently viewed']]],
      ['sortDirection', 'Sort direction', 'Recent-viewed sorts use their own chronological direction.', [['ascending', 'Ascending'], ['descending', 'Descending']]],
      ['detailsWidth', 'Assistant pane width', 'Requested width in pixels; Sorlo limits it to fit the window.', { min: 240, max: 1600 }],
      ['startPane', 'Default assistant tab', 'Choose the tab shown when opening a Sorlo window.', [['assistant', 'Chat'], ['details', 'File details'], ['notes', 'Notes']]]
    ] },
    { id: 'previews', group: 'File editor', label: 'Previews', rows: [
      ['previewEnabled', 'Show file previews', 'Load local previews when you select one file in File details.'],
      ['thumbnails', 'Show image and video thumbnails', 'Use local thumbnails in the file list.'],
    ] },
    { id: 'chat', group: 'Sorlo AI', label: 'Chat', rows: [
      ['aiModel', 'Provider', 'Choose which connection answers chat questions. Sending a message includes readable content from attached files and folders.', [['chatgpt', 'ChatGPT account'], ['openai', 'OpenAI API'], ['claude', 'Claude API'], ['ollama', 'Ollama · Local runtime']]],
      ['aiModelName', 'OpenAI model', 'Uses your OpenAI API connection.', [['', 'Default model'], ['gpt-6.2-sol', 'GPT-6.2 Sol'], ['gpt-6.2-astra', 'GPT-6.2 Astra'], ['gpt-6-luna', 'GPT-6 Luna']]],
      ['aiClaudeModelName', 'Claude model', 'Uses your Claude API connection.', [['', 'Default model'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5'], ['claude-opus-5-5', 'Claude Opus 5.5'], ['claude-haiku-5-5', 'Claude Haiku 5.5']]],
      ['aiChatGPTModelName', 'ChatGPT model', 'Models available to your connected account. Sign in to load choices.', [['', 'Account default']]],
      ['aiOllamaModelName', 'Ollama model', 'Models installed in your Ollama runtime. Choose a local model for on-device processing.', [['', 'First installed model']]],
      ['aiReadEnabled', 'Allow file reading for chat', 'Read only the files and folders attached to this chat. Turning this off cancels the active request.'],
      ['aiCreateEnabled', 'Allow creating files', 'Lets Ask Sorlo propose new files inside unlocked attached folders. Each file needs your approval before it is created.'],
      ['aiEditEnabled', 'Allow editing files', 'Lets Ask Sorlo propose text changes to unlocked attached text files. Read permission must also be enabled. Review the diff and approve each change before it is applied.'],
      ['aiMoveEnabled', 'Allow moving or renaming files', 'Lets Ask Sorlo propose moving or renaming unlocked attached files. Review and approve each change.'],
      ['aiDeleteEnabled', 'Allow deleting files', 'Lets Ask Sorlo propose moving unlocked attached files to Trash. Review and approve each deletion.'],
      ['saveChatHistory', 'Save chat history', 'Save conversations on this device. Turning this off keeps existing saved chats.'],
      ['autoSummary', 'Generate summaries automatically', 'Create a local summary when one file is selected. You can still generate one manually when this is off.']
    ], note: 'Processing: the selected provider or Ollama runtime, when you send a message. Saved chats stay on this device. Every proposed file change requires your approval. Delete uses Trash.' },
    { id: 'context', group: 'Sorlo AI', label: 'File context', rows: [
      ['aiRecursive', 'Include subfolders', 'Include nested files when an attached folder is read. Content is bounded and included when you send a message.']
    ] },
    { id: 'harness', group: 'Sorlo AI', label: 'Task harnesses', rows: [
      ['aiMaxAttempts', 'Default AI attempt limit', 'For new AI text inputs and AI Conditions nodes. Includes the first response; invalid results fail after the limit. Existing nodes keep their own settings.', { min: 1, max: 100 }]
    ], note: 'Task AI execution is not connected yet. Read and Write permissions are configured per node; these defaults do not grant access to files.' }
  ];
  const extraBank = document.getElementById('settings-extra-controls');
  const extraControls = [...(extraBank?.querySelectorAll('[data-settings-category]') || [])];
  const extras = [
    ['appearance', 'File editor', 'Appearance'], ['background', 'File editor', 'Background'],
    ['startup', 'File editor', 'Startup & workspace'], ['sidebar', 'File editor', 'Sidebar'],
    ['folder-views', 'File editor', 'Folder views'], ['widgets', 'File editor', 'Widgets'],
    ['summaries', 'Sorlo AI', 'Local summaries']
  ];
  for (const [id, group, label] of extras) categories.push({ id, group, label, rows: [], extra: true });
  categories.sort((a, b) => (a.group === 'File editor' ? 0 : 1) - (b.group === 'File editor' ? 0 : 1));
  const extraMatches = category => category.extra && [category.label, category.group,
    ...extraControls.filter(control => control.dataset.settingsCategory === category.id).map(control => control.textContent)
  ].join(' ').toLowerCase().includes(search.value.trim().toLowerCase());
  const dialog = make('dialog', '', 'settings-dialog'); dialog.id = 'sorlo-settings'; dialog.setAttribute('aria-labelledby', 'settings-title');
  const head = make('header', '', 'settings-head'); const title = make('h2', 'Settings'); title.id = 'settings-title';
  const close = make('button', '×', 'settings-close'); close.type = 'button'; close.setAttribute('aria-label', 'Close settings'); close.addEventListener('click', () => dialog.close()); head.append(title, close);
  const searchLabel = make('label', '', 'settings-search'); searchLabel.append(make('span', 'Search settings', 'sr-only')); const search = make('input'); search.type = 'search'; search.placeholder = 'Search settings'; search.id = 'settings-search'; searchLabel.append(search);
  const body = make('div', '', 'settings-body'); const nav = make('nav', '', 'settings-nav'); nav.setAttribute('aria-label', 'Settings categories');
  const content = make('div', '', 'settings-content'); content.tabIndex = -1;
  const status = make('p', 'Changes save automatically on this device.', 'settings-status'); status.setAttribute('role', 'status');
  body.append(nav, content); dialog.append(head, searchLabel, body, status); document.body.append(dialog);
  let selected = 'view'; let returnFocus;
  const matches = (row, category) => [category.group, category.label, row[1], row[2], row[0]].join(' ').toLowerCase().includes(search.value.trim().toLowerCase());
  function save(patch) {
    try { prefs.update(patch); status.textContent = 'Saved on this device.'; status.classList.remove('settings-error'); }
    catch (error) { status.textContent = error.message; status.classList.add('settings-error'); }
  }
  function credentialControls(provider, rerender = render, prefix = 'settings') {
    const box = make('div', '', 'settings-credentials');
    const info = make('p', 'Checking connection…'); info.setAttribute('role', 'status');
    if (provider === 'ollama') {
      const refresh = make('button', 'Refresh models'); refresh.type = 'button'; refresh.addEventListener('click', rerender);
      box.append(make('h4', 'Ollama connection'), make('p', 'Uses Ollama at 127.0.0.1:11434. No API key or sign-in required. Start Ollama and install a model, then refresh the list. Choose a local model for on-device processing. Sorlo does not start Ollama or download models.'), refresh); return box;
    }
    const label = provider === 'claude' ? 'Claude' : provider === 'chatgpt' ? 'ChatGPT' : 'OpenAI';
    box.append(make('h4', label + ' connection'));
    if (provider === 'chatgpt') {
      const connect = make('button', 'Continue with ChatGPT'), cancel = make('button', 'Cancel sign-in'), disconnect = make('button', 'Sign out');
      for (const button of [connect, cancel, disconnect]) button.type = 'button'; cancel.hidden = true;
      const refresh = async () => { try { const value = (await window.askSorlo.settings()).providers.chatgpt; info.textContent = value.connected ? 'Connected' + (value.email ? ' · ' + value.email : '') : 'Sign in in your browser and approve ChatGPT plan usage for Sorlo. Account eligibility and usage limits apply.'; disconnect.hidden = !value.connected; connect.textContent = value.connected ? 'Reconnect with ChatGPT' : 'Continue with ChatGPT'; } catch (error) { info.textContent = error.message; } };
      connect.addEventListener('click', async () => {
        connect.disabled = disconnect.disabled = true; cancel.hidden = false; info.textContent = 'Complete sign-in in your browser…';
        try { await window.askSorlo.signIn(); if (box.isConnected) rerender(); }
        catch (error) { info.textContent = error.message; }
        finally { connect.disabled = disconnect.disabled = false; cancel.hidden = true; }
      });
      cancel.addEventListener('click', () => void window.askSorlo.cancelSignIn().catch(error => { info.textContent = error.message; }));
      disconnect.addEventListener('click', async () => { disconnect.disabled = true; try { const result = await window.askSorlo.signOut(); await refresh(); if (!result.revoked) info.textContent = 'Signed out locally. Remote revocation could not be confirmed; disconnect Sorlo in ChatGPT Settings.'; } catch (error) { info.textContent = error.message; } finally { disconnect.disabled = false; } });
      box.append(connect, cancel, disconnect, info); void refresh(); return box;
    }
    const caption = make('label', label + ' API key'); caption.htmlFor = prefix + '-' + provider + '-api-key';
    const input = make('input'); input.id = caption.htmlFor; input.type = 'password'; input.autocomplete = 'off'; input.maxLength = 512; input.placeholder = 'Paste API key';
    const portal = make('button', 'Open ' + label + ' account'), connect = make('button', 'Connect API key'), remove = make('button', 'Remove saved key');
    for (const button of [portal, connect, remove]) button.type = 'button';
    const refresh = async () => { try { const value = (await window.askSorlo.settings()).providers[provider]; info.textContent = (value.configured ? 'API key configured. ' : 'API key required. ') + 'Default: ' + value.model + '. Keys use OS-backed encryption.'; } catch (error) { info.textContent = error.message; } };
    const configure = async value => { connect.disabled = remove.disabled = true; try { await window.askSorlo.configure({ provider, ...value }); input.value = ''; await refresh(); } catch (error) { input.value = ''; info.textContent = error.message; } finally { connect.disabled = remove.disabled = false; } };
    portal.addEventListener('click', () => void window.askSorlo.accountPage(provider).catch(error => { info.textContent = error.message; }));
    connect.addEventListener('click', () => { const apiKey = input.value; input.value = ''; void configure({ apiKey }); });
    remove.addEventListener('click', () => void configure({ clear: true }));
    box.append(make('p', provider === 'claude' ? 'Sign into Claude Platform in your browser, then create an API key and connect it here. Claude subscription sign-in is not connected in Sorlo.' : 'Sign into OpenAI Platform in your browser, then create an API key. To use eligible ChatGPT plan access instead, choose ChatGPT account above.'), portal, caption, input, connect, remove, info); void refresh(); return box;
  }
  function preferenceRow([key, label, description, kind], current, { prefix = 'setting-', refresh = render, onSave = save } = {}) {
        const row = make('div', '', 'settings-row'); const text = make('div'); const caption = make('label', label); caption.htmlFor = prefix + key;
        const help = make('p', description); help.id = prefix + key + '-help'; text.append(caption, help);
        let input;
        if (Array.isArray(kind)) { input = make('select'); for (const [value, label] of kind) { const option = make('option', label); option.value = value; input.append(option); } if (current[key] && !kind.some(([value]) => value === current[key])) { const option = make('option', current[key]); option.value = current[key]; input.append(option); } input.value = current[key]; }
        else { input = make('input'); input.type = kind === 'text' ? 'text' : kind ? 'number' : 'checkbox'; if (input.type === 'checkbox') input.checked = current[key]; else input.value = current[key]; if (kind?.min) { input.min = kind.min; input.max = kind.max; input.step = '1'; input.required = true; } if (input.type === 'text') input.maxLength = 200; }
        input.id = prefix + key; input.setAttribute('aria-describedby', help.id);
        input.addEventListener('change', () => { if (!input.checkValidity()) { input.reportValidity(); return; } onSave({ [key]: input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value }); if (key === 'aiModel') { void window.askSorlo.cancelSignIn().catch(() => {}); refresh(); } });
        row.append(text, input);
        if (['aiChatGPTModelName', 'aiOllamaModelName'].includes(key)) void (async () => {
          const provider = key === 'aiOllamaModelName' ? 'ollama' : 'chatgpt';
          if (provider === 'chatgpt' && !(await window.askSorlo.settings()).providers.chatgpt.connected) return;
          const models = await window.askSorlo.models(provider); if (!input.isConnected) return;
          input.replaceChildren();
          const first = make('option', provider === 'ollama' ? 'First installed model' : 'Account default'); first.value = ''; input.append(first);
          for (const model of models) { const option = make('option', model.name); option.value = model.id; input.append(option); }
          if (current[key] && !models.some(model => model.id === current[key])) { const option = make('option', current[key] + ' (unavailable)'); option.value = current[key]; option.disabled = true; input.append(option); }
          input.value = current[key];
          if (!models.length) help.textContent = 'No models found. Install a model in Ollama, then refresh models.';
        })().catch(error => { if (help.isConnected) help.textContent = error.message; });
    return row;
  }
  function render() {
    const current = prefs.get(), query = search.value.trim();
    for (const control of extraControls) extraBank.append(control);
    nav.replaceChildren(); content.replaceChildren();
    let group;
    for (const category of categories) {
      if (category.group !== group) { group = category.group; nav.append(make('h3', group)); }
      const count = category.rows.filter(row => matches(row, category)).length + (extraMatches(category) ? 1 : 0);
      const button = make('button', category.label); button.type = 'button'; button.disabled = Boolean(query && !count);
      if (!query && category.id === selected) button.setAttribute('aria-current', 'page');
      button.addEventListener('click', () => { selected = category.id; search.value = ''; render(); content.focus(); }); nav.append(button);
    }
    const visible = query ? categories.filter(category => category.rows.some(row => matches(row, category)) || extraMatches(category)) : categories.filter(category => category.id === selected);
    if (!visible.length) { content.append(make('h3', 'No settings found'), make('p', 'Try “preview”, “chat”, or “attempt”.')); return; }
    for (const category of visible) {
      const section = make('section', '', 'settings-section'); section.append(make('p', category.group, 'settings-breadcrumb'));
      const heading = make('div', '', 'settings-section-head'); heading.append(make('h3', category.label));
      if (category.extra) {
        section.classList.add('settings-extra-section'); heading.append(make('span', '')); section.append(heading);
        for (const control of extraControls.filter(control => control.dataset.settingsCategory === category.id)) section.append(control);
        content.append(section); continue;
      }
      const reset = make('button', 'Reset section', 'settings-reset'); reset.type = 'button'; reset.addEventListener('click', () => { save(Object.fromEntries(category.rows.map(([key]) => [key, prefs.defaults[key]]))); render(); }); heading.append(reset); section.append(heading);
      for (const [key, label, description, kind] of category.rows.filter(row => (!query || matches(row, category)) && (!['aiModelName', 'aiClaudeModelName', 'aiChatGPTModelName', 'aiOllamaModelName'].includes(row[0]) || row[0] === ({ openai: 'aiModelName', claude: 'aiClaudeModelName', chatgpt: 'aiChatGPTModelName', ollama: 'aiOllamaModelName' })[current.aiModel]))) {
        section.append(preferenceRow([key, label, description, kind], current));
      }
      if (category.id === 'chat') section.append(credentialControls(current.aiModel));
      if (category.note) section.append(make('p', category.note, 'settings-note')); content.append(section);
    }
  }
  function open(category) {
    if (paneMode) { window.parent.postMessage({ type: 'sorlo-open-settings' }, '*'); return; }
    if (dialog.open) return;
    if (categories.some(item => item.id === category)) { selected = category; search.value = ''; }
    returnFocus = document.activeElement; render(); dialog.showModal(); search.focus();
  }
  function mountChatModel(host) {
    const feedback = make('p', '', 'setup-model-status');
    feedback.setAttribute('role', 'status');
    const keys = { openai: 'aiModelName', claude: 'aiClaudeModelName', chatgpt: 'aiChatGPTModelName', ollama: 'aiOllamaModelName' };
    const chatRows = categories.find(category => category.id === 'chat').rows;
    const providers = chatRows.find(row => row[0] === 'aiModel')[3];
    const catalogs = {};
    let connecting = false, disposed = false;
    const clearKeys = () => host.querySelectorAll('input[type=password]').forEach(input => { input.value = ''; });
    function refresh() {
      if (disposed) return;
      const focusID = host.contains(document.activeElement) ? document.activeElement.id : null;
      const current = prefs.get();
      clearKeys(); host.replaceChildren();
      const select = make('select'); select.id = 'setup-chat-model'; select.setAttribute('aria-label', 'Chat provider and model');
      for (const [provider, label] of providers) {
        const group = make('optgroup'); group.label = label;
        const choices = catalogs[provider] || chatRows.find(row => row[0] === keys[provider])[3];
        const models = [...choices];
        if (current[keys[provider]] && !models.some(([id]) => id === current[keys[provider]])) models.push([current[keys[provider]], current[keys[provider]]]);
        for (const [id, name] of models) {
          const option = make('option', label + ' · ' + name); option.value = JSON.stringify([provider, id]); group.append(option);
        }
        const connect = make('option', 'Set up ' + label + '…'); connect.value = JSON.stringify([provider, null]); group.append(connect);
        select.append(group);
      }
      select.value = JSON.stringify([current.aiModel, current[keys[current.aiModel]]]);
      select.addEventListener('change', async () => {
        const [provider, model] = JSON.parse(select.value);
        try {
          prefs.update({ aiModel: provider, ...(model === null ? {} : { [keys[provider]]: model }) });
          connecting = model === null;
          feedback.textContent = '';
          await window.askSorlo.cancelSignIn();
        } catch (error) { feedback.textContent = error.message; }
        refresh();
      });
      host.append(select);
      if (connecting) {
        const connection = make('details', '', 'setup-model-connection'); connection.open = true;
        connection.append(make('summary', 'Connection setup'), credentialControls(current.aiModel, () => { refresh(); void loadModels(); }, 'setup')); host.append(connection);
      }
      host.append(feedback);
      if (focusID) document.getElementById(focusID)?.focus();
    }
    async function loadModels() {
      try {
        const settings = await window.askSorlo.settings();
        for (const provider of ['chatgpt', 'ollama']) {
          if (disposed || provider === 'chatgpt' && !settings.providers.chatgpt.connected) continue;
          try {
            const models = await window.askSorlo.models(provider);
            catalogs[provider] = [['', provider === 'ollama' ? 'First installed model' : 'Account default'], ...models.map(model => [model.id, model.name])];
          } catch { /* Connection setup exposes runtime/account errors on demand. */ }
        }
        if (!disposed && !host.contains(document.activeElement)) refresh();
      } catch { /* Keep the saved model available when connection status is unavailable. */ }
    }
    const changed = () => { if (!host.contains(document.activeElement)) refresh(); };
    window.addEventListener('sorlo-settings-change', changed);
    refresh(); void loadModels();
    return () => {
      disposed = true;
      window.removeEventListener('sorlo-settings-change', changed);
      clearKeys(); host.replaceChildren();
      void window.askSorlo.cancelSignIn().catch(() => {});
    };
  }
  window.sorloSettingsUI = { mountChatModel };
  trigger.addEventListener('click', open);
  dialog.addEventListener('close', () => { void window.askSorlo.cancelSignIn().catch(() => {}); returnFocus?.isConnected && returnFocus.focus(); });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  search.addEventListener('input', render);
  window.addEventListener('sorlo-settings-change', () => { if (dialog.open && !dialog.contains(document.activeElement)) render(); });
  document.addEventListener('keydown', event => { if ((event.metaKey || event.ctrlKey) && event.key === ',') { event.preventDefault(); event.stopPropagation(); open(); } }, { capture: true });
  window.addEventListener('message', event => { if (!paneMode && event.data?.type === 'sorlo-open-settings' && [...document.querySelectorAll('.pane-frame')].some(frame => frame.contentWindow === event.source)) open(); });
})();
