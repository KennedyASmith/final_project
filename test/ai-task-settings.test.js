'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { validateDraft } = require('../app/tasks/schema');
const { previewTask } = require('../app/tasks/engine');

function draft() {
  return { schemaVersion: 1, name: 'AI settings', scope: path.resolve('fixture'), mode: 'shadow', state: 'paused', trigger: null,
    nodes: ['data:first', 'data:second', 'action:ai'], edges: [],
    dataNodes: [{ id: 'first', type: 'ai-response', name: 'First', prompt: 'Name this file', permissions: { read: true, write: false } }, { id: 'second', type: 'ai-response', name: 'Second', prompt: 'Name this file' }],
    rules: [{ id: 'ai', action: 'ai-action', extensions: ['*'], destination: '', prefix: '', prompt: 'Organize these files', permissions: { read: false, write: true } }] };
}

test('AI permissions persist per node with defaults denying unspecified access', () => {
  const saved = validateDraft(validateDraft(draft()));
  assert.deepEqual(saved.dataNodes[0].permissions, { read: true, write: false });
  assert.deepEqual(saved.dataNodes[1].permissions, { read: false, write: false });
  assert.deepEqual(saved.rules[0].permissions, { read: false, write: true });
  assert.equal(saved.rules[0].prompt, 'Organize these files');
});

test('AI permission and prompt schemas reject malformed or unknown settings', () => {
  for (const permissions of [null, true, { read: 'yes', write: false }, { read: true }, { read: true, write: true, execute: true }]) {
    const value = draft(); value.dataNodes[0].permissions = permissions;
    assert.throws(() => validateDraft(value));
    const action = draft(); action.rules[0].permissions = permissions;
    assert.throws(() => validateDraft(action));
  }
  const value = draft(); value.rules[0].prompt = 'x'.repeat(4001); assert.throws(() => validateDraft(value), /prompt/);
});

test('AI Actions cannot reach readers or planners before execution is implemented', async () => {
  let calls = 0;
  const reader = new Proxy({}, { get() { calls++; throw new Error('Unexpected reader access'); } });
  await assert.rejects(previewTask(draft(), [], { reader, planner() { calls++; } }), /AI Action.*not connected/);
  assert.equal(calls, 0);
});
