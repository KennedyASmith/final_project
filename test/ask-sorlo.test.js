'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { search, parseQuery, AskSorloDateError } = require('../app/ask-sorlo-search');
const { summarizeFile } = require('../app/ask-sorlo-models');
const { registerAskSorlo } = require('../app/ask-sorlo-ipc');

test('mixed attachments search selected folders and files without the ambient folder', async t => {
  const { root } = await fixture(t);
  const first = path.join(root, 'first'), second = path.join(root, 'second'), nested = path.join(first, 'nested');
  await fs.mkdir(first); await fs.mkdir(second); await fs.mkdir(nested);
  const firstFile = path.join(first, 'receipt-first.txt'), secondFile = path.join(second, 'receipt-second.txt'), nestedFile = path.join(nested, 'receipt-nested.txt'), loose = path.join(root, 'receipt-selected.txt'), outside = path.join(root, 'receipt-not-selected.txt');
  for (const location of [firstFile, secondFile, nestedFile, loose, outside]) await fs.writeFile(location, 'receipt');
  const result = await search('Find receipt', { files: [loose, firstFile], folders: [first, first, second], recursive: false }, { mode: 'names' }, new AbortController().signal);
  assert.deepEqual(new Set(result.checked.map(item => item.path)), new Set([loose, firstFile, secondFile]));
  assert.equal(result.checked.length, 3);
  assert.ok(!result.checked.some(item => item.path === outside || item.path === nestedFile));
  const recursive = await search('Find receipt', { folders: [first, nested], recursive: true }, { mode: 'names' }, new AbortController().signal);
  assert.deepEqual(new Set(recursive.checked.map(item => item.path)), new Set([firstFile, nestedFile]));
  assert.equal(recursive.checked.length, 2);
});

test('folder attachments skip links and report missing roots without broadening scope', async t => {
  const { root } = await fixture(t);
  const selected = path.join(root, 'selected'), outside = path.join(root, 'outside');
  await fs.mkdir(selected); await fs.mkdir(outside);
  const receipt = path.join(selected, 'receipt.txt'), excluded = path.join(outside, 'receipt-outside.txt');
  await fs.writeFile(receipt, 'receipt'); await fs.writeFile(excluded, 'private receipt');
  let linked = false;
  try { await fs.symlink(outside, path.join(selected, 'linked'), process.platform === 'win32' ? 'junction' : 'dir'); linked = true; }
  catch (error) { if (!['EPERM', 'EACCES'].includes(error.code)) throw error; t.diagnostic('Link creation not permitted; unavailable-root assertions still run.'); }
  const result = await search('Find receipt', { folders: [selected, path.join(root, 'missing')], recursive: true }, { mode: 'names' }, new AbortController().signal);
  assert.deepEqual(result.checked.map(item => item.path), [receipt]);
  assert.ok(result.unchecked.some(item => item.path.endsWith('missing')));
  if (linked) assert.ok(result.unchecked.some(item => item.reason === 'Link skipped.'));
});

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
