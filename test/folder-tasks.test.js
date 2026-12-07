'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { validateDraft } = require('../app/tasks/schema');
const { previewTask } = require('../app/tasks/engine');
const { TaskStore } = require('../app/tasks/store');
const { registerFolderTasks } = require('../app/tasks/ipc');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sorlo-tasks-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const scope = path.join(root, 'Incoming');
  const destination = path.join(root, 'Filed');
  await fs.mkdir(scope); await fs.mkdir(destination);
  const pdf = path.join(scope, 'Résumé.PDF');
  const text = path.join(scope, 'notes.txt');
  await fs.writeFile(pdf, 'sample PDF bytes'); await fs.writeFile(text, 'notes bytes');
  const draft = { schemaVersion: 1, name: 'PDF organizer', scope, rules: [{ id: 'pdf', extensions: ['pdf'], action: 'copy', destination, prefix: '' }], mode: 'shadow', state: 'paused' };
  return { root, scope, destination, pdf, text, draft };
}

test('shadow preview routes first matching rule, skips unmatched files, and leaves fixtures unchanged', async t => {
  const { scope, destination, pdf, text, draft } = await fixture(t);
  const before = await Promise.all([fs.readFile(pdf), fs.readFile(text), fs.readdir(scope), fs.readdir(destination)]);
  draft.rules.push({ id: 'fallback', extensions: ['pdf'], action: 'rename', destination: '', prefix: 'Wrong-' });
  const result = await previewTask(draft, [pdf, text]);
  assert.equal(result.status, 'previewed');
  assert.deepEqual(result.summary, { proposed: 1, skipped: 1, unchanged: 0, conflict: 0, error: 0 });
  assert.equal(result.results[0].destination, path.join(destination, 'Résumé.PDF'));
  assert.equal(result.results[0].ruleId, 'pdf');
  assert.deepEqual(await Promise.all([fs.readFile(pdf), fs.readFile(text), fs.readdir(scope), fs.readdir(destination)]), before);
});

test('preview exposes collisions, unchanged paths, rename prefix, and invalid samples', async t => {
  const { root, scope, destination, pdf, text, draft } = await fixture(t);
  await fs.writeFile(path.join(destination, path.basename(pdf)), 'existing bytes');
  assert.equal((await previewTask(draft, [pdf])).results[0].status, 'conflict');
  assert.equal(await fs.readFile(path.join(destination, path.basename(pdf)), 'utf8'), 'existing bytes');
  draft.rules[0].destination = scope;
  assert.equal((await previewTask(draft, [pdf])).results[0].status, 'unchanged');
  draft.rules = [{ id: 'rename', extensions: ['*'], action: 'rename', destination: '', prefix: 'Reviewed-' }];
  assert.equal((await previewTask(draft, [text])).results[0].destination, path.join(scope, 'Reviewed-notes.txt'));
  draft.rules[0].prefix = '';
  assert.equal((await previewTask(draft, [text])).results[0].status, 'unchanged');
  await fs.mkdir(path.join(scope, 'nested'));
  const outside = path.join(root, 'outside.txt'); await fs.writeFile(outside, 'private');
  const result = await previewTask(draft, [outside, path.join(scope, 'nested'), path.join(scope, 'missing.txt')]);
  assert.equal(result.summary.error, 3);
  await assert.rejects(previewTask(draft, Array(101).fill(text)), /100/);
});

test('linked samples and linked destination ancestors are rejected', async t => {
  const { root, scope, destination, pdf, draft } = await fixture(t);
  const link = path.join(scope, 'alias.pdf');
  const alias = path.join(root, 'destination-alias');
  try { await fs.symlink(pdf, link); await fs.symlink(destination, alias, 'dir'); }
  catch (error) { if (process.platform === 'win32' && ['EPERM', 'EACCES'].includes(error.code)) { t.skip('Symlink privilege unavailable'); return; } throw error; }
  assert.equal((await previewTask(draft, [link])).results[0].status, 'error');
  draft.rules[0].destination = alias;
  assert.equal((await previewTask(draft, [pdf])).results[0].status, 'error');
});

