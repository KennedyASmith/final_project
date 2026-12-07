'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
function createCredentials({ storagePath, safeStorage, env = process.env } = {}) {
  function location(provider) { if (!['openai', 'claude'].includes(provider)) throw new Error('Choose OpenAI or Claude.'); return storagePath && (provider === 'openai' ? storagePath : storagePath + '.claude'); }
  async function stored(provider) { try { return JSON.parse(await fs.readFile(location(provider), 'utf8')); } catch { return null; } }
  function encryptionAvailable() { return Boolean(safeStorage?.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.() !== 'basic_text'); }
  return {
    async key(provider = 'openai') {
      location(provider);
      const data = storagePath && await stored(provider);
      if (data?.encryptedKey && encryptionAvailable()) { try { return safeStorage.decryptString(Buffer.from(data.encryptedKey, 'base64')); } catch { /* Environment fallback remains available. */ } }
      return env[provider === 'claude' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY']?.trim() || null;
    },
    async configure({ apiKey, clear = false, provider = 'openai' } = {}) {
      const destination = location(provider);
      if (!storagePath) throw new Error('Secure credential storage is unavailable. Set the provider API key environment variable before starting Sorlo.');
      if (clear) { await fs.rm(destination, { force: true }); return; }
      if (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.length > 512 || /[\x00-\x20\x7f]/.test(apiKey.trim())) throw new Error('Enter a valid API key.');
      if (!encryptionAvailable()) throw new Error('OS-backed encryption is unavailable. Set the provider API key environment variable before starting Sorlo instead.');
      const data = JSON.stringify({ encryptedKey: safeStorage.encryptString(apiKey.trim()).toString('base64') });
      await fs.mkdir(path.dirname(storagePath), { recursive: true });
      const temporary = destination + '.' + randomUUID() + '.tmp';
      try {
        await fs.writeFile(temporary, data, { mode: 0o600, flag: 'wx' });
        await fs.rename(temporary, destination);
      } finally { await fs.rm(temporary, { force: true }); }
    }
  };
}
module.exports = { createCredentials };
