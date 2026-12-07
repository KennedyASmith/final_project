'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const ISSUER = 'https://auth.openai.com';
const RESOURCE = 'https://api.openai.com/v1';
const TOKEN = ISSUER + '/api/accounts/oauth/token';

async function verifyChatGPTIdentity(token, clientId, nonce, fetcher = fetch) {
    const { jwtVerify, createRemoteJWKSet, customFetch } = await import('jose');
    const discovery = await fetcher(ISSUER + '/.well-known/openid-configuration', { redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!discovery.ok) throw new Error('Could not verify ChatGPT identity.');
    const metadata = await discovery.json(), jwks = new URL(metadata.jwks_uri);
    if (metadata.issuer !== ISSUER || jwks.origin !== ISSUER) throw new Error('Unexpected ChatGPT identity configuration.');
    const { payload } = await jwtVerify(token, createRemoteJWKSet(jwks, { [customFetch]: fetcher }), { issuer: ISSUER, audience: clientId, algorithms: ['RS256', 'ES256'], requiredClaims: ['exp', 'sub', 'nonce'] });
    if (payload.nonce !== nonce || typeof payload.sub !== 'string') throw new Error('ChatGPT identity verification failed.');
    return payload;
  }

// All tokens stay in the main process, encrypted by the operating system.
function createChatGPTAuth({ storagePath, safeStorage, openExternal, fetcher = fetch, verifyIdentity } = {}) {
  let pending, renewing, mutation = Promise.resolve();
  const serialized = action => { const result = mutation.then(action); mutation = result.catch(() => {}); return result; };
  const encryption = () => Boolean(storagePath && safeStorage?.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.() !== 'basic_text');
  async function read() {
    try { return JSON.parse(safeStorage.decryptString(Buffer.from((await fs.readFile(storagePath, 'utf8')), 'base64'))); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw new Error('ChatGPT connection could not be decrypted. Reconnect in Settings.'); }
  }
  async function save(value) {
    if (!encryption()) throw new Error('OS-backed encryption is required for ChatGPT sign-in.');
    await fs.mkdir(path.dirname(storagePath), { recursive: true });
    const temporary = storagePath + '.' + randomUUID() + '.tmp';
    try { await fs.writeFile(temporary, safeStorage.encryptString(JSON.stringify(value)).toString('base64'), { mode: 0o600, flag: 'wx' }); await fs.rename(temporary, storagePath); }
    finally { await fs.rm(temporary, { force: true }); }
  }
  async function requestToken(parameters, signal) {
    const response = await fetcher(TOKEN, { method: 'POST', redirect: 'error', signal: AbortSignal.any([signal || new AbortController().signal, AbortSignal.timeout(30000)]), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...parameters, resource: RESOURCE }).toString() });
    if (!response.ok) { await response.body?.cancel(); throw new Error('ChatGPT authorization failed (' + response.status + '). Sign in again.'); }
    const data = await response.json();
    if (data.token_type?.toLowerCase() !== 'bearer' || typeof data.access_token !== 'string' || !data.access_token || !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw new Error('ChatGPT returned invalid credentials.');
    return data;
  }
  function cancel() { pending?.abort(); }
  async function signIn() {
    if (pending) throw new Error('A ChatGPT sign-in is already in progress.');
    if (!encryption()) throw new Error('OS-backed encryption is required for ChatGPT sign-in.');
    const controller = new AbortController(); pending = controller;
    let server, timer;
    try {
      const saved = await serialized(async () => { const value = await read(); if (!value.hostId) { value.hostId = 'urn:uuid:' + randomUUID(); await save(value); } return value; });
      const verifier = randomBytes(48).toString('base64url'), state = randomBytes(32).toString('base64url'), nonce = randomBytes(32).toString('base64url');
      let resolveCallback, rejectCallback;
      const callback = new Promise((resolve, reject) => { resolveCallback = resolve; rejectCallback = reject; });
      // A rejection handler is attached before any browser or listener operations.
      void callback.catch(() => {});
      server = http.createServer((request, response) => {
        const url = new URL(request.url, 'http://127.0.0.1');
        response.setHeader('Content-Type', 'text/plain; charset=utf-8'); response.setHeader('Cache-Control', 'no-store'); response.setHeader('Content-Security-Policy', "default-src 'none'");
        if (request.method !== 'GET' || url.pathname !== '/auth/callback' || url.searchParams.get('state') !== state) { response.writeHead(400); response.end('Invalid sign-in callback.'); return; }
        const clientId = url.searchParams.get('client_id') || saved.clientId;
        if (url.searchParams.has('error') || !url.searchParams.get('code') || !clientId || clientId === 'dynamic_agent_client' || (saved.clientId && saved.clientId !== clientId)) { response.writeHead(400); response.end('Sign-in was not completed. Return to Sorlo.'); rejectCallback(new Error('ChatGPT sign-in was cancelled or registration was incomplete.')); return; }
        response.end('Authorization received. Return to Sorlo to finish connecting.');
        resolveCallback({ clientId, code: url.searchParams.get('code') });
      });
      const abort = () => rejectCallback(new Error('ChatGPT sign-in cancelled.'));
      controller.signal.addEventListener('abort', abort, { once: true });
      timer = setTimeout(() => controller.abort(), 180000);
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
      controller.signal.throwIfAborted();
      const redirectUri = 'http://127.0.0.1:' + server.address().port + '/auth/callback';
      const parameters = { client_id: saved.clientId || 'dynamic_agent_client', ext_agent_host_id: saved.hostId, response_type: 'code', redirect_uri: redirectUri, scope: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct', resource: RESOURCE, state, nonce, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') };
      if (!saved.clientId) parameters.agent_name_hint = 'Sorlo';
      if (saved.tokens?.id_token) parameters.id_token_hint = saved.tokens.id_token;
      await openExternal(ISSUER + '/api/accounts/authorize?' + new URLSearchParams(parameters));
      const received = await callback;
      server.close(); server.closeAllConnections();
      await serialized(async () => { const current = await read(); await save({ ...current, clientId: received.clientId }); });
      const tokens = await requestToken({ grant_type: 'authorization_code', client_id: received.clientId, code: received.code, code_verifier: verifier, redirect_uri: redirectUri }, controller.signal);
      const identity = await (verifyIdentity || ((token, clientId, nonce) => verifyChatGPTIdentity(token, clientId, nonce, fetcher)))(tokens.id_token, received.clientId, nonce);
      if (saved.subject && saved.subject !== identity.sub) throw new Error('ChatGPT returned a different account. Sign out before changing accounts.');
      if (!tokens.scope?.split(' ').includes('chatgpt.tokens.use.direct')) throw new Error('ChatGPT plan usage was not approved. Reconnect and approve access.');
      controller.signal.throwIfAborted();
      await serialized(() => save({ hostId: saved.hostId, clientId: received.clientId, subject: identity.sub, email: typeof identity.email === 'string' ? identity.email : '', tokens, expires: Date.now() + tokens.expires_in * 1000 }));
      return status();
    } finally { clearTimeout(timer); server?.close(); server?.closeAllConnections(); if (pending === controller) pending = null; }
  }
  async function status() {
    if (!encryption()) return { connected: false, email: '' };
    const value = await read(); return { connected: Boolean(value.tokens?.access_token), email: value.email || '' };
  }
  async function accessToken() {
    if (renewing) return renewing;
    renewing = serialized(async () => {
      const saved = await read();
      if (!saved.tokens?.access_token) throw new Error('Sign in with ChatGPT in Settings first.');
      if (saved.expires > Date.now() + 60000) return saved.tokens.access_token;
      if (!saved.tokens.refresh_token) throw new Error('ChatGPT session expired. Sign in again.');
      const tokens = await requestToken({ grant_type: 'refresh_token', client_id: saved.clientId, refresh_token: saved.tokens.refresh_token });
      if (tokens.scope && !tokens.scope.split(' ').includes('chatgpt.tokens.use.direct')) throw new Error('ChatGPT plan access was removed. Reconnect in Settings.');
      await save({ ...saved, tokens: { ...saved.tokens, ...tokens }, expires: Date.now() + tokens.expires_in * 1000 }); return tokens.access_token;
    });
    try { return await renewing; } finally { renewing = null; }
  }
  async function signOut() {
    cancel();
    return serialized(async () => {
      const saved = await read(); let revoked = !saved.tokens?.refresh_token;
      try {
        if (!revoked) {
          const discovery = await fetcher(ISSUER + '/.well-known/openid-configuration', { redirect: 'error', signal: AbortSignal.timeout(15000) });
          const metadata = await discovery.json(), endpoint = new URL(metadata.revocation_endpoint);
          if (endpoint.origin !== ISSUER) throw new Error('Invalid revocation endpoint.');
          const response = await fetcher(endpoint.href, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: saved.tokens.refresh_token, token_type_hint: 'refresh_token', client_id: saved.clientId }).toString() });
          revoked = response.ok; await response.body?.cancel();
        }
      } catch { /* Local disconnect must still work offline. */ }
      await save({ hostId: saved.hostId, clientId: saved.clientId, subject: saved.subject });
      return { revoked };
    });
  }
  async function models() {
    const token = await accessToken();
    const response = await fetcher(RESOURCE + '/models', { headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(20000) });
    if (!response.ok) { await response.body?.cancel(); throw new Error('Could not load models available to your ChatGPT account.'); }
    const data = await response.json();
    return (data.models || []).filter(model => model.visibility === 'list' && typeof model.slug === 'string').map(model => ({ id: model.slug, name: model.display_name || model.slug }));
  }
  return { signIn, cancel, signOut, status, accessToken, models };
}
module.exports = { createChatGPTAuth, verifyChatGPTIdentity };
