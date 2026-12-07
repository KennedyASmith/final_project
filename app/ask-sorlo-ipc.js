'use strict';

const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { readContext, validLocation, verifiedPath } = require('./ask-sorlo-search');
const llm = require('./ask-sorlo-llm');
const { createCredentials } = require('./ask-sorlo-credentials');
const { createChatGPTAuth } = require('./ask-sorlo-auth');
const { randomUUID } = require('node:crypto');
const { createAccessStore } = require('./ask-sorlo-access');
const { createFileTools } = require('./ask-sorlo-file-tools');

const validId = value => typeof value === 'string' && /^[\w-]{1,80}$/.test(value);

function registerAskSorlo(ipcMain, { storagePath, safeStorage, env = process.env, contextReader = readContext, fetcher, openExternal, trashItem, chatgpt = createChatGPTAuth({ storagePath: storagePath && storagePath + '.chatgpt', safeStorage, openExternal, fetcher }), credentials = createCredentials({ storagePath, safeStorage, env }) } = {}) {
  const windows = new WeakMap();
  const accessStore = createAccessStore(storagePath && storagePath + '.access.json');
  const fileTools = createFileTools({ accessStore, trashItem });

  function reset(state, conversation = null) {
    state.active?.controller.abort();
    for (const pending of state.pendingToolApprovals?.values() || []) pending.resolve('deny');
    state.pendingToolApprovals?.clear();
    if (state.signingIn) chatgpt.cancel();
    Object.assign(state, { active: null, conversation, messages: [], sessionToolGrants: new Set(), undoOperations: state.undoOperations || new Map() });
  }

  function guard(event) {
    const frame = event.senderFrame;
    if (!frame || frame !== event.sender.mainFrame || !frame.url.startsWith('file:') ||
        fileURLToPath(frame.url) !== path.join(__dirname, 'index.html')) {
      throw new Error('AskSorlo is available only in the main file manager window.');
    }
    if (!windows.has(event.sender)) {
      const state = {};
      windows.set(event.sender, state);
      event.sender.once('destroyed', () => reset(state));
      event.sender.on('did-start-navigation', (details, _url, isInPlace, isMainFrame) => {
        if ((details.isMainFrame ?? isMainFrame) && !(details.isSameDocument ?? isInPlace)) reset(state);
      });
    }
    return windows.get(event.sender);
  }

  function requestToolApproval(event, state, job, preview, sessionAllowed) {
    if (job.controller.signal.aborted || event.sender.isDestroyed()) return Promise.resolve('deny');
    const id = randomUUID();
    return new Promise(resolve => {
      const pending = { sender: event.sender, jobId: job.id, resolve: choice => {
        clearTimeout(timer); job.controller.signal.removeEventListener('abort', onAbort); state.pendingToolApprovals?.delete(id); resolve(choice);
      } };
      const onAbort = () => pending.resolve('deny');
      const timer = setTimeout(onAbort, 120000);
      job.controller.signal.addEventListener('abort', onAbort, { once: true });
      (state.pendingToolApprovals ||= new Map()).set(id, pending);
      event.sender.send('ask:tool-request', { id, preview, sessionAllowed });
    });
  }

  ipcMain.handle('ask:session', (event, id, previous) => {
    const state = guard(event);
    if (!validId(id)) throw new Error('Invalid conversation.');
    reset(state, id);
    if (previous?.history) state.messages = llm.history(previous.history);
    return [...state.undoOperations.entries()].filter(([, item]) => item.conversation === id).map(([changeId]) => changeId);
  });
  ipcMain.handle('ask:access-list', event => { guard(event); return accessStore.list(); });
  ipcMain.handle('ask:access-set', (event, paths, allowed) => { guard(event); return accessStore.set(paths, allowed); });
  ipcMain.handle('ask:tool-decision', (event, id, decision) => {
    const state = guard(event), pending = state.pendingToolApprovals?.get(id);
    if (!pending || pending.sender !== event.sender || pending.jobId !== state.active?.id || !['once', 'session', 'apply', 'deny'].includes(decision)) throw new Error('This file change request is no longer active.');
    pending.resolve(decision);
  });
  ipcMain.handle('ask:undo-change', async (event, id) => {
    const state = guard(event), record = state.undoOperations?.get(id);
    if (!record || record.conversation !== state.conversation || typeof record.undo !== 'function') throw new Error('Undo is unavailable for this change in the current chat session.');
    if (state.active && !state.active.controller.signal.aborted) throw new Error('Stop the running response before undoing a change.');
    const result = await record.undo();
    state.undoOperations.delete(id);
    return { summary: result.summary };
  });
  ipcMain.handle('ask:open-link', async (event, value) => {
    guard(event);
    if (typeof value !== 'string' || value.length > 4096 || typeof openExternal !== 'function') throw new Error('This link cannot be opened.');
    let url;
    try { url = new URL(value); } catch { throw new Error('This link is not valid.'); }
    if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) throw new Error('Only web and email links can be opened.');
    await openExternal(url.href);
  });
  ipcMain.handle('ask:settings', async event => {
    guard(event); return { providers: {
      openai: { configured: Boolean(await credentials.key('openai')), model: env.SORLO_HOSTED_MODEL?.trim() || llm.DEFAULT_MODEL },
      claude: { configured: Boolean(await credentials.key('claude')), model: env.SORLO_CLAUDE_MODEL?.trim() || llm.PROVIDERS.claude.model },
      chatgpt: await chatgpt.status()
    } };
  });
  ipcMain.handle('ask:configure', async (event, input) => {
    guard(event); await credentials.configure(input); return { configured: Boolean(await credentials.key(input?.provider || 'openai')) };
  });
  ipcMain.handle('ask:sign-in', async event => {
    const state = guard(event); if (state.signingIn) throw new Error('ChatGPT sign-in is already in progress.');
    state.signingIn = true; try { return await chatgpt.signIn(); } finally { state.signingIn = false; }
  });
  ipcMain.handle('ask:cancel-sign-in', event => { guard(event); chatgpt.cancel(); });
  ipcMain.handle('ask:sign-out', async event => { const state = guard(event); reset(state, state.conversation); return chatgpt.signOut(); });
  ipcMain.handle('ask:models', async (event, provider = 'chatgpt') => {
    guard(event); if (provider === 'ollama') return llm.ollamaModels(fetcher);
    if (provider !== 'chatgpt') throw new Error('Choose ChatGPT or Ollama to load models.');
    return chatgpt.models();
  });
  ipcMain.handle('ask:account-page', async (event, provider) => {
    guard(event);
    const urls = { openai: 'https://platform.openai.com/api-keys', claude: 'https://platform.claude.com/settings/keys' };
    if (!Object.hasOwn(urls, provider)) throw new Error('Choose an API provider.');
    await openExternal(urls[provider]);
  });
  ipcMain.handle('ask:run', async (event, input) => {
    const state = guard(event);
    if (!state.conversation || state.conversation !== input?.conversation || !validId(input.id) ||
        typeof input.question !== 'string' || !input.question.trim() || input.question.length > 1800 ||
        !input.scope || typeof input.scope !== 'object' || Array.isArray(input.scope) ||
        ['files', 'folders'].some(key => input.scope[key] !== undefined && (!Array.isArray(input.scope[key]) || input.scope[key].length > 300 || input.scope[key].some(location => !validLocation(location)))) ||
        (input.scope.files?.length || 0) + (input.scope.folders?.length || 0) > 300 ||
        (input.scope.folder !== undefined && !validLocation(input.scope.folder)) ||
        (input.scope.recursive !== undefined && typeof input.scope.recursive !== 'boolean') ||
        (input.temporaryAccess !== undefined && typeof input.temporaryAccess !== 'boolean')) throw new Error('Enter a question and use a supported file context.');
    const provider = input.model, info = llm.providerInfo(provider);
    const permissionKeys = ['read', 'create', 'edit', 'move', 'delete'];
    const legacyReadOnly = input.permissions && Object.keys(input.permissions).length === 2 && Object.keys(input.permissions).every(key => ['read', 'write'].includes(key)) && typeof input.permissions.read === 'boolean' && input.permissions.write === false;
    const permissions = legacyReadOnly ? { read: input.permissions.read, create: false, edit: false, move: false, delete: false } : input.permissions;
    if (!permissions || permissionKeys.some(key => typeof permissions[key] !== 'boolean') || Object.keys(permissions).some(key => !permissionKeys.includes(key))) throw new Error('Chat requires valid Read and file permissions.');
    const toolPermissions = { create_file: 'create', edit_file: 'edit', move_file: 'move', rename_file: 'move', delete_file: 'delete' };
    for (const [tool, permission] of Object.entries(toolPermissions)) if (!permissions[permission]) state.sessionToolGrants?.delete(tool);
    if (state.active && !state.active.controller.signal.aborted) throw new Error('Stop the running request before starting another.');
    let model = llm.modelName(input.modelName || (provider === 'claude' ? env.SORLO_CLAUDE_MODEL : provider === 'openai' ? env.SORLO_HOSTED_MODEL : '')?.trim() || info.model, provider);
    const job = { id: input.id, provider, controller: new AbortController() }; state.active = job;
    try {
      const signal = job.controller.signal;
      if (provider === 'ollama') {
        const models = await llm.ollamaModels(fetcher, signal);
        if (!models.length) throw new Error('No Ollama models are installed. Install a model in Ollama, then refresh models in Settings.');
        if (input.modelName && !models.some(item => item.id === model)) throw new Error('The selected Ollama model is not installed. Refresh models in Settings.');
        if (!input.modelName) model = models[0].id;
      } else if (provider === 'chatgpt') { if (!(await chatgpt.status()).connected) throw new Error('Sign in with ChatGPT in Settings → Sorlo AI → Chat.');
        const models = await chatgpt.models();
        if (!models.length) throw new Error('No models are available to this ChatGPT account.');
        if (input.modelName && !models.some(item => item.id === model)) throw new Error('Choose a model available to your ChatGPT account in Settings.');
        if (!input.modelName) model = llm.modelName(models[0].id); }
      else if (!await credentials.key(provider)) throw new Error('Add your ' + info.label + ' API key in Settings → Sorlo AI → Chat before sending a message.');
      signal.throwIfAborted();
      const access = permissions.read ? input.temporaryAccess
        ? { scope: input.scope, blocked: 0 }
        : await accessStore.authorize(input.scope)
        : { scope: { files: [], folders: [] }, blocked: 0 };
      if (access.blocked) throw new Error('Some attached items are blocked. Unlock them in Ask Sorlo before reading them.');
      const scope = access.scope;
      const context = await contextReader(scope, signal, env, count => {
        if (!signal.aborted && !event.sender.isDestroyed()) event.sender.send('ask:progress', { id: input.id, count });
      });
      signal.throwIfAborted();
      job.body = llm.prepare({ question: input.question, ...context, previous: state.messages, readAllowed: permissions.read, permissions, scope: input.scope, model, provider });
      job.conversation = input.conversation; job.scope = input.scope; job.permissions = permissions; job.temporaryAccess = Boolean(input.temporaryAccess); job.sessionToolGrants = state.sessionToolGrants || (state.sessionToolGrants = new Set());
      job.sources = context.sources; job.question = input.question; job.created = Date.now(); job.token = randomUUID();
      return { result: context.result, searchedScope: scope, review: { token: job.token, requestId: job.id, provider: info.label, model, body: job.body, sources: job.sources, omitted: context.omitted, limited: context.limited } };
    } catch (error) { if (state.active === job) state.active = null; throw error; }
  });
  ipcMain.handle('ask:send', async (event, request, token) => {
    const state = guard(event), job = state.active;
    if (!job || job.id !== request || !job.token || job.token !== token || Date.now() - job.created > 300000 || job.controller.signal.aborted) throw new Error('The prepared request expired. Send the message again.');
    job.token = null;
    try {
      const apiKey = job.provider === 'ollama' ? null : job.provider === 'chatgpt' ? await chatgpt.accessToken() : await credentials.key(job.provider); if (job.provider !== 'ollama' && !apiKey) throw new Error('The provider API key is no longer configured.');
      job.controller.signal.throwIfAborted();
      const answer = await llm.answer(job.body, job.sources, apiKey, job.controller.signal, fetcher, job.provider, async (name, args) => {
        const capability = { create_file: 'create', edit_file: 'edit', move_file: 'move', rename_file: 'move', delete_file: 'delete' }[name];
        if (!capability || !job.permissions[capability] || (name === 'edit_file' && !job.permissions.read)) return { ok: false, denied: true, message: 'This file permission is turned off. No change was made.' };
        try {
          const operation = await fileTools.prepare(name, args, { scope: job.scope, temporaryAccess: job.temporaryAccess });
          const sessionAllowed = state.sessionToolGrants?.has(name) || false;
          const decision = await requestToolApproval(event, state, job, operation.preview, sessionAllowed);
          if (decision === 'deny') return { ok: false, denied: true, message: 'You cancelled the proposed change. No change was made.' };
          if (decision === 'session') state.sessionToolGrants.add(name);
          if (decision !== 'once' && decision !== 'session' && decision !== 'apply') return { ok: false, denied: true, message: 'No change was approved.' };
          const result = await operation.execute();
          if (!result?.ok) return result;
          const changeId = randomUUID(), undoable = typeof result.undo === 'function';
          if (undoable) state.undoOperations.set(changeId, { conversation: job.conversation, undo: result.undo });
          const change = { id: changeId, summary: result.summary || operation.preview.action, preview: operation.preview, undoable, restoreHint: operation.name === 'delete_file' ? 'Moved to system Trash. Restore it from Finder or File Explorer.' : '' };
          if (!event.sender.isDestroyed()) { try { event.sender.send('ask:tool-complete', { id: job.id, change }); } catch { /* The filesystem result remains authoritative if the window closes. */ } }
          return { ok: true, summary: change.summary };
        } catch (error) { return { ok: false, denied: true, message: error.message || 'The proposed change could not be completed.' }; }
      });
      job.controller.signal.throwIfAborted();
      state.messages = [...state.messages, { role: 'user', content: job.question }, { role: 'assistant', content: answer.text.slice(0, 6000) }].slice(-12);
      return answer;
    } finally { if (state.active === job) state.active = null; }
  });
  ipcMain.handle('ask:task-model', async (event, input) => {
    guard(event);
    if (!input || !['openai', 'chatgpt', 'claude', 'ollama'].includes(input.provider) || typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 12000) throw new Error('Invalid task AI request.');
    const provider = input.provider, info = llm.providerInfo(provider);
    let model = llm.modelName(input.modelName || info.model, provider);
    if (provider === 'ollama') {
      const models = await llm.ollamaModels(fetcher);
      if (!models.some(item => item.id === model)) throw new Error('Select an installed Ollama model in Settings.');
    } else if (provider === 'chatgpt') {
      if (!(await chatgpt.status()).connected) throw new Error('Sign in with ChatGPT in Settings → Sorlo AI → Chat.');
      const models = await chatgpt.models();
      if (!models.some(item => item.id === model)) throw new Error('Select a model available to this ChatGPT account.');
    } else if (!await credentials.key(provider)) throw new Error('Add the provider API key in Settings → Sorlo AI → Chat.');
    const controller = new AbortController();
    let apiKey = provider === 'ollama' ? null : provider === 'chatgpt' ? await chatgpt.accessToken() : await credentials.key(provider);
    if (provider !== 'ollama' && !apiKey) throw new Error('The provider credential is unavailable.');
    const body = llm.prepare({ question: input.prompt, sources: [], previous: [], readAllowed: false, model, provider });
    return llm.answer(body, [], apiKey, controller.signal, fetcher, provider);
  });
  ipcMain.handle('ask:stop', (event, id) => {
    const state = guard(event); if (state.active?.id === id) { state.active.controller.abort(); state.active = null; }
  });
  ipcMain.handle('ask:sources-status', async (event, paths) => {
    guard(event);
    if (!Array.isArray(paths) || paths.length > 300) return [];
    return Promise.all(paths.map(async item => {
      const location = typeof item === 'string' ? item : item?.path;
      try { await verifiedPath(location, Boolean(item?.isFolder)); return 'available'; }
      catch (error) { return error.code === 'ENOENT' ? 'missing' : 'unavailable'; }
    }));
  });
}

module.exports = { registerAskSorlo };
