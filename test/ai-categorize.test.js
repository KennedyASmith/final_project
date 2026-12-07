'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { resolveCategory, validateCategories } = require('../app/tasks/category-harness');
const { validateDraft } = require('../app/tasks/schema');
const { actionOutputs, inputTypes, outputTypes } = require('../app/tasks/port-types');
const { previewTask, planRule } = require('../app/tasks/engine');

const categories = [{ id: 'mc', label: 'McDonalds' }, { id: 'tb', label: 'Taco Bell' }, { id: 'unknown', label: 'Unknown' }];
const options = () => ({ prompt: 'Figure out which company this receipt belongs to', categories, maxAttempts: 3 });
function draft() {
  return { schemaVersion: 1, name: 'Receipt companies', scope: path.resolve('fixture'), mode: 'shadow', state: 'paused', trigger: { type: 'file-added' },
    nodes: ['trigger', 'action:categorize', 'action:rename'],
    edges: [{ from: 'trigger', to: 'action:categorize', port: 'file' }, { from: 'action:categorize', to: 'action:rename', port: 'category:mc' }],
    rules: [{ id: 'categorize', action: 'ai-categorize', extensions: ['*'], prefix: '', destination: '', ...options() }, { id: 'rename', action: 'rename', extensions: ['*'], prefix: 'Receipt-', destination: '' }] };
}

test('categorization supplies a constrained enum and returns only the selected category', async () => {
  const result = await resolveCategory(async request => {
    assert.deepEqual(request.responseSchema.properties.categoryId.enum, ['mc', 'tb', 'unknown']);
    assert.equal(request.responseSchema.additionalProperties, false);
    assert.equal(request.prompt, options().prompt);
    return { categoryId: 'mc' };
  }, options());
  assert.deepEqual(result, { categoryId: 'mc', label: 'McDonalds', port: 'category:mc', attempts: 1 });
});

test('invalid labels retry, exact configured labels tolerate casing/spacing, and Unknown is explicit', async () => {
  let calls = 0;
  const result = await resolveCategory(async request => {
    calls++;
    if (calls === 1) return 'The company is McDonalds';
    assert.match(request.rejection, /configured category IDs/);
    return '  TACO   BELL  ';
  }, options());
  assert.equal(result.categoryId, 'tb'); assert.equal(calls, 2);
  assert.equal((await resolveCategory(async () => ({ categoryId: 'unknown' }), options())).categoryId, 'unknown');
  calls = 0;
  await assert.rejects(resolveCategory(async () => { calls++; return { categoryId: 'invented' }; }, { ...options(), maxAttempts: 2 }), error => error.code === 'AI_CATEGORY_ATTEMPTS_EXHAUSTED' && error.attempts === 2);
  assert.equal(calls, 2);
});

test('category definitions reject duplicates, malformed IDs, empty labels, and excessive lists', async () => {
  for (const invalid of [[{ id: 'one', label: 'Taco Bell' }, { id: 'two', label: 'taco   bell' }], [{ id: 'bad:id', label: 'Bad' }], [{ id: 'empty', label: ' ' }], Array.from({ length: 21 }, (_, id) => ({ id: String(id), label: String(id) }))]) assert.throws(() => validateCategories(invalid));
  let calls = 0;
  await assert.rejects(resolveCategory(async () => { calls++; }, { ...options(), categories: [] }), /at least one category/);
  assert.equal(calls, 0);
});

test('category branches persist by stable ID when labels change, with file-only contracts', () => {
  const value = draft();
  assert.deepEqual(validateDraft(validateDraft(value)).edges, value.edges);
  assert.deepEqual(actionOutputs(value, 'action:categorize').map(output => output.label), ['McDonalds', 'Taco Bell', 'Unknown']);
  assert.deepEqual(inputTypes(value, 'action:categorize'), ['file']);
  assert.deepEqual(outputTypes(value, 'action:categorize', 'category:mc'), ['file']);
  value.rules[0].categories = categories.map(category => ({ ...category, label: category.id === 'mc' ? 'McDonald’s' : category.label }));
  assert.equal(validateDraft(value).edges[1].port, 'category:mc');
  value.edges[0].port = 'folder'; assert.throws(() => validateDraft(value), /accepts file/);
  value.edges[0].port = 'file'; value.edges[1].port = 'category:other'; assert.throws(() => validateDraft(value), /output port/);
  delete value.edges[1].port; assert.throws(() => validateDraft(value), /output port/);
});

test('empty authoring nodes save, while categorization execution cannot reach file readers', async () => {
  const value = draft(); value.rules[0].categories = []; value.rules[0].prompt = ''; value.edges = value.edges.slice(0, 1);
  assert.doesNotThrow(() => validateDraft(value));
  let reads = 0;
  const reader = new Proxy({}, { get() { reads++; throw new Error('Unexpected read'); } });
  await assert.rejects(previewTask(draft(), [], { reader }), /AI Conditions.*not connected/);
  await assert.rejects(planRule('receipt', draft().rules[0], reader), /AI Conditions.*not connected/);
  assert.equal(reads, 0);
});