test('schema rejects executable/live fields and unsupported routing while normalizing extensions', async t => {
  const { draft } = await fixture(t);
  for (const patch of [{ mode: 'live' }, { state: 'enabled' }, { script: 'anything' }, { scope: 'relative' }]) assert.throws(() => validateDraft({ ...draft, ...patch }));
  assert.throws(() => validateDraft({ ...draft, rules: [{ ...draft.rules[0], action: 'permanent-delete' }] }));
  assert.throws(() => validateDraft({ ...draft, rules: [{ ...draft.rules[0], prefix: '../' }] }));
  assert.throws(() => validateDraft({ ...draft, rules: [draft.rules[0], draft.rules[0]] }));
  assert.deepEqual(validateDraft({ ...draft, rules: [{ ...draft.rules[0], extensions: ['.PDF', 'pdf'] }] }).rules[0].extensions, ['pdf']);
});

test('engine supports read-only injected metadata and planner adapters without an executor', async t => {
  const { draft, pdf } = await fixture(t);
  let plans = 0;
  const reader = { directory: async input => ({ path: input }), file: async input => ({ path: input }) };
  const result = await previewTask(draft, [pdf], { reader, planner: async () => { plans++; return { status: 'proposed', destination: '/planned/file.pdf', reason: 'Pure plan' }; } });
  assert.equal(plans, 1); assert.equal(result.summary.proposed, 1);
});

test('draft store persists paused versions and serializes optimistic revision checks', async t => {
  const { root, draft } = await fixture(t);
  const filename = path.join(root, 'profile', 'tasks.json');
  const store = new TaskStore(filename);
  assert.deepEqual(await store.list(), []);
  const first = await store.save(draft);
  assert.equal(first.revision, 1); assert.equal(first.mode, 'shadow'); assert.equal(first.state, 'paused');
  const outcomes = await Promise.allSettled([store.save({ ...first, name: 'Updated' }), store.save({ ...first, name: 'Stale' })]);
  assert.equal(outcomes[0].status, 'fulfilled'); assert.equal(outcomes[1].status, 'rejected');
  assert.match(outcomes[1].reason.message, /changed in another window/);
  const [saved] = await new TaskStore(filename).list();
  assert.equal(saved.revision, 2); assert.equal(saved.name, 'Updated');
  assert.equal((await fs.readdir(path.dirname(filename))).length, 1);
});

test('corrupt or unsupported draft stores are never replaced by save', async t => {
  const { root, draft } = await fixture(t);
  const filename = path.join(root, 'tasks.json');
  for (const original of ['{broken', JSON.stringify({ version: 99, tasks: [] })]) {
    await fs.writeFile(filename, original);
    const store = new TaskStore(filename);
    await assert.rejects(store.list(), /corrupt or unsupported/);
    await assert.rejects(store.save(draft), /corrupt or unsupported/);
    assert.equal(await fs.readFile(filename, 'utf8'), original);
  }
});

test('task IPC guards all endpoints and native selections keep samples inside scope', async t => {
  const { root, scope, pdf, draft } = await fixture(t);
  const handlers = new Map();
  let selected = { canceled: false, filePaths: [scope] };
  let dialogCalls = 0;
  registerFolderTasks({ handle: (name, callback) => handlers.set(name, callback) }, { storagePath: path.join(root, 'tasks.json'), dialog: { showOpenDialog: async () => { dialogCalls++; return selected; } }, BrowserWindow: { fromWebContents: () => null } });
  const frame = { url: pathToFileURL(path.join(__dirname, '../app/index.html')).href };
  const sender = { mainFrame: frame, isDestroyed: () => false };
  const call = (name, ...args) => Promise.resolve().then(() => handlers.get('tasks:' + name)({ sender, senderFrame: frame }, ...args));
  for (const [name, handler] of handlers) await assert.rejects(Promise.resolve().then(() => handler({ sender, senderFrame: { ...frame } }, draft, [pdf])), /main file manager/, name);
  assert.equal(dialogCalls, 0);
  assert.equal(await call('pick-folder'), scope);
  selected = { canceled: false, filePaths: [pdf] };
  assert.deepEqual(await call('pick-samples', scope), [pdf]);
  selected = { canceled: true, filePaths: [] };
  assert.equal(await call('pick-samples', scope), null);
  const saved = await call('save', draft);
  assert.equal((await call('list'))[0].id, saved.id);
  assert.equal((await call('preview', saved, [pdf])).summary.proposed, 1);
  selected = { canceled: false, filePaths: [path.join(root, 'tasks.json')] };
  await assert.rejects(call('pick-samples', scope), /directly inside/);
});

