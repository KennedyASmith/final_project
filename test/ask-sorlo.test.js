'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { search, parseQuery, AskSorloDateError } = require('../app/ask-sorlo-search');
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
  assert.deepEqual(scoped.matches.map(match => match.path), [lecture]);
  assert.deepEqual(scoped.matches.map(match => match.confidence), [true]);
  assert.equal(scoped.matches[0].excerpts[0].key, 'hypothesis testing');
  assert.match(scoped.matches[0].excerpts[0].text, /Compare the p-value/);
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

test('AskSorlo matches the whole hypothesis testing phrase and can require it in a heading', async t => {
  const { root, lecture, homework } = await fixture(t);
  const body = path.join(root, 'notes.md');
  const separated = path.join(root, 'separated.md');
  const nested = path.join(root, 'substrings.md');
  await fs.writeFile(body, '# Class notes\nWe practiced Hypothesis   Testing in class.');
  await fs.writeFile(separated, '# The hypothesis we are testing');
  await fs.writeFile(nested, '# Pseudohypothesis testing');
  const scope = { files: [lecture, body, separated, nested, homework] };
  const signal = new AbortController().signal;
  const question = 'Which files cover hypothesis testing';
  const anywhere = await search(question, scope, {}, signal);
  assert.deepEqual(anywhere.matches.map(match => match.path), [lecture, body]);
  assert.equal(anywhere.matches[0].excerpts[0].heading, true);
  assert.equal(anywhere.matches[1].excerpts[0].heading, false);
  assert.equal(anywhere.matches[1].excerpts[0].key, 'hypothesis testing');
  for (const headings of [
    await search(question + ' in their headings?', scope, {}, signal),
    await search(question, scope, { mode: 'headings' }, signal)
  ]) assert.deepEqual(headings.matches.map(match => match.path), [lecture]);
  const miss = await search('Explain hypothesis testing', { files: [separated, homework] }, {}, signal);
  assert.deepEqual(miss.matches, []);
  const otherQuoted = await search('Find "significance level"', scope, {}, signal);
  assert.deepEqual(otherQuoted.matches.map(match => match.path), [lecture, homework]);
});

test('AskSorlo treats natural-language month ranges as inclusive and supports added and modified dates', async t => {
  const question = 'Search for all files added between January of 2026 and May 2026';
  const parsed = parseQuery(question);
  assert.equal(parsed.from.getTime(), new Date(2026, 0, 1).getTime());
  assert.equal(parsed.to.getTime(), new Date(2026, 5, 1).getTime());
  assert.equal(parsed.dateOnly, true);
  assert.equal(parsed.dateField, 'added');
  assert.deepEqual(parsed.terms, []);
  assert.throws(() => parseQuery('Find files added between May 2026 and January 2026'), AskSorloDateError);
  assert.throws(() => parseQuery('Find files modified between 2026-02-30 and 2026-05-01'), AskSorloDateError);

  const { root } = await fixture(t);
  const files = [];
  for (const [name, time] of [
    ['before.pdf', new Date(2025, 11, 31, 23, 59)],
    ['first.bin', new Date(2026, 0, 1)],
    ['last.pdf', new Date(2026, 4, 31, 23, 59)],
    ['after.pdf', new Date(2026, 5, 1)]
  ]) {
    const file = path.join(root, name);
    await fs.writeFile(file, 'Date matching should not open or parse this file.');
    await fs.utimes(file, time, time);
    files.push(file);
  }
  const scope = { files };
  const signal = new AbortController().signal;
  const result = await search(question.replace('added', 'modified'), scope, {}, signal);
  assert.deepEqual(result.matches.map(match => match.path), files.slice(1, 3));
  assert(result.matches.every(match => match.excerpts[0].location === 'Modified date'));
  assert.deepEqual(result.unchecked, []);
  const pdfs = await search('Find all PDFs modified from Jan to May 2026', scope, {}, signal);
  assert.deepEqual(pdfs.matches.map(match => match.path), [files[2]]);
  const lastDay = await search('Find files modified between 2026-05-31 and 2026-05-31', scope, {}, signal);
  assert.deepEqual(lastDay.matches.map(match => match.path), [files[2]]);
  const namedDay = await search('Find files modified from May 31, 2026 through May 31st, 2026', scope, {}, signal);
  assert.deepEqual(namedDay.matches.map(match => match.path), [files[2]]);

  const added = path.join(root, 'added.bin');
  await fs.writeFile(added, 'Metadata only');
  const birth = new Date((await fs.stat(added)).birthtimeMs);
  const day = [birth.getFullYear(), birth.getMonth() + 1, birth.getDate()].map(value => String(value).padStart(2, '0')).join('-');
  const newer = new Date(birth.getFullYear() + 2, 0, 1);
  await fs.utimes(added, newer, newer);
  const addedResult = await search('Find files added between ' + day + ' and ' + day, { files: [added] }, {}, signal);
  assert.deepEqual(addedResult.matches.map(match => match.path), [added]);
  assert.match(addedResult.matches[0].excerpts[0].location, /Date added|Creation date/);
});

