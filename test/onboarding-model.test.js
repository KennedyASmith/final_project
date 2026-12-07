'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createStore, defaults } = require('../app/settings-preferences');

// Exercise the shared inline controls and their backend calls without application windows.
function harness() {
  let document;
  class Element {
    constructor(tag) { this.dataset = {}; this.tagName = tag; this.children = []; this.listeners = {}; this.value = ''; this.classList = { add() {}, remove() {} }; }
    append(...nodes) { for (const node of nodes) { if (node.parent) node.parent.children = node.parent.children.filter(item => item !== node); node.parent = this; this.children.push(node); } }
    replaceChildren(...nodes) { for (const node of this.children) node.parent = null; this.children = []; this.append(...nodes); }
    setAttribute(name, value) { this[name] = value; }
    addEventListener(name, fn) { (this.listeners[name] ||= new Set()).add(fn); }
    removeEventListener(name, fn) { this.listeners[name]?.delete(fn); }
    async fire(name) { for (const fn of this.listeners[name] || []) await fn({}); }
    contains(node) { return node === this || this.children.some(child => child.contains(node)); }
    get isConnected() { return this === document.body || Boolean(this.parent?.isConnected); }
    querySelectorAll(selector) {
      const nodes = this.children.flatMap(child => [child, ...child.querySelectorAll('*')]);
      return selector === '*' ? nodes : selector === '[data-settings-category]' ? nodes.filter(child => child.dataset.settingsCategory) : nodes.filter(child => child.tagName === 'input' && child.type === 'password');
    }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() { document.activeElement = this; }
    checkValidity() { return true; }
  }
  const walk = node => [node, ...node.children.flatMap(walk)];
  document = { body: new Element('body'), createElement: tag => new Element(tag), addEventListener() {}, getElementById: id => walk(document.body).find(node => node.id === id) };
  const trigger = new Element('button'); trigger.id = 'open-settings'; document.body.append(trigger);
  const bank = new Element('div'); bank.id = 'settings-extra-controls';
  const appearance = new Element('fieldset'); appearance.dataset.settingsCategory = 'appearance'; appearance.textContent = 'Theme Font Contrast';
  const theme = new Element('select'); theme.id = 'theme-select'; theme.value = 'dark'; appearance.append(theme);
  bank.append(appearance); document.body.append(bank);
  const events = new Element('window'), window = { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events) };
  const saved = new Map();
  window.sorloSettings = { ...createStore({ getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value) }, () => { void events.fire('sorlo-settings-change'); }), defaults };
  const calls = [];
  window.askSorlo = {
    settings: async () => ({ providers: { openai: { configured: false, model: 'default' }, claude: { configured: false, model: 'default' }, chatgpt: { connected: true } } }),
    models: async provider => { calls.push(['models', provider]); return [{ id: 'fixture:1b', name: 'Fixture' }]; },
    configure: async value => { calls.push(['configure', value]); },
    cancelSignIn: async () => { calls.push(['cancel']); }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/settings-ui.js'), 'utf8'), { window, document, URLSearchParams, location: { search: '' } });
  const host = new Element('div'); document.body.append(host);
  const unmount = window.sorloSettingsUI.mountChatModel(host);
  return { window, document, host, unmount, calls, find: id => document.getElementById(id), button: text => walk(host).find(node => node.tagName === 'button' && node.textContent === text), all: () => walk(document.body) };
}

test('compact inline dropdown saves models and exposes connection setup only when requested', async () => {
  const h = harness();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(h.find('setup-chat-model'));
  assert.ok(!h.find('setup-openai-api-key'));
  const choose = async (provider, model) => {
    const select = h.find('setup-chat-model'); select.focus(); select.value = JSON.stringify([provider, model]);
    await select.fire('change');
    await new Promise(resolve => setImmediate(resolve));
  };
  await choose('openai', null);
  const key = h.find('setup-openai-api-key'); key.value = 'fixture-secret';
  await h.button('Connect API key').fire('click');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(key.value, '');
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls.find(call => call[0] === 'configure'))), ['configure', { provider: 'openai', apiKey: 'fixture-secret' }]);
  await choose('ollama', null);
  assert.ok(h.calls.some(call => call[0] === 'models' && call[1] === 'ollama'));
  assert.ok(!h.find('setup-openai-api-key'));
  await h.button('Refresh models').fire('click');
  await new Promise(resolve => setImmediate(resolve));
  await choose('ollama', 'fixture:1b');
  assert.equal(h.window.sorloSettings.get().aiModel, 'ollama');
  assert.equal(h.window.sorloSettings.get().aiOllamaModelName, 'fixture:1b');
  assert.equal(h.document.activeElement, h.find('setup-chat-model'));
  assert.ok(!h.button('Refresh models'));
  await choose('openai', null);
  const unsavedKey = h.find('setup-openai-api-key'); unsavedKey.value = 'unsaved-fixture-secret';
  h.unmount();
  assert.equal(unsavedKey.value, '');
  assert.equal(h.host.children.length, 0);
  assert.deepEqual(h.calls.at(-1), ['cancel']);
  assert.equal(h.window.sorloSettings.get().aiOllamaModelName, 'fixture:1b');
});

test('Settings moves the original display controls between categories without losing values or handlers', async () => {
  const h = harness(), theme = h.find('theme-select');
  let changed = 0; theme.addEventListener('change', () => { changed++; });
  await h.find('open-settings').fire('click');
  const category = name => h.all().find(node => node.tagName === 'button' && node.textContent === name);
  await category('Appearance').fire('click');
  assert.equal(h.find('theme-select'), theme);
  assert.ok(!h.find('settings-extra-controls').contains(theme));
  theme.value = 'cloud'; await theme.fire('change');
  await category('View').fire('click');
  assert.ok(h.find('settings-extra-controls').contains(theme));
  await category('Appearance').fire('click');
  assert.equal(h.find('theme-select').value, 'cloud');
  assert.equal(changed, 1);
  assert.equal(h.all().filter(node => node.id === 'theme-select').length, 1);
  h.unmount();
});
