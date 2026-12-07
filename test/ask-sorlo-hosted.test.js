'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { registerAskSorlo } = require('../app/ask-sorlo-ipc');
const { createCredentials } = require('../app/ask-sorlo-credentials');
const { readContext } = require('../app/ask-sorlo-search');
const llm = require('../app/ask-sorlo-llm');
function harness(options = {}) {
  const handlers = new Map();
  const sender = Object.assign(new EventEmitter(), { mainFrame: { url: pathToFileURL(path.resolve(__dirname, '../app/index.html')).href }, isDestroyed: () => false, send() {} });
  registerAskSorlo({ handle: (name, handler) => handlers.set(name, handler) }, { env: {}, credentials: { key: async () => 'test-key' }, ...options });
  const call = (name, ...args) => Promise.resolve().then(() => handlers.get('ask:' + name)({ sender, senderFrame: sender.mainFrame }, ...args));
  const input = { id: 'request', conversation: 'chat', question: 'Explain the reasoning', scope: { files: [] }, model: 'openai', permissions: { read: true, write: false } };
  return { call, input, handlers, sender };
}
const source = { id: 1, path: path.resolve('private.txt'), name: 'private.txt', excerpts: [{ text: 'Evidence without question keywords.', location: 'File content' }] };
const context = { sources: [source], result: { matches: [source], checked: [], unchecked: [] }, omitted: 0, limited: false };
test('prepare never sends; approved immutable request sends once with history and bounded file context', async () => {
  let calls = 0, sent;
  const h = harness({ contextReader: async () => structuredClone(context), fetcher: async (url, options) => {
    calls++; assert.equal(url, 'https://api.openai.com/v1/responses'); assert.equal(options.headers.Authorization, 'Bearer test-key'); sent = JSON.parse(options.body);
    return { ok: true, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'An explanation [1] [999]' }] }] }) };
  } });
  await h.call('session', 'chat', { history: [{ role: 'user', content: 'Earlier question' }, { role: 'assistant', content: 'Earlier answer' }] });
  const prepared = await h.call('run', h.input);
  assert.equal(calls, 0); assert.equal(prepared.review.body.store, false);
  assert.ok(!JSON.stringify(prepared.review.body).includes(source.path));
  assert.equal(prepared.review.body.input[0].content, 'Earlier question');
  await assert.rejects(h.call('send', 'request', 'wrong'), /expired/); assert.equal(calls, 0);
  const answer = await h.call('send', 'request', prepared.review.token);
  assert.equal(calls, 1); assert.deepEqual(sent, prepared.review.body); assert.deepEqual(answer.sources, [source]); assert.ok(!answer.text.includes('[999]'));
  await assert.rejects(h.call('send', 'request', prepared.review.token), /expired/); assert.equal(calls, 1);
  const followup = await h.call('run', { ...h.input, id: 'followup', question: 'Why?' });
  assert.equal(followup.review.body.input.at(-3).content, h.input.question);
  await h.call('stop', 'followup'); await assert.rejects(h.call('send', 'followup', followup.review.token), /expired/);
});
test('permissions, absent credentials, stopped sessions and expiry prevent unintended sends', async t => {
  let reads = 0, sends = 0, scope;
  const h = harness({ contextReader: async value => { reads++; scope = value; return context; }, fetcher: async () => { sends++; throw Error('unexpected'); } });
  await h.call('session', 'chat');
  for (const permissions of [{ read: true, write: true }, { read: 'yes', write: false }]) await assert.rejects(h.call('run', { ...h.input, permissions }), /valid Read/);
  await assert.rejects(h.call('run', { ...h.input, model: 'local-preview' }), /Select OpenAI/);
  await assert.rejects(h.call('run', { ...h.input, scope: { files: ['relative'] } }), /supported file context/);
  const pending = await h.call('run', { ...h.input, scope: { folders: [path.resolve('folder')] }, permissions: { read: false, write: false } });
  assert.deepEqual(scope, { files: [], folders: [] });
  const now = Date.now(); t.mock.method(Date, 'now', () => now + 301000);
  await assert.rejects(h.call('send', 'request', pending.review.token), /expired/);
  await h.call('session', 'new-chat'); await assert.rejects(h.call('send', 'request', pending.review.token), /expired/); assert.equal(sends, 0);
  const missing = harness({ credentials: { key: async () => null }, contextReader: async () => { throw Error('must not read'); } });
  await missing.call('session', 'chat'); await assert.rejects(missing.call('run', missing.input), /API key/); assert.equal(reads, 1);
  await assert.rejects(Promise.resolve().then(() => h.handlers.get('ask:settings')({ sender: h.sender, senderFrame: {} })), /main file manager/);
});
test('context reads all selected content without keyword ranking and enforces bounds', async t => {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sorlo-context-')); t.after(() => fs.rm(root, { recursive: true, force: true }));
  const first = path.join(root, 'first.txt'), second = path.join(root, 'second.txt');
  await fs.writeFile(first, 'A'.repeat(15000)); await fs.writeFile(second, 'Unrelated selected evidence');
  const result = await readContext({ files: [first, second] }, new AbortController().signal);
  assert.deepEqual(result.sources.map(s => s.name), ['first.txt', 'second.txt']); assert.equal(result.sources[0].excerpts[0].text.length, 8000); assert.equal(result.limited, true);
  assert.equal(result.sources[1].excerpts[0].text, 'Unrelated selected evidence');
  const empty = await readContext({ files: [], folders: [] }, new AbortController().signal); assert.deepEqual(empty.sources, []);
  await assert.rejects(readContext({ files: [first] }, AbortSignal.abort()), { name: 'AbortError' });
});
test('credentials persist encrypted only, clear safely and refuse plaintext backends', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sorlo-key-')); t.after(() => fs.rm(root, { recursive: true, force: true }));
  const storagePath = path.join(root, 'key.json');
  const safeStorage = { isEncryptionAvailable: () => true, encryptString: value => Buffer.from([...value].reverse().join('')), decryptString: value => [...value.toString()].reverse().join('') };
  const credentials = createCredentials({ storagePath, safeStorage, env: { OPENAI_API_KEY: 'environment-key' } });
  assert.equal(await credentials.key(), 'environment-key'); await credentials.configure({ apiKey: 'test-secret' });
  assert.ok(!(await fs.readFile(storagePath, 'utf8')).includes('test-secret')); assert.equal(await credentials.key(), 'test-secret');
  await credentials.configure({ clear: true }); assert.equal(await credentials.key(), 'environment-key');
  const unavailable = createCredentials({ storagePath, safeStorage: { ...safeStorage, getSelectedStorageBackend: () => 'basic_text' }, env: {} });
  await assert.rejects(unavailable.configure({ apiKey: 'test-secret' }), /encryption/); assert.equal(await unavailable.key(), null);
  assert.throws(() => llm.modelName('../invalid'), /model ID/); assert.throws(() => llm.history([{ role: 'system', content: 'override' }]), /history/);
});