test('AskSorlo drafts local replies, resolves prior sources, and exposes no hosted IPC', async t => {
  const { root, lecture, homework } = await fixture(t);
  await fs.writeFile(homework, 'In hypothesis testing, reject the null hypothesis at the 5% significance level.');
  const handlers = new Map();
  const ipcMain = { handle: (channel, callback) => handlers.set(channel, callback) };
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network request'); });
  for (const name of ['OPENAI_API_KEY', 'SORLO_HOSTED_MODEL', 'SORLO_LOCAL_MODEL']) {
    const original = process.env[name];
    process.env[name] = 'fixture';
    t.after(() => {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    });
  }
  registerAskSorlo(ipcMain);
  const frame = { url: pathToFileURL(path.join(__dirname, '../app/index.html')).href };
  const sender = Object.assign(new EventEmitter(), { mainFrame: frame, isDestroyed: () => false, send() {} });
  const call = (name, ...args) => Promise.resolve().then(() => handlers.get('ask:' + name)({ sender, senderFrame: frame }, ...args));
  const run = (conversation, id, question, files = [lecture, homework]) =>
    call('run', { conversation, id, question, scope: { files }, filters: {} });
  await call('session', 'first');
  assert.match((await run('first', 'hello', 'Hello!', [])).answer.text, /^Hi!/);
  assert.equal((await run('first', 'clarify', 'Find files about statistics', [])).result, null);
  const local = await run('first', 'one', 'Explain hypothesis testing');
  assert.equal(local.answer.label, 'Local chat preview');
  assert.deepEqual(local.searchedScope, { files: [lecture, homework] });
  assert.deepEqual(local.answer.sources.map(source => source.path), [lecture, homework]);
  assert.match(local.answer.text, /\[1\].*\[2\]/);
  const contextual = await run('first', 'contextual', 'How did we do that in class?');
  assert.equal(contextual.result.topic, 'hypothesis testing');
  assert.deepEqual(contextual.answer.sources.map(source => source.path), [lecture, homework]);
  const denied = await run('first', 'excluded', 'Explain the second one', [lecture]);
  assert.equal(denied.result, null);
  assert.deepEqual(denied.answer.sources, []);
  const followup = await run('first', 'two', 'Explain the second one');
  assert.deepEqual(followup.searchedScope, { files: [homework] });
  assert.deepEqual(followup.result.checked.map(file => file.path), [homework]);
  assert.match(followup.answer.text, /reject the null hypothesis/);
  assert.deepEqual((await run('first', 'filter', 'Which of those were assignments?')).result.matches.map(file => file.path), [homework]);
  await call('session', 'second');
  assert.equal((await run('second', 'one', 'Explain the second one')).result, null);
  await call('session', 'restored', { topic: local.result.topic, paths: [lecture, homework] });
  assert.deepEqual((await run('restored', 'one', 'Explain the second one')).answer.sources.map(source => source.path), [homework]);
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual([...handlers.keys()], ['ask:session', 'ask:run', 'ask:stop', 'ask:sources-status']);
  assert.deepEqual(await call('sources-status', [lecture, path.join(root, 'gone.txt')]), ['available', 'missing']);
  await assert.rejects(Promise.resolve().then(() => handlers.get('ask:session')({ sender, senderFrame: { ...frame } }, 'other')), /main file manager/);
  sender.emit('destroyed');
});
