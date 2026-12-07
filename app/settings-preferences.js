'use strict';

((root) => {
  const key = 'sorlo.preferences';
  const defaults = Object.freeze({ layoutMode: 'comfortable-list', sortKey: 'name', sortDirection: 'ascending', detailsWidth: 336, startPane: 'assistant', previewEnabled: true, thumbnails: true, saveChatHistory: true, autoSummary: true, aiReadEnabled: true, aiCreateEnabled: false, aiEditEnabled: false, aiMoveEnabled: false, aiDeleteEnabled: false, aiModel: 'openai', aiModelName: '', aiClaudeModelName: '', aiChatGPTModelName: '', aiOllamaModelName: '', aiMode: '', aiRecursive: false, aiTypes: '', aiMaxAttempts: 3 });
  const choices = { aiModel: ['openai', 'chatgpt', 'claude', 'ollama'], layoutMode: ['comfortable-list', 'compact-list', 'medium-icons', 'large-icons', 'tree'], sortKey: ['name', 'modified', 'kind', 'size', 'recent', 'least'], sortDirection: ['ascending', 'descending'], startPane: ['assistant', 'details', 'notes'], aiMode: ['', 'anywhere', 'headings', 'names'] };
  function valid(name, value) {
    if (!Object.hasOwn(defaults, name)) return false;
    if (choices[name]) return choices[name].includes(value);
    if (typeof defaults[name] === 'boolean') return typeof value === 'boolean';
    if (name === 'aiOllamaModelName') return typeof value === 'string' && value.length <= 120 && (value === '' || /^(?:[a-zA-Z0-9][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/.test(value));
    if (['aiModelName', 'aiClaudeModelName', 'aiChatGPTModelName'].includes(name)) return typeof value === 'string' && (value === '' || /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,119}$/.test(value));
    if (name === 'detailsWidth') return Number.isSafeInteger(value) && value >= 240 && value <= 1600;
    if (name === 'aiMaxAttempts') return Number.isSafeInteger(value) && value >= 1 && value <= 100;
    return name === 'aiTypes' && typeof value === 'string' && value.length <= 200 && /^[a-zA-Z0-9., _-]*$/.test(value);
  }
  function normalize(value) {
    const result = { ...defaults };
    if (value && typeof value === 'object' && !Array.isArray(value)) for (const name of Object.keys(defaults)) if (valid(name, value[name])) result[name] = value[name];
    return result;
  }
  function createStore(storage, notify = () => {}) {
    function read() {
      try {
        const legacy = { layoutMode: storage.getItem('morrow.layoutMode') || defaults.layoutMode, detailsWidth: Number(storage.getItem('morrow.detailsWidth')) || defaults.detailsWidth };
        const saved = JSON.parse(storage.getItem(key) || '{}');
        return normalize({ ...legacy, ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) });
      } catch { return { ...defaults }; }
    }
    let state = read();
    return {
      get: () => ({ ...state }),
      update(patch) {
        if (!patch || typeof patch !== 'object' || Array.isArray(patch) || Object.entries(patch).some(([name, value]) => !valid(name, value))) throw new Error('Choose a supported setting value.');
        const next = { ...read(), ...patch };
        if (JSON.stringify(next) === JSON.stringify(state)) return { ...state };
        storage.setItem(key, JSON.stringify(next));
        state = next; notify({ ...state }); return { ...state };
      },
      refresh() { const next = read(); if (JSON.stringify(next) !== JSON.stringify(state)) { state = next; notify({ ...state }); } }
    };
  }
  const api = { defaults, normalize, createStore, key };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    let storage;
    try { storage = root.localStorage; } catch { storage = { getItem: () => null, setItem: () => { throw new Error('Local settings storage is unavailable.'); } }; }
    root.sorloSettings = { ...createStore(storage, detail => root.dispatchEvent(new CustomEvent('sorlo-settings-change', { detail }))), defaults };
    root.addEventListener('storage', event => { if (event.key === key || event.key === null) root.sorloSettings.refresh(); });
  }
})(globalThis);
