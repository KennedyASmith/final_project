'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { createChatGPTAuth, verifyChatGPTIdentity } = require('../app/ask-sorlo-auth');
const safeStorage = { isEncryptionAvailable: () => true, encryptString: value => Buffer.from([...value].reverse().join('')), decryptString: value => [...value.toString()].reverse().join('') };
async function fixture(t) { const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sorlo-auth-')); t.after(() => fs.rm(root, { force: true, recursive: true })); return path.join(root, 'auth'); }
const reply = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
test('browser OAuth binds state/PKCE/nonce, encrypts tokens, loads account models, refreshes once and signs out', async t => {
  const storagePath = await fixture(t); let authUrl, exchange, refreshing = 0, revoked = false;
  const tokens = { access_token: 'secret-access', refresh_token: 'secret-refresh', id_token: 'id-token', token_type: 'Bearer', expires_in: 3600, scope: 'chatgpt.tokens.use.direct offline_access openid' };
  const auth = createChatGPTAuth({ storagePath, safeStorage,
    openExternal: async value => {
      authUrl = new URL(value); assert.equal(authUrl.origin, 'https://auth.openai.com'); assert.equal(authUrl.searchParams.get('client_id'), 'dynamic_agent_client'); assert.equal(authUrl.searchParams.get('agent_name_hint'), 'Sorlo');
      assert.match(authUrl.searchParams.get('ext_agent_host_id'), /^urn:uuid:/);
      const callback = new URL(authUrl.searchParams.get('redirect_uri'));
      assert.equal(callback.hostname, '127.0.0.1'); assert.equal(callback.pathname, '/auth/callback');
      callback.search = new URLSearchParams({ code: 'one-time-code', state: 'wrong', client_id: 'issued-client' });
      assert.equal((await fetch(callback)).status, 400);
      callback.searchParams.set('state', authUrl.searchParams.get('state'));
      assert.equal((await fetch(callback)).status, 200);
    },
    verifyIdentity: async (token, client, nonce) => { assert.equal(token, 'id-token'); assert.equal(client, 'issued-client'); assert.equal(nonce, authUrl.searchParams.get('nonce')); return { sub: 'person', email: 'person@example.test' }; },
    fetcher: async (url, options) => {
      if (url.endsWith('/oauth/token')) {
        const form = new URLSearchParams(options.body); assert.equal(form.get('client_id'), 'issued-client'); assert.equal(form.get('resource'), 'https://api.openai.com/v1');
        if (form.get('grant_type') === 'authorization_code') { exchange = form; return reply(tokens); }
        refreshing++; assert.equal(form.get('refresh_token'), 'secret-refresh'); return reply({ ...tokens, access_token: 'renewed-access', refresh_token: 'rotated-refresh' });
      }
      if (url.endsWith('/models')) { assert.equal(options.headers.Authorization, 'Bearer secret-access'); return reply({ models: [{ slug: 'gpt-6.2-sol', display_name: 'GPT Sol', visibility: 'list' }, { slug: 'hidden', visibility: 'hide' }] }); }
      if (url.endsWith('openid-configuration')) return reply({ revocation_endpoint: 'https://auth.openai.com/revoke' });
      assert.equal(url, 'https://auth.openai.com/revoke'); assert.equal(new URLSearchParams(options.body).get('token'), 'rotated-refresh'); revoked = true; return new Response('');
    }
  });
  assert.deepEqual(await auth.status(), { connected: false, email: '' });
  assert.deepEqual(await auth.signIn(), { connected: true, email: 'person@example.test' });
  assert.equal(createHash('sha256').update(exchange.get('code_verifier')).digest('base64url'), authUrl.searchParams.get('code_challenge'));
  assert.equal(exchange.get('redirect_uri'), authUrl.searchParams.get('redirect_uri'));
  assert.ok(!(await fs.readFile(storagePath, 'utf8')).includes('secret-access'));
  assert.deepEqual(await auth.models(), [{ id: 'gpt-6.2-sol', name: 'GPT Sol' }]);
  const now = Date.now(); t.mock.method(Date, 'now', () => now + 3600000);
  assert.deepEqual(await Promise.all([auth.accessToken(), auth.accessToken()]), ['renewed-access', 'renewed-access']); assert.equal(refreshing, 1);
  assert.deepEqual(await auth.signOut(), { revoked: true }); assert.equal(revoked, true); assert.equal((await auth.status()).connected, false);
  await assert.rejects(auth.accessToken(), /Sign in/);
});
test('cancelling OAuth stops the listener; lack of plan permission never connects', async t => {
  const storagePath = await fixture(t); let redirect, started;
  const ready = new Promise(resolve => { started = resolve; });
  const auth = createChatGPTAuth({ storagePath, safeStorage, openExternal: async value => { redirect = new URL(value).searchParams.get('redirect_uri'); started(); } });
  const pending = auth.signIn(); await ready; auth.cancel(); await assert.rejects(pending, /cancelled/);
  await assert.rejects(fetch(redirect)); assert.equal((await auth.status()).connected, false);
  const denied = createChatGPTAuth({ storagePath, safeStorage,
    openExternal: async value => { const url = new URL(value), callback = new URL(url.searchParams.get('redirect_uri')); callback.search = new URLSearchParams({ state: url.searchParams.get('state'), code: 'code', client_id: 'issued-client' }); await fetch(callback); },
    verifyIdentity: async () => ({ sub: 'person' }), fetcher: async () => reply({ access_token: 'secret', token_type: 'Bearer', expires_in: 3600, scope: 'openid' }) });
  await assert.rejects(denied.signIn(), /not approved/); assert.equal((await denied.status()).connected, false);
  const unsafe = createChatGPTAuth({ storagePath, safeStorage: { ...safeStorage, isEncryptionAvailable: () => false } });
  await assert.rejects(unsafe.signIn(), /encryption/);
});
test('ID token signature, audience, issuer, expiry and nonce are verified', async () => {
  const { generateKeyPair, exportJWK, SignJWT } = await import('jose');
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = await exportJWK(publicKey); jwk.kid = 'test';
  const fetcher = async url => String(url).endsWith('openid-configuration') ? reply({ issuer: 'https://auth.openai.com', jwks_uri: 'https://auth.openai.com/jwks' }) : reply({ keys: [jwk] });
  const sign = (audience = 'client', nonce = 'nonce', expiry = '5m') => new SignJWT({ nonce }).setProtectedHeader({ alg: 'RS256', kid: 'test' }).setSubject('person').setIssuer('https://auth.openai.com').setAudience(audience).setExpirationTime(expiry).sign(privateKey);
  assert.equal((await verifyChatGPTIdentity(await sign(), 'client', 'nonce', fetcher)).sub, 'person');
  await assert.rejects(verifyChatGPTIdentity(await sign('other'), 'client', 'nonce', fetcher));
  await assert.rejects(verifyChatGPTIdentity(await sign('client', 'wrong'), 'client', 'nonce', fetcher), /identity/);
  await assert.rejects(verifyChatGPTIdentity(await sign('client', 'nonce', '0s'), 'client', 'nonce', fetcher));
  const valid = await sign(), parts = valid.split('.'); parts[2] = 'AAAA';
  await assert.rejects(verifyChatGPTIdentity(parts.join('.'), 'client', 'nonce', fetcher));
});