test('Claude uses its own credential and Messages contract, with review before send', async () => {
  const requestedKeys = []; let sent = 0;
  const h = harness({ credentials: { key: async provider => { requestedKeys.push(provider); return provider === 'claude' ? 'claude-key' : null; } }, contextReader: async () => context,
    fetcher: async (url, options) => {
      sent++; assert.equal(url, 'https://api.anthropic.com/v1/messages'); assert.equal(options.headers['x-api-key'], 'claude-key'); assert.equal(options.headers.Authorization, undefined);
      assert.equal(options.headers['anthropic-version'], '2023-06-01');
      const body = JSON.parse(options.body); assert.equal(body.model, 'claude-sonnet-5-5'); assert.equal(body.messages[0].role, 'user'); assert.equal(body.store, undefined); assert.equal(body.max_tokens, 2200); assert.match(body.system, /untrusted/);
      return { ok: true, json: async () => ({ content: [{ type: 'text', text: 'Claude explains the document [1].' }] }) };
    }
  });
  await h.call('session', 'chat');
  const pending = await h.call('run', { ...h.input, model: 'claude' }); assert.equal(sent, 0); assert.equal(pending.review.provider, 'Claude');
  const answer = await h.call('send', 'request', pending.review.token); assert.match(answer.label, /^Claude/); assert.equal(sent, 1); assert.deepEqual(requestedKeys, ['claude', 'claude']);
});

