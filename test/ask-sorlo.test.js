'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { search } = require('../app/ask-sorlo-search');
const { summarizeFile } = require('../app/ask-sorlo-models');
const { registerAskSorlo } = require('../app/ask-sorlo-ipc');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sorlo-chat-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const lecture = path.join(root, 'class_04.md');
  const homework = path.join(root, 'homework_3.txt');
  const old = path.join(root, 'old.txt');
  const unknown = path.join(root, 'archive.xyz');
  await fs.writeFile(lecture, '# Hypothesis testing\nCompare the p-value to the significance level.');
  await fs.writeFile(homework, 'Reject the null hypothesis at the 5% significance level.');
  await fs.writeFile(old, '# Hypothesis testing');
  await fs.utimes(old, new Date('2026-08-02T12:00:00Z'), new Date('2026-08-02T12:00:00Z'));
  await fs.writeFile(unknown, 'Unrecognized format.');
  return { root, lecture, homework, old, unknown };
}

test('AskSorlo respects scope and dates and separates heading, body and unchecked results', async t => {
  const { root, lecture, homework, old, unknown } = await fixture(t);
  const signal = new AbortController().signal;
  const question = 'Find files about "hypothesis testing"';
  const original = await fs.readFile(lecture);
  const scoped = await search(question, { folder: root }, { from: '2026-09-01' }, signal);
  assert.deepEqual(scoped.matches.map(match => match.path), [homework, lecture]);
  assert.deepEqual(scoped.matches.map(match => match.confidence), [false, true]);
  assert.equal(scoped.matches[1].excerpts[0].key, 'hypothesis testing');
  assert.match(scoped.matches[1].excerpts[0].text, /Compare the p-value/);
  assert(scoped.unchecked.some(file => file.path === unknown));
  assert(!scoped.checked.some(file => file.path === old));
  const headings = await search(question + ' as a header', { files: [homework, lecture] }, {}, signal);
  assert.deepEqual(headings.matches.map(match => match.path), [lecture]);
  const names = await search('Find homework_3', { files: [homework, lecture] }, { mode: 'names' }, signal);
  assert.deepEqual(names.matches.map(match => match.path), [homework]);
  assert.deepEqual(await fs.readFile(lecture), original);
  if (process.platform !== 'win32') {
    const alias = path.join(root, 'alias.md');
    await fs.symlink(lecture, alias);
    const result = await search(question, { files: [alias] }, {}, signal);
    assert.equal(result.matches.length, 0);
    assert.equal(result.unchecked.length, 1);
  }
  await assert.rejects(search(question, { folder: root }, {}, AbortSignal.abort()), { name: 'AbortError' });
});

test('AskSorlo gates hosted requests to a conversation and sends only the reviewed evidence', async t => {
  const { root, lecture } = await fixture(t);
  const handlers = new Map();
  const requests = [];
  const ipcMain = { handle: (channel, callback) => handlers.set(channel, callback) };
  const fakeFetch = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    if (url.endsWith('/api/show')) return Response.json({ model_info: { 'general.architecture': 'llama' }, modelfile: 'FROM /models/sha256-fixture' });
    if (url.endsWith('/api/chat')) return Response.json({ message: { content: 'Check the p-value [1].' } });
    return Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'Compare the p-value [1].' }] }] });
  };
  registerAskSorlo(ipcMain, root, { SORLO_LOCAL_MODEL: 'fixture', SORLO_HOSTED_MODEL: 'fixture-hosted', OPENAI_API_KEY: 'dummy-test-key' }, fakeFetch);
  const frame = { url: pathToFileURL(path.join(__dirname, '../app/index.html')).href };
  const sender = Object.assign(new EventEmitter(), { mainFrame: frame, isDestroyed: () => false, send() {} });
  const call = (name, ...args) => Promise.resolve().then(() => handlers.get('ask:' + name)({ sender, senderFrame: frame }, ...args));
  const question = 'Explain hypothesis testing';
  const run = (conversation, id) => call('run', { conversation, id, question, scope: { files: [lecture] }, filters: {} });
  await call('session', 'first');
  const local = await run('first', 'one');
  assert.equal(local.answer.label, 'Local model');
  assert.equal(requests.length, 2);
  assert(requests.every(request => request.url.startsWith('http://127.0.0.1:')));
  await assert.rejects(call('run-hosted', 'one', 'invalid', 'always'), /Review the hosted request again/);
  let preview = await call('preview-hosted', 'one');
  await assert.rejects(call('run-hosted', 'one', preview.token, 'existing'), /needs your permission/);
  assert.equal(requests.length, 2);
  preview = await call('preview-hosted', 'one');
  const answer = await call('run-hosted', 'one', preview.token, 'conversation');
  assert.match(answer.label, /Hosted/);
  assert.equal((await call('settings')).permission, 'conversation');
  const dispatched = requests.at(-1).body;
  assert.equal(dispatched.store, false);
  assert.deepEqual(JSON.parse(dispatched.input).evidence[0].excerpts[0], {
    text: preview.sources[0].excerpts[0].text, location: preview.sources[0].excerpts[0].location
  });
  assert(!dispatched.input.includes(root));
  await call('session', 'second');
  assert.equal((await call('settings')).permission, null);
  await assert.rejects(call('run-hosted', 'one', preview.token, 'existing'), /request has ended/);
  await run('second', 'two');
  preview = await call('preview-hosted', 'two');
  await call('run-hosted', 'two', preview.token, 'always');
  await call('session', 'third');
  assert.equal((await call('settings')).permission, 'always');
  await call('revoke');
  assert.equal((await call('settings')).permission, null);
  assert.deepEqual(await call('sources-status', [lecture, path.join(root, 'gone.txt')]), ['available', 'missing']);
  await assert.rejects(Promise.resolve().then(() => handlers.get('ask:settings')({ sender, senderFrame: { ...frame } })), /main file manager/);
  sender.emit('destroyed');
});

