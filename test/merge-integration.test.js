'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('preload preserves provider and task contracts alongside explorer summary and search APIs', async () => {
  const exposed = {}, calls = [];
  const ipcRenderer = { invoke: async (...args) => { calls.push(args); }, on() {}, removeListener() {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/preload.js'), 'utf8'), {
    require: name => { assert.equal(name, 'electron'); return { contextBridge: { exposeInMainWorld: (name, api) => { exposed[name] = api; } }, ipcRenderer }; },
    process: { isMainFrame: true },
    localStorage: { getItem: key => ({ 'sorlo.local-model': 'fixture:1b', 'sorlo.summary-style': 'brief' })[key] }
  });
  await exposed.askSorlo.settings();
  await exposed.askSorlo.session('conversation', { history: [] });
  await exposed.askSorlo.configure({ provider: 'ollama' });
  await exposed.folderTasks.runAI({ node: 'example' });
  await exposed.filemeadow.localSummary('/fixture/note.txt');
  await exposed.filemeadow.searchFolder('/fixture', 'note', true);
  await exposed.filemeadow.reorderFavorite('/fixture/a', '/fixture/b', true);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['ask:settings'], ['ask:session', 'conversation', { history: [] }],
    ['ask:configure', { provider: 'ollama' }], ['ask:task-model', { node: 'example' }],
    ['fm:local-summary', '/fixture/note.txt', { model: 'fixture:1b', style: 'brief' }],
    ['fm:search-folder', '/fixture', 'note', true], ['fm:favorites-reorder', '/fixture/a', '/fixture/b', true]
  ]);
});
