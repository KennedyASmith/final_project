'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ports = require('../app/tasks/port-types');
const { validateDraft } = require('../app/tasks/schema');
const { previewTask } = require('../app/tasks/engine');

function draft(edges = []) {
  return { schemaVersion: 1, name: 'Typed flow', scope: path.resolve('fixture'), mode: 'shadow', state: 'paused', trigger: { type: 'file-added' },
    nodes: ['trigger', 'action:rename', 'action:ai', 'logic:files', 'logic:repeat'], edges,
    logicNodes: [{ id: 'files', type: 'for-each-file', name: 'For each file', maxItems: 100 }, { id: 'repeat', type: 'repeat', name: 'Repeat', count: 2 }],
    rules: [{ id: 'rename', action: 'rename', extensions: ['*'], destination: '', prefix: '' }, { id: 'ai', action: 'ai-action', extensions: ['*'], destination: '', prefix: '', prompt: '' }] };
}

test('File Added saves distinct file and folder branches, and loop body emits files', () => {
  const value = draft([{ from: 'trigger', to: 'action:rename', port: 'file' }, { from: 'trigger', to: 'logic:files', port: 'folder' }, { from: 'logic:files', to: 'action:ai', port: 'body' }]);
  assert.deepEqual(ports.eventOutputs(value.trigger).map(output => output.type), ['file', 'folder']);
  assert.deepEqual(validateDraft(validateDraft(value)).edges, value.edges);
  assert.deepEqual(ports.outputTypes(value, 'logic:files', 'body'), ['file']);
  assert.deepEqual(ports.outputTypes(value, 'logic:files', 'done'), ['folder']);
});

test('file-only and folder-only contracts reject mismatches at save and insertion boundaries', () => {
  for (const edge of [{ from: 'trigger', to: 'logic:files', port: 'file' }, { from: 'trigger', to: 'action:rename', port: 'folder' }, { from: 'logic:files', to: 'logic:repeat', port: 'missing' }]) assert.throws(() => validateDraft(draft([edge])));
  assert.match(ports.connectionIssue(draft(), { from: 'trigger', to: 'logic:files', port: 'file' }), /accepts folder/);
  const value = draft(); value.nodes.push('route'); value.conditions = [];
  value.edges.push({ from: 'trigger', to: 'route', port: 'folder' });
  assert.throws(() => validateDraft(value), /accepts file/);
});

test('types propagate through Repeat and AI Action and check existing downstream edges', () => {
  for (const middle of ['logic:repeat', 'action:ai']) {
    const value = draft([{ from: 'trigger', to: middle, port: 'folder' }, { from: middle, to: 'action:rename', ...(middle.startsWith('logic:') ? { port: 'body' } : {}) }]);
    assert.throws(() => validateDraft(value), /accepts file/);
    const pending = draft(value.edges.slice(1));
    assert.match(ports.connectionIssue(pending, value.edges[0]), /accepts file/);
    value.edges[0].port = 'file';
    assert.doesNotThrow(() => validateDraft(value));
  }
});

test('legacy event edges retain file context, while newly named event ports are validated', () => {
  const value = draft([{ from: 'trigger', to: 'action:rename' }]);
  value.trigger = { type: 'manual' };
  assert.doesNotThrow(() => validateDraft(value));
  value.edges[0].port = 'file'; assert.throws(() => validateDraft(value), /output port/);
  value.edges[0].port = 'folder'; assert.throws(() => validateDraft(value), /accepts file/);
});

function moveDraft() {
  const value = draft();
  value.nodes.push('action:move');
  value.rules.push({ id: 'move', action: 'move', extensions: ['*'], destination: '', prefix: '' });
  value.edges = [{ from: 'trigger', to: 'action:move', port: 'file' }, { from: 'trigger', to: 'action:move', port: 'folder', input: 'destination' }];
  return value;
}

test('Move file accepts separate file and destination-folder connections from one event', () => {
  const value = moveDraft();
  assert.deepEqual(validateDraft(validateDraft(value)).edges, value.edges);
  assert.deepEqual(ports.inputTypes(value, 'action:move'), ['file']);
  assert.deepEqual(ports.inputTypes(value, 'action:move', 'destination'), ['folder']);
  assert.deepEqual(ports.outputTypes(value, 'action:move'), ['file']);
});

test('destination folder bindings reject files, other actions, duplicate sources, and literal conflicts', () => {
  let value = moveDraft(); value.edges[1].port = 'file'; assert.throws(() => validateDraft(value), /accepts folder/);
  value = moveDraft(); value.edges[1].to = 'action:rename'; assert.throws(() => validateDraft(value), /Move file only/);
  value = moveDraft(); value.edges[0].port = 'folder'; assert.throws(() => validateDraft(value), /accepts file/);
  value = moveDraft(); value.edges.push({ from: 'logic:files', to: 'action:move', port: 'done', input: 'destination' }); assert.throws(() => validateDraft(value), /one folder connection/);
  value = moveDraft(); value.rules.at(-1).destination = path.resolve('other-folder'); assert.throws(() => validateDraft(value), /not both/);
});

test('connected destinations stop before reader access while folder resolution is pending', async () => {
  let calls = 0;
  const reader = new Proxy({}, { get() { calls++; throw new Error('Unexpected reader access'); } });
  await assert.rejects(previewTask(moveDraft(), [], { reader }), /Folder input resolution is not connected/);
  assert.equal(calls, 0);
});

function copyDraft() {
  const value = draft();
  value.nodes.push('action:copy');
  value.rules.push({ id: 'copy', action: 'copy', extensions: ['*'], destination: path.resolve('copy-target'), prefix: '' });
  value.edges = [{ from: 'trigger', to: 'action:copy', port: 'file' }, { from: 'action:copy', to: 'action:rename', port: 'original' }, { from: 'action:copy', to: 'action:rename', port: 'copied' }];
  return value;
}

test('Copy persists independent original/copied branches, both typed as files', () => {
  const value = copyDraft();
  assert.deepEqual(ports.actionOutputs(value, 'action:copy').map(output => output.label), ['Original file', 'Copied file']);
  assert.deepEqual(validateDraft(validateDraft(value)).edges, value.edges);
  for (const port of ['original', 'copied']) assert.deepEqual(ports.outputTypes(value, 'action:copy', port), ['file']);
  value.edges[2].to = 'logic:files'; assert.throws(() => validateDraft(value), /accepts folder/);
  value.edges[2].to = 'action:rename'; value.edges[2].port = 'folder'; assert.throws(() => validateDraft(value), /output port/);
});

test('Copy output previews cannot treat copied files as existing source files', async () => {
  let calls = 0;
  const reader = new Proxy({}, { get() { calls++; throw new Error('Unexpected reader access'); } });
  await assert.rejects(previewTask(copyDraft(), [], { reader }), /Original\/copied file resolution is not connected/);
  assert.equal(calls, 0);
});