test('starting events round-trip in paused drafts with strict scheduling validation and legacy defaults', async t => {
  const { root, draft } = await fixture(t);
  assert.deepEqual(validateDraft(draft).trigger, { type: 'manual' });
  const triggers = [
    ...['manual', 'folder-added', 'file-added', 'file-changed', 'computer-startup'].map(type => ({ type })),
    { type: 'daily', time: '12:00', timeZone: 'America/Chicago' },
    { type: 'interval', minutes: 30 }
  ];
  const store = new TaskStore(path.join(root, 'events.json'));
  for (const trigger of triggers) {
    const saved = await store.save({ ...draft, trigger });
    assert.deepEqual(saved.trigger, trigger);
    assert.equal(saved.state, 'paused');
  }
  assert.deepEqual((await new TaskStore(store.filePath).list()).map(item => item.trigger), triggers);
  for (const trigger of [
    null, { type: 'script' }, { type: 'manual', command: 'run' },
    { type: 'daily', time: '24:00', timeZone: 'America/Chicago' },
    { type: 'daily', time: '12:00', timeZone: 'not-a-zone' },
    { type: 'daily', time: '12:00', timeZone: 'UTC', execute: true },
    ...[0, -1, 1.5, '30', 525601, NaN].map(minutes => ({ type: 'interval', minutes }))
  ]) assert.throws(() => validateDraft({ ...draft, trigger }));
});

test('empty and unfinished toolbox drafts persist without adding implicit nodes or previewing incomplete flows', async t => {
  const { root, draft, pdf } = await fixture(t);
  const store = new TaskStore(path.join(root, 'toolbox.json'));
  const empty = { ...draft, rules: [], trigger: null, nodes: [] };
  const saved = await store.save(empty);
  const reopened = (await new TaskStore(store.filePath).list())[0];
  assert.deepEqual(reopened.nodes, []);
  assert.deepEqual(reopened.rules, []);
  assert.equal(reopened.trigger, null);
  let inspected = false;
  const reader = { directory: async () => { inspected = true; throw new Error('Must not inspect an incomplete flow'); } };
  await assert.rejects(previewTask(reopened, [pdf], { reader }), /Add a starting event/);
  assert.equal(inspected, false);
  const partial = { ...saved, rules: [{ ...draft.rules[0], destination: '' }], nodes: ['action:pdf'] };
  const updated = await store.save(partial);
  assert.deepEqual(updated.nodes, ['action:pdf']);
  assert.equal(updated.rules[0].destination, '');
  assert.equal(updated.trigger, null);
  await assert.rejects(previewTask(updated, [pdf], { reader }), /Add a starting event/);
  assert.throws(() => validateDraft({ ...empty, nodes: ['trigger'] }), /needs an event/);
  assert.throws(() => validateDraft({ ...empty, nodes: ['unknown'] }), /Invalid task nodes/);
  assert.throws(() => validateDraft({ ...empty, nodes: ['route', 'route'] }), /Invalid task nodes/);
  assert.throws(() => validateDraft({ ...partial, nodes: [] }), /needs an action/);
  // Legacy flows retain their original derived graph and manual event semantics.
  const legacy = validateDraft(draft);
  assert.equal(legacy.nodes, undefined);
  assert.equal(legacy.trigger.type, 'manual');
});

