'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createStore, defaults, normalize, key } = require('../app/settings-preferences');
function storage(entries = {}) {
  const values = new Map(Object.entries(entries));
  return { getItem: name => values.get(name) ?? null, setItem: (name, value) => values.set(name, value) };
}

test('settings migrate existing layout/width and preserve safe defaults for corrupt values', () => {
  const values = storage({ 'morrow.layoutMode': 'compact-list', 'morrow.detailsWidth': '410' });
  assert.equal(createStore(values).get().layoutMode, 'compact-list');
  assert.equal(createStore(values).get().detailsWidth, 410);
  values.setItem(key, '{broken'); assert.deepEqual(createStore(values).get(), defaults);
  assert.deepEqual(normalize({ previewEnabled: 'yes', aiMaxAttempts: -1, aiRecursive: true, unknown: true }), { ...defaults, aiRecursive: true });
});

test('preference writes merge the latest other-window values and notify once', () => {
  const values = storage(); let events = 0;
  const first = createStore(values, () => events++), second = createStore(values);
  first.update({ previewEnabled: false });
  second.update({ aiMaxAttempts: 7 });
  first.update({ aiMode: 'headings' });
  assert.equal(first.get().previewEnabled, false); assert.equal(first.get().aiMaxAttempts, 7);
  assert.equal(first.get().aiMode, 'headings'); assert.equal(events, 2);
  first.update({ aiMode: 'headings' }); assert.equal(events, 2);
  second.refresh(); assert.equal(second.get().aiMode, 'headings');
});

test('invalid controls and failed writes never update the active preferences', () => {
  const values = storage(); let notifications = 0;
  const prefs = createStore(values, () => notifications++);
  for (const patch of [{ aiMaxAttempts: 101 }, { detailsWidth: 239 }, { previewEnabled: 'true' }, { aiMode: 'remote' }, { aiTypes: '../secret' }, { apiKey: 'not-a-setting' }]) assert.throws(() => prefs.update(patch));
  values.setItem = () => { throw new Error('Storage full'); };
  assert.throws(() => prefs.update({ saveChatHistory: false }), /Storage full/);
  assert.deepEqual(prefs.get(), defaults); assert.equal(notifications, 0);
});

test('resetting one section retains unrelated settings and does not mutate caller snapshots', () => {
  const prefs = createStore(storage()); prefs.update({ layoutMode: 'tree', aiMaxAttempts: 12, saveChatHistory: false });
  const snapshot = prefs.get(); snapshot.aiMaxAttempts = 1;
  prefs.update({ layoutMode: defaults.layoutMode });
  assert.equal(prefs.get().aiMaxAttempts, 12); assert.equal(prefs.get().saveChatHistory, false);
  assert.equal(prefs.get().layoutMode, defaults.layoutMode);
});

test('Ollama provider and namespaced model preferences are independent of hosted choices', () => {
  const prefs = createStore(storage());
  prefs.update({ aiModel: 'ollama', aiOllamaModelName: 'library/local-model:latest', aiModelName: 'gpt-6.2-sol' });
  assert.equal(prefs.get().aiOllamaModelName, 'library/local-model:latest');
  prefs.update({ aiModel: 'openai' }); assert.equal(prefs.get().aiModelName, 'gpt-6.2-sol');
  assert.equal(prefs.get().aiOllamaModelName, 'library/local-model:latest');
  assert.throws(() => prefs.update({ aiOllamaModelName: 'https://external.example/model' }));
});
