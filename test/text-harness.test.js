'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { apply, resolve } = require('../app/tasks/text-harness');
const { validateDraft } = require('../app/tasks/schema');

test('text harnesses constrain AI-style text without losing Unicode names', () => {
  const input = '  “Résumé”: Q4 / Report?! 🐇\n2026  ';
  assert.equal(apply(input), 'Résumé Q4 Report 2026');
  assert.equal(apply(input, 'alphanumeric'), 'RésuméQ4Report2026');
  assert.equal(apply(input, 'kebab-case'), 'résumé-q4-report-2026');
  assert.equal(apply(input, 'snake-case'), 'résumé_q4_report_2026');
  assert.equal(apply('ＡＢＣ １２３'), 'ABC 123');
});

test('invalid results fail explicitly instead of inventing or truncating a name', () => {
  for (const input of ['', '../?!', 'CON', 'lpt¹', 'a'.repeat(101), '字'.repeat(61)]) assert.throws(() => apply(input));
  assert.throws(() => apply('report', 'unknown'));
  assert.throws(() => apply(null));
});

test('Rename bindings persist harness choices and default older bindings safely', () => {
  const draft = { schemaVersion: 1, name: 'Names', scope: path.resolve('fixture'), mode: 'shadow', state: 'paused', trigger: null,
    nodes: ['action:rename', 'data:ai'], edges: [], dataNodes: [{ id: 'ai', type: 'ai-response', name: 'AI Response', prompt: 'Name this file' }],
    rules: [{ id: 'rename', extensions: ['*'], action: 'rename', destination: '', prefix: '', filenameInput: { nodeId: 'ai', output: 'text', preserveExtension: true } }] };
  assert.equal(validateDraft(draft).rules[0].filenameInput.harness, 'clean-name');
  assert.equal(validateDraft(draft).rules[0].filenameInput.maxAttempts, 3);
  draft.rules[0].filenameInput.harness = 'snake-case';
  assert.equal(validateDraft(validateDraft(draft)).rules[0].filenameInput.harness, 'snake-case');
  draft.rules[0].filenameInput.harness = 'unknown';
  assert.throws(() => validateDraft(draft), /harness/);
  draft.rules[0].filenameInput.harness = 'clean-name';
  draft.rules[0].filenameInput.maxAttempts = 7;
  assert.equal(validateDraft(validateDraft(draft)).rules[0].filenameInput.maxAttempts, 7);
  for (const limit of [0, -1, 101, 1.5, null, '3']) {
    draft.rules[0].filenameInput.maxAttempts = limit;
    assert.throws(() => validateDraft(draft), /attempt limit/);
  }
});

test('bounded harness attempts stop as soon as a candidate passes', async () => {
  const seen = [];
  const result = await resolve(async context => {
    seen.push(context);
    return context.attempt === 1 ? '???' : 'A nice name!';
  }, { maxAttempts: 3 });
  assert.deepEqual(result, { text: 'A nice name', attempts: 2 });
  assert.equal(seen.length, 2);
  assert.match(seen[1].rejection, /letter or number/);
});

test('exhausted attempt limits fail without a fallback value or extra generator call', async () => {
  for (const limit of [1, 3]) {
    let calls = 0;
    await assert.rejects(resolve(async () => { calls++; return 'CON'; }, { maxAttempts: limit }), error => error.code === 'AI_HARNESS_ATTEMPTS_EXHAUSTED' && error.attempts === limit);
    assert.equal(calls, limit);
  }
});

test('invalid attempt settings make no generation calls and provider errors fail immediately', async () => {
  let calls = 0;
  await assert.rejects(resolve(async () => { calls++; }, { maxAttempts: 0 }), /attempt limit/);
  assert.equal(calls, 0);
  await assert.rejects(resolve(async () => { calls++; throw new Error('Provider unavailable'); }, { maxAttempts: 5 }), /Provider unavailable/);
  assert.equal(calls, 1);
});