test('explicit connections persist with strict scope, port, duplicate, and cycle validation', async t => {
  const { root, draft, pdf } = await fixture(t);
  const nodes = ['trigger', 'route', 'action:pdf'];
  const edges = [{ from: 'trigger', to: 'route' }, { from: 'route', to: 'action:pdf' }];
  const input = { ...draft, trigger: { type: 'manual' }, nodes, edges };
  const store = new TaskStore(path.join(root, 'connected.json'));
  const saved = await store.save(input);
  assert.deepEqual((await new TaskStore(store.filePath).list())[0].edges, edges);
  assert.equal((await previewTask(saved, [pdf])).summary.proposed, 1);
  for (const invalid of [
    [{ from: 'trigger', to: 'missing' }],
    [{ from: 'another-flow/trigger', to: 'route' }],
    [{ from: 'route', to: 'route' }],
    [{ from: 'route', to: 'trigger' }],
    [...edges, edges[0]],
    [...edges, { from: 'action:pdf', to: 'route' }],
    [{ from: 'trigger', to: 'route', script: 'anything' }]
  ]) assert.throws(() => validateDraft({ ...input, edges: invalid }));
  assert.throws(() => validateDraft({ ...input, nodes: [...nodes, 'skip'], edges: [{ from: 'skip', to: 'route' }] }));
  assert.throws(() => validateDraft({ ...draft, edges }));
  // A custom chain is a saved graph, never silently flattened into the old rule model.
  const custom = await store.save({ ...saved, edges: [{ from: 'trigger', to: 'action:pdf' }] });
  let inspected = false;
  await assert.rejects(previewTask(custom, [pdf], { reader: { directory: async () => { inspected = true; } } }), /custom branch layout/);
  assert.equal(inspected, false);
});

test('conditional match and Otherwise actions persist and previews evaluate fallback only after matches', async t => {
  const { root, draft, pdf, text } = await fixture(t);
  const fallback = { id: 'fallback', extensions: ['*'], action: 'rename', destination: '', prefix: 'Other-' };
  const input = {
    ...draft, trigger: { type: 'manual' },
    // Deliberately place fallback first: its semantics must not depend on storage order.
    rules: [fallback, draft.rules[0]],
    nodes: ['trigger', 'route', 'action:pdf', 'action:fallback', 'skip'],
    edges: [
      { from: 'trigger', to: 'route' },
      { from: 'route', to: 'action:pdf', branch: 'match' },
      { from: 'route', to: 'action:fallback', branch: 'otherwise' }
    ]
  };
  const store = new TaskStore(path.join(root, 'outcomes.json'));
  await store.save(input);
  const [saved] = await new TaskStore(store.filePath).list();
  assert.deepEqual(saved.edges, input.edges);
  const result = await previewTask(saved, [pdf, text]);
  assert.equal(result.results[0].ruleId, 'pdf');
  assert.equal(result.results[1].ruleId, 'fallback');
  assert.equal(path.basename(result.results[1].destination), 'Other-notes.txt');
  assert.equal(await fs.readFile(text, 'utf8'), 'notes bytes');
  for (const edges of [
    [...input.edges, { from: 'route', to: 'skip', branch: 'otherwise' }],
    [{ from: 'trigger', to: 'route', branch: 'match' }],
    [{ from: 'route', to: 'action:pdf', branch: 'otherwise' }],
    [{ from: 'route', to: 'skip', branch: 'match' }],
    [{ from: 'route', to: 'action:pdf', branch: 'unknown' }]
  ]) assert.throws(() => validateDraft({ ...input, edges }));
});

test('condition rows save before actions, own predicates, and select only their connected next step', async t => {
  const { root, draft, pdf, text } = await fixture(t);
  const store = new TaskStore(path.join(root, 'condition-rows.json'));
  const empty = await store.save({ ...draft, trigger: { type: 'manual' }, nodes: ['trigger', 'route'], rules: [], conditions: [], edges: [{ from: 'trigger', to: 'route' }] });
  assert.deepEqual((await new TaskStore(store.filePath).list())[0].conditions, []);
  const conditions = [
    { id: 'fallback-condition', type: 'otherwise', extensions: [] },
    { id: 'pdf-condition', type: 'match', extensions: ['pdf'] }
  ];
  const fallback = { id: 'fallback', extensions: ['pdf'], action: 'rename', destination: '', prefix: 'Other-' };
  // Action extension fields are deliberately different: the condition owns routing now.
  const rules = [{ ...draft.rules[0], extensions: ['txt'] }, fallback];
  const input = { ...empty, conditions, rules, nodes: ['trigger', 'route', 'action:pdf', 'action:fallback'], edges: [
    { from: 'trigger', to: 'route' },
    { from: 'route', to: 'action:pdf', conditionId: 'pdf-condition', branch: 'match' },
    { from: 'route', to: 'action:fallback', conditionId: 'fallback-condition', branch: 'otherwise' }
  ] };
  const saved = await store.save(input);
  assert.deepEqual((await new TaskStore(store.filePath).list())[0].conditions, conditions);
  const result = await previewTask(saved, [pdf, text]);
  assert.equal(result.results[0].ruleId, 'pdf');
  assert.equal(result.results[1].ruleId, 'fallback');
  assert.equal(path.basename(result.results[1].destination), 'Other-notes.txt');
  const unfinished = { ...saved, conditions: [{ id: 'unconnected', type: 'match', extensions: ['txt'] }, ...conditions] };
  const pending = await previewTask(unfinished, [text]);
  assert.equal(pending.results[0].status, 'skipped');
  assert.match(pending.results[0].reason, /no next action connected/);
  assert.equal(await fs.readFile(text, 'utf8'), 'notes bytes');
});