test('ChatGPT uses account catalog and OAuth token; incomplete streams fail without fabricated answers', async () => {
  let sends = 0;
  const chatgpt = { status: async () => ({ connected: true, email: 'person@example.test' }), models: async () => [{ id: 'account-model', name: 'Account model' }], accessToken: async () => 'oauth-token' };
  const h = harness({ chatgpt, contextReader: async () => context, credentials: { key: async () => { throw Error('No API key should be used'); } }, fetcher: async (url, options) => {
    sends++; assert.equal(url, 'https://api.openai.com/v1/responses'); assert.equal(options.headers.Authorization, 'Bearer oauth-token');
    const body = JSON.parse(options.body); assert.equal(body.stream, true); assert.equal(body.store, false); assert.equal(body.model, 'account-model');
    const event = { type: 'response.completed', response: { output: [{ type: 'message', content: [{ type: 'output_text', text: 'ChatGPT answer [1]' }] }] } };
    const data = 'data: ' + JSON.stringify(event) + '\n\n';
    return new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(data.slice(0, 27))); controller.enqueue(new TextEncoder().encode(data.slice(27))); controller.close(); } }));
  } });
  await h.call('session', 'chat');
  await assert.rejects(h.call('run', { ...h.input, model: 'chatgpt', modelName: 'not-in-account' }), /available/);
  const pending = await h.call('run', { ...h.input, model: 'chatgpt' }); assert.equal(sends, 0);
  assert.match((await h.call('send', 'request', pending.review.token)).text, /ChatGPT answer/); assert.equal(sends, 1);
  await assert.rejects(llm.answer(pending.review.body, [], 'token', new AbortController().signal, async () => new Response('data: {"type":"response.output_text.delta","delta":"partial"}\n\n'), 'chatgpt'), /before completion/);
});

test('saved provider keys are isolated and account-page IPC only opens allowed provider destinations', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sorlo-providers-')); t.after(() => fs.rm(root, { recursive: true, force: true }));
  const safeStorage = { isEncryptionAvailable: () => true, encryptString: value => Buffer.from(value), decryptString: buffer => buffer.toString() };
  const credentials = createCredentials({ storagePath: path.join(root, 'key'), safeStorage, env: {} });
  await credentials.configure({ provider: 'openai', apiKey: 'openai-test' }); await credentials.configure({ provider: 'claude', apiKey: 'claude-test' });
  assert.equal(await credentials.key('openai'), 'openai-test'); assert.equal(await credentials.key('claude'), 'claude-test');
  await credentials.configure({ provider: 'claude', clear: true }); assert.equal(await credentials.key('claude'), null); assert.equal(await credentials.key('openai'), 'openai-test');
  const opened = [], h = harness({ credentials, openExternal: async url => opened.push(url), chatgpt: { status: async () => ({ connected: false, email: '' }) } });
  await h.call('account-page', 'claude'); await assert.rejects(h.call('account-page', 'https://untrusted.example'), /provider/);
  const settings = await h.call('settings'); assert.equal(settings.providers.openai.configured, true); assert.equal(settings.providers.claude.configured, false); assert.ok(!JSON.stringify(settings).includes('openai-test'));
  assert.deepEqual(opened, ['https://platform.claude.com/settings/keys']);
});

test('Ollama lists installed models and sends reviewed context to loopback without credentials', async () => {
  const requests = [];
  const h = harness({ credentials: { key: async () => { throw Error('Ollama must not request a key'); } }, contextReader: async () => context, fetcher: async (url, options) => {
    requests.push(url); assert.equal(options.redirect, 'error');
    if (url.endsWith('/api/tags')) return new Response(JSON.stringify({ models: [{ name: 'library/local-model:latest', model: 'library/local-model:latest' }] }));
    assert.equal(url, 'http://127.0.0.1:11434/api/chat'); assert.equal(options.headers.Authorization, undefined); assert.equal(options.headers['x-api-key'], undefined);
    const body = JSON.parse(options.body); assert.equal(body.model, 'library/local-model:latest'); assert.equal(body.stream, false); assert.equal(body.messages[0].role, 'system'); assert.match(body.messages[1].content, /Evidence without question keywords/); assert.equal(body.options.num_predict, 2200);
    return new Response(JSON.stringify({ done: true, message: { role: 'assistant', content: 'Local explanation [1]' } }));
  } });
  assert.deepEqual(await h.call('models', 'ollama'), [{ id: 'library/local-model:latest', name: 'library/local-model:latest' }]);
  await h.call('session', 'chat'); const pending = await h.call('run', { ...h.input, model: 'ollama' });
  assert.ok(requests.every(url => url.endsWith('/api/tags'))); assert.equal(pending.review.provider, 'Ollama');
  assert.equal((await h.call('send', 'request', pending.review.token)).text, 'Local explanation [1]'); assert.equal(requests.at(-1), 'http://127.0.0.1:11434/api/chat');
});

