'use strict';

const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { search, validLocation, verifiedPath, AskSorloDateError } = require('./ask-sorlo-search');
const { planTurn, draftAnswer } = require('./ask-sorlo-models');

const validId = value => typeof value === 'string' && /^[\w-]{1,80}$/.test(value);

function registerAskSorlo(ipcMain) {
  const windows = new WeakMap();

  function reset(state, conversation = null) {
    state.active?.controller.abort();
    Object.assign(state, { active: null, conversation, previous: null });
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

  ipcMain.handle('ask:session', (event, id, previous) => {
    const state = guard(event);
    if (!validId(id)) throw new Error('Invalid conversation.');
    reset(state, id);
    if (typeof previous?.topic === 'string' && previous.topic.length <= 1800 &&
        Array.isArray(previous.paths) && previous.paths.length <= 300) {
      state.previous = { topic: previous.topic, paths: previous.paths.filter(validLocation) };
    }
  });
  // This prototype has no network provider or hosted IPC handlers.
  ipcMain.handle('ask:run', async (event, input) => {
    const state = guard(event);
    if (!state.conversation || state.conversation !== input?.conversation || !validId(input.id) ||
        typeof input.question !== 'string' || !input.question.trim() || input.question.length > 1800 ||
        !input.scope || (input.scope.files != null && (!Array.isArray(input.scope.files) || input.scope.files.length > 300))) {
      throw new Error('Enter a question and use a supported search scope.');
    }
    if (state.active && !state.active.controller.signal.aborted) {
      throw new Error('Stop the running request before starting another.');
    }
    const job = { id: input.id, controller: new AbortController() };
    state.active = job;
    const { signal } = job.controller;
    try {
      const turn = planTurn(input, state.previous);
      if (turn.reply) return { result: null, answer: draftAnswer(turn) };
      const progress = count => {
        if (!signal.aborted && !event.sender.isDestroyed()) event.sender.send('ask:progress', { id: input.id, count });
      };
      const { terms, ...result } = await search(turn.query, turn.scope, input.filters, signal, process.env, progress, turn.previousTerms);
      signal.throwIfAborted();
      const answer = draftAnswer(turn, result);
      result.topic = terms.join(' ');
      if (result.matches.length) {
        const sources = answer.sources.length ? answer.sources : result.matches;
        state.previous = { topic: result.topic, paths: sources.map(source => source.path) };
      }
      return { result, answer, searchedScope: turn.scope };
    } catch (error) {
      if (!(error instanceof AskSorloDateError)) throw error;
      return { result: null, answer: draftAnswer({ reply: error.message }) };
    } finally {
      if (state.active === job) state.active = null;
    }
  });
  ipcMain.handle('ask:stop', (event, id) => {
    const { active } = guard(event);
    if (active?.id === id) active.controller.abort();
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