test('condition row validation rejects stale ports and invalid predicates; fan-out stays a draft', async t => {
  const { draft, pdf } = await fixture(t);
  const condition = { id: 'is-pdf', type: 'match', extensions: ['pdf'] };
  const input = { ...draft, trigger: { type: 'manual' }, nodes: ['trigger', 'route', 'action:pdf'], conditions: [condition], edges: [
    { from: 'trigger', to: 'route' }, { from: 'route', to: 'action:pdf', conditionId: condition.id, branch: 'match' }
  ] };
  for (const conditions of [
    [condition, condition], [{ ...condition, extensions: [] }], [{ ...condition, extensions: ['../'] }],
    [{ ...condition, type: 'script' }], [{ ...condition, script: 'run' }],
    [{ id: 'a', type: 'otherwise', extensions: [] }, { id: 'b', type: 'otherwise', extensions: [] }]
  ]) assert.throws(() => validateDraft({ ...input, conditions }));
  for (const edge of [
    { from: 'route', to: 'action:pdf', branch: 'match' },
    { from: 'route', to: 'action:pdf', conditionId: 'other-flow-condition', branch: 'match' },
    { from: 'route', to: 'action:pdf', conditionId: condition.id, branch: 'otherwise' },
    { from: 'trigger', to: 'route', conditionId: condition.id, branch: 'match' }
  ]) assert.throws(() => validateDraft({ ...input, edges: [edge] }));
  assert.throws(() => validateDraft({ ...input, edges: undefined }));
  const child = { ...draft.rules[0], id: 'second' };
  const fanout = { ...input, nodes: [...input.nodes, 'action:second'], rules: [...input.rules, child], edges: [...input.edges, { from: 'route', to: 'action:second', conditionId: condition.id, branch: 'match' }] };
  assert.equal(validateDraft(fanout).edges.length, 3);
  let inspected = false;
  await assert.rejects(previewTask(fanout, [pdf], { reader: { directory: async () => { inspected = true; } } }), /one next step per condition/);
  assert.equal(inspected, false);
});

test('Unzip drafts persist file input and extracted-folder connections', async t => {
  const { root, draft } = await fixture(t);
  const unzip = { id: 'unzip', action: 'unzip', extensions: ['zip'], destination: '', prefix: '' };
  const input = { ...draft, trigger: { type: 'file-added' }, rules: [unzip, draft.rules[0]],
    logicNodes: [{ id: 'each', type: 'for-each-file', name: 'Each extracted file', maxItems: 100 }],
    nodes: ['trigger', 'action:unzip', 'logic:each', 'action:pdf'], edges: [
      { from: 'trigger', to: 'action:unzip', port: 'file' },
      { from: 'action:unzip', to: 'logic:each', port: 'folder' },
      { from: 'logic:each', to: 'action:pdf', port: 'body' }
    ] };
  assert.deepEqual(validateDraft(input).edges, input.edges);
  const types = require('../app/tasks/port-types');
  assert.deepEqual(types.inputTypes(input, 'action:unzip'), ['file']);
  assert.deepEqual(types.actionOutputs(input, 'action:unzip'), [{ port: 'folder', label: 'Extracted folder', type: 'folder' }]);
  assert.deepEqual(types.outputTypes(input, 'action:unzip', 'folder'), ['folder']);
  assert.deepEqual(types.outputTypes(input, 'action:unzip'), ['folder']);
  assert.deepEqual(types.outputTypes(input, 'action:unzip', 'file'), []);
  assert.throws(() => validateDraft({ ...input, edges: [{ from: 'trigger', to: 'action:unzip', port: 'folder' }] }), /accepts file/);
  assert.throws(() => validateDraft({ ...input, edges: [{ from: 'action:unzip', to: 'action:pdf', port: 'folder' }] }), /accepts file/);
  const move = { ...draft.rules[0], action: 'move', destination: '' };
  assert.equal(validateDraft({ ...input, rules: [unzip, move], edges: [{ from: 'action:unzip', to: 'action:pdf', port: 'folder', input: 'destination' }] }).edges[0].input, 'destination');
  const store = new TaskStore(path.join(root, 'tasks.json'));
  const saved = await store.save(input);
  const reloaded = (await new TaskStore(path.join(root, 'tasks.json')).list())[0];
  assert.deepEqual(reloaded, saved);
  assert.equal(reloaded.rules[0].action, 'unzip');
});