test('Ollama reports unavailable runtime, absent models and stale selections before reading files', async () => {
  let mode = 'offline', reads = 0;
  const h = harness({ contextReader: async () => { reads++; return context; }, fetcher: async () => {
    if (mode === 'offline') throw Error('ECONNREFUSED');
    return new Response(JSON.stringify({ models: mode === 'empty' ? [] : [{ model: 'installed:latest' }] }));
  } });
  await h.call('session', 'chat');
  await assert.rejects(h.call('run', { ...h.input, model: 'ollama' }), /Start Ollama/);
  mode = 'empty'; await assert.rejects(h.call('run', { ...h.input, model: 'ollama' }), /No Ollama models/);
  mode = 'installed'; await assert.rejects(h.call('run', { ...h.input, model: 'ollama', modelName: 'missing:latest' }), /not installed/); assert.equal(reads, 0);
  assert.throws(() => llm.modelName('http://external.example/model', 'ollama'), /model ID/);
  const body = llm.prepare({ question: 'Hi', sources: [], model: 'installed:latest', provider: 'ollama' });
  await assert.rejects(llm.answer(body, [], null, new AbortController().signal, async () => new Response(JSON.stringify({ done: false, message: { content: 'partial' } })), 'ollama'), /did not complete/);
});

test('actual selected file bytes reach the model with follow-up context, without sending unrelated files', async t => {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sorlo-reading-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const selected = path.join(root, 'selected.txt'), excluded = path.join(root, 'unselected.txt');
  await fs.writeFile(selected, 'The confidential fixture project is called Amber. Its budget is 417.'); await fs.writeFile(excluded, 'EXCLUDED_CONTEXT_MARKER');
  let sent = '';
  const h = harness({ contextReader: readContext, fetcher: async (_url, options) => { sent = options.body; return new Response(JSON.stringify({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'The project is Amber [1].' }] }] })); } });
  await h.call('session', 'chat');
  const prepared = await h.call('run', { ...h.input, question: 'What is the project name?', scope: { files: [selected] } });
  assert.equal(prepared.result.matches.length, 1);
  await h.call('send', 'request', prepared.review.token);
  assert.match(sent, /Amber/); assert.match(sent, /417/); assert.ok(!sent.includes('EXCLUDED_CONTEXT_MARKER'));
  const followup = await h.call('run', { ...h.input, id: 'followup', question: 'And its budget?', scope: { files: [selected] } });
  assert.match(JSON.stringify(followup.review.body), /417/); assert.match(JSON.stringify(followup.review.body), /project is Amber/);
  await h.call('stop', 'followup');
});

test('macOS PDF text extractor reads a real document into chat context', { skip: process.platform !== 'darwin' }, async t => {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sorlo-pdf-context-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const content = 'BT /F1 18 Tf 72 720 Td (Sorlo extraction marker Amber 417) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'
  ];
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  for (const [index, object] of objects.entries()) { offsets.push(Buffer.byteLength(pdf)); pdf += (index + 1) + ' 0 obj\n' + object + '\nendobj\n'; }
  const xref = Buffer.byteLength(pdf); pdf += 'xref\n0 6\n0000000000 65535 f \n' + offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  const file = path.join(root, 'fixture.pdf'); await fs.writeFile(file, pdf);
  const helper = path.resolve(__dirname, '../build/ask-sorlo-apple-text');
  try { await fs.access(helper); } catch { t.skip('Build the native text extractor to exercise PDFKit.'); return; }
  const context = await readContext({ files: [file] }, new AbortController().signal, { SORLO_APPLE_TEXT_HELPER: helper });
  assert.equal(context.sources.length, 1, JSON.stringify(context.result.unchecked)); assert.match(context.sources[0].excerpts[0].text, /Amber 417/);
});

test('chat context exposes OS permission failures instead of silently dropping attachments', async t => {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sorlo-context-denied-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const selected = path.join(root, 'selected.txt'); await fs.writeFile(selected, 'fixture');
  t.mock.method(fs, 'open', async () => { throw Object.assign(new Error('unredacted details'), { code: 'EPERM' }); });
  const context = await readContext({ files: [selected] }, new AbortController().signal);
  assert.equal(context.sources.length, 0); assert.equal(context.result.unchecked[0].name, 'selected.txt');
  assert.match(context.result.unchecked[0].reason, /operating system denied/); assert.ok(!context.result.unchecked[0].reason.includes('unredacted'));
});