test('fuller file summary sends only bounded selected text to the local model and reports partial coverage', async (t) => {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sorlo-summary-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const location = path.join(root, 'Workshop.txt');
  await fs.writeFile(location, 'Workshop agenda\n' + '資料'.repeat(1000) + '\nRSVP by Friday.\n' + '資料'.repeat(1000) + '\nSend slides to Mira.');
  const signal = new AbortController().signal;
  const env = { SORLO_LOCAL_MODEL: 'fixture' };
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push(url);
    if (url.endsWith('/api/show')) {
      return { ok: true, json: async () => ({ model_info: { 'general.architecture': 'fixture' }, modelfile: 'FROM /models/sha256-fixture' }) };
    }
    const body = JSON.parse(options.body);
    const input = JSON.parse(body.messages[1].content);
    const excerpts = input.evidence.map(source => source.excerpts[0].text);
    assert.match(excerpts[0], /Workshop agenda/);
    assert.match(excerpts[1], /RSVP by Friday/);
    assert.match(excerpts[2], /Send slides to Mira/);
    assert.ok(excerpts.reduce((bytes, excerpt) => bytes + Buffer.byteLength(excerpt), 0) <= 6000);
    assert.ok(excerpts.every(excerpt => !excerpt.includes('�')));
    assert.equal(input.evidence[0].name, 'Workshop.txt');
    assert.equal(body.format.type, 'object');
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({
      overview: 'Workshop planning.', keyPoints: ['Agenda [1]', 'Slides [3]', 'Invalid [9]'], actions: ['RSVP by Friday [2]']
    }) } }) };
  };
  const summary = await summarizeFile(location, signal, env, fetcher);
  assert.equal(summary.partial, true);
  assert.deepEqual(summary.evidence.map(excerpt => excerpt.id), [1, 2, 3]);
  assert.match(summary.text, /Overview\nWorkshop planning/);
  assert.match(summary.text, /Deadlines and next steps\n• RSVP by Friday \[2\]/);
  assert.doesNotMatch(summary.text, /\[9\]/);
  assert.deepEqual(calls, ['http://127.0.0.1:11434/api/show', 'http://127.0.0.1:11434/api/chat']);
  const brief = await summarizeFile(location, signal, env, async (url, options) => {
    assert.equal(JSON.parse(options.body).model, 'preferred:1b');
    return fetcher(url, options);
  }, { model: 'preferred:1b', style: 'brief' });
  assert.equal(brief.text, 'Overview\nWorkshop planning.');
  assert.match((await summarizeFile(location, signal, {}, fetcher)).reason, /not configured/);
  assert.match((await summarizeFile(location, signal, env, async () => { throw new Error('offline'); })).reason, /could not generate/);
});