test('Unzip previews explicitly refuse unresolved extraction before reading files', async t => {
  const { draft, scope } = await fixture(t);
  const archive = path.join(scope, 'Archive.zip'); await fs.writeFile(archive, 'unchanged ZIP fixture');
  draft.rules = [{ id: 'unzip', action: 'unzip', extensions: ['zip'], destination: '', prefix: '' }];
  let read = false;
  const reader = { directory: async () => { read = true; }, file: async () => { read = true; } };
  await assert.rejects(previewTask(draft, [archive], { reader }), /Unzip is a saved draft/);
  await assert.rejects(require('../app/tasks/engine').planRule(archive, draft.rules[0], reader), /extraction is not connected/);
  assert.equal(read, false);
  assert.equal(await fs.readFile(archive, 'utf8'), 'unchanged ZIP fixture');
  await assert.rejects(fs.stat(path.join(scope, 'Archive')), { code: 'ENOENT' });
});

test('Delete persists a file-or-folder terminal action after Unzip', async t => {
  const { root, draft } = await fixture(t);
  const remove = { id: 'delete', action: 'delete', extensions: ['*'], destination: '', prefix: '' };
  const unzip = { id: 'unzip', action: 'unzip', extensions: ['zip'], destination: '', prefix: '' };
  const input = { ...draft, trigger: { type: 'file-added' }, rules: [unzip, remove],
    nodes: ['trigger', 'action:unzip', 'action:delete'], edges: [
      { from: 'trigger', to: 'action:unzip', port: 'file' },
      { from: 'action:unzip', to: 'action:delete', port: 'folder' }
    ] };
  const types = require('../app/tasks/port-types');
  assert.deepEqual(types.inputTypes(input, 'action:delete'), ['file', 'folder']);
  assert.deepEqual(types.outputTypes(input, 'action:delete'), []);
  assert.deepEqual(types.actionOutputs(input, 'action:delete'), []);
  assert.equal(validateDraft({ ...input, edges: [{ from: 'trigger', to: 'action:delete', port: 'file' }] }).edges.length, 1);
  assert.equal(validateDraft({ ...input, edges: [{ from: 'trigger', to: 'action:delete', port: 'folder' }] }).edges.length, 1);
  assert.throws(() => validateDraft({ ...input, edges: [{ from: 'action:delete', to: 'action:unzip' }] }), /terminal action/);
  const store = new TaskStore(path.join(root, 'tasks.json'));
  const saved = await store.save(input);
  assert.deepEqual((await new TaskStore(path.join(root, 'tasks.json')).list())[0], saved);
});

test('Delete drafts cannot delete files through preview or direct planning', async t => {
  const { draft, scope, text } = await fixture(t);
  draft.rules = [{ id: 'delete', action: 'delete', extensions: ['*'], destination: '', prefix: '' }];
  const before = await fs.readdir(scope); const bytes = await fs.readFile(text);
  let inspected = false;
  const reader = { directory: async () => { inspected = true; }, file: async () => { inspected = true; } };
  await assert.rejects(previewTask(draft, [text], { reader }), /Delete is a saved draft/);
  await assert.rejects(require('../app/tasks/engine').planRule(scope, draft.rules[0], reader), /Delete execution is not connected/);
  assert.equal(inspected, false);
  assert.deepEqual(await fs.readdir(scope), before);
  assert.deepEqual(await fs.readFile(text), bytes);
});
