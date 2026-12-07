'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { randomUUID, createHash } = require('node:crypto');
const { search, verifiedPath } = require('./ask-sorlo-search');
const { modelConfig, prepare, localAnswer, hostedAnswer, excerptAnswer } = require('./ask-sorlo-models');

const validId = value => typeof value === 'string' && /^[\w-]{1,80}$/.test(value);

function registerAskSorlo(ipcMain, profilePath, env = process.env, fetcher) {
  const config = modelConfig(env);
  const permissionPath = path.join(profilePath, 'ask-sorlo-hosted.json');
  const fingerprint = createHash('sha256').update(JSON.stringify([config.hosted, config.apiKey])).digest('hex');
  const windows = new WeakMap();
  const activeWindows = new Set();
  let always = false;
  try { always = config.hosted && JSON.parse(fs.readFileSync(permissionPath, 'utf8')).model === fingerprint; }
  catch { /* No standing permission. */ }

  function guard(event) {
    const frame = event.senderFrame;
    if (!frame || frame !== event.sender.mainFrame || !frame.url.startsWith('file:') ||
        fileURLToPath(frame.url) !== path.join(__dirname, 'index.html')) {
      throw new Error('AskSorlo is available only in the main file manager window.');
    }
    if (!windows.has(event.sender)) {
      const state = { conversation: null, requests: new Map(), grant: false };
      windows.set(event.sender, state);
      activeWindows.add(state);
      event.sender.once('destroyed', () => { reset(state); activeWindows.delete(state); });
      event.sender.on('did-start-navigation', (_event, ...args) => {
        const navigation = args[0];
        const main = typeof navigation === 'object' ? navigation.isMainFrame : args[2];
        const sameDocument = typeof navigation === 'object' ? navigation.isSameDocument : args[1];
        if (main && !sameDocument) reset(state);
      });
    }
    return windows.get(event.sender);
  }

  function reset(state, conversation = null) {
    for (const request of state.requests.values()) {
      request.local.abort();
      request.hosted?.abort();
    }
    state.requests.clear();
    state.grant = false;
    state.terms = [];
    state.conversation = conversation;
  }

  function requestFor(state, id) {
    const request = state.requests.get(id);
    if (!request) throw new Error('This request has ended. Run it again to prepare evidence.');
    return request;
  }

  function persistPermission(enabled) {
    if (!enabled && !fs.existsSync(permissionPath)) { always = false; return; }
    const temporary = permissionPath + '.' + randomUUID() + '.tmp';
    try {
      fs.writeFileSync(temporary, JSON.stringify({ model: enabled ? fingerprint : null }), { flag: 'wx', mode: 0o600 });
      fs.renameSync(temporary, permissionPath);
    } finally {
      try { fs.unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    always = enabled;
  }

  ipcMain.handle('ask:settings', (event, localModel) => {
    const state = guard(event);
    return { configuredLocal: modelConfig(env, localModel).local, configuredHosted: config.hosted, permission: always ? 'always' : state.grant ? 'conversation' : null };
  });
  ipcMain.handle('ask:session', (event, id) => {
    const state = guard(event);
    if (!validId(id)) throw new Error('Invalid conversation.');
    reset(state, id);
  });
  ipcMain.handle('ask:revoke', event => {
    guard(event);
    persistPermission(false);
    for (const state of activeWindows) {
      state.grant = false;
      for (const request of state.requests.values()) {
        request.preview = null;
        request.hosted?.abort();
      }
    }
  });
  ipcMain.handle('ask:run', async (event, input) => {
    const state = guard(event);
    if (state.conversation !== input?.conversation || !state.conversation || !validId(input.id) ||
        typeof input.question !== 'string' || !input.question.trim() || input.question.length > 1800 ||
        !input.scope || (!input.scope.folder && !input.scope.files?.length) ||
        (input.scope.files != null && (!Array.isArray(input.scope.files) || input.scope.files.length > 300)) ||
        state.requests.has(input.id)) throw new Error('Enter a question and choose a folder or files to search.');
    if ([...state.requests.values()].some(request => request.running && !request.local.signal.aborted)) throw new Error('Stop the running request before starting another.');
    const request = { local: new AbortController(), running: true };
    state.requests.set(input.id, request);
    while (state.requests.size > 24) state.requests.delete(state.requests.keys().next().value);
    const signal = request.local.signal;
    const send = (type, data = {}) => {
      if (!signal.aborted && !event.sender.isDestroyed()) event.sender.send('ask:progress', { id: input.id, type, ...data });
    };
    try {
      const { terms, ...result } = await search(input.question, input.scope, input.filters, signal, env, count => send('searching', { count }), state.terms);
      signal.throwIfAborted();
      if (terms.length) state.terms = terms;
      request.payload = prepare(input.question, result);
      send('evidence', { ready: Boolean(request.payload.sources.length), count: result.checked.length });
      let answer;
      if (result.find) {
        answer = { label: 'Local search', text: 'Found ' + result.matches.length + (result.matches.length === 1 ? ' matching file.' : ' matching files.'), sources: [] };
      } else if (request.payload.sources.length) {
        const localConfig = modelConfig(env, input.localModel);
        try { answer = await localAnswer(localConfig, request.payload, signal, fetcher); }
        catch {
          signal.throwIfAborted();
          answer = excerptAnswer(request.payload, result.breakdown, localConfig.local ? 'The local model couldn’t generate a sourced answer.' : 'A local model is not configured.');
        }
      } else answer = excerptAnswer(request.payload, result.breakdown);
      return { result, answer, canRedo: Boolean(config.hosted && request.payload.sources.length) };
    } finally { request.running = false; }
  });
  ipcMain.handle('ask:preview-hosted', (event, id) => {
    const state = guard(event);
    const request = requestFor(state, id);
    if (!config.hosted || !request.payload?.sources.length || request.local.signal.aborted) return null;
    request.preview = randomUUID();
    return { token: request.preview, provider: 'OpenAI', model: config.hosted, ...request.payload, permission: always ? 'always' : state.grant ? 'conversation' : null };
  });
  ipcMain.handle('ask:run-hosted', async (event, id, token, choice) => {
    const state = guard(event);
    const request = requestFor(state, id);
    if (!token || request.preview !== token || request.hosted || request.local.signal.aborted) throw new Error('Review the hosted request again.');
    request.preview = null;
    if (choice === 'always') persistPermission(true);
    else if (choice === 'conversation') state.grant = true;
    else if (choice !== 'existing' || (!always && !state.grant)) throw new Error('Hosted processing needs your permission.');
    if (!config.hosted || !request.payload?.sources.length) throw new Error('Hosted processing is unavailable.');
    request.hosted = new AbortController();
    try { return await hostedAnswer(config, request.payload, request.hosted.signal, fetcher); }
    finally { request.hosted = null; }
  });
  ipcMain.handle('ask:stop', (event, id, hostedOnly) => {
    const request = guard(event).requests.get(id);
    request?.hosted?.abort();
    if (request) request.preview = null;
    if (!hostedOnly) request?.local.abort();
  });
  ipcMain.handle('ask:sources-status', async (event, paths) => {
    guard(event);
    if (!Array.isArray(paths) || paths.length > 300) return [];
    return Promise.all(paths.map(async location => {
      try { await verifiedPath(location); return 'available'; }
      catch (error) { return error.code === 'ENOENT' ? 'missing' : 'unavailable'; }
    }));
  });
}

module.exports = { registerAskSorlo };
