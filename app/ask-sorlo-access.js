'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function createAccessStore(filePath) {
  let state = null, pending = Promise.resolve();
  async function read() {
    if (state) return state;
    try {
      const data = JSON.parse(await fs.readFile(filePath, 'utf8'));
      if (data.version !== 1 || !Array.isArray(data.allowed)) throw new Error('Ask Sorlo access list is invalid.');
      state = [...new Set(data.allowed.filter(value => typeof value === 'string' && path.isAbsolute(value)).map(value => path.resolve(value)))];
    } catch (error) { if (error.code === 'ENOENT') state = []; else throw error; }
    return state;
  }
  async function write(next) {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const temporary = filePath + '.' + randomUUID() + '.tmp';
    try { await fs.writeFile(temporary, JSON.stringify({ version: 1, allowed: next }, null, 2), { flag: 'wx', mode: 0o600 }); await fs.rename(temporary, filePath); }
    finally { await fs.rm(temporary, { force: true }); }
  }
  function enqueue(fn) { const result = pending.then(fn); pending = result.catch(() => {}); return result; }
  return {
    list: async () => [...await read()],
    set: (paths, allowed) => enqueue(async () => {
      if (!Array.isArray(paths) || paths.length > 500 || paths.some(value => typeof value !== 'string' || !path.isAbsolute(value)) || typeof allowed !== 'boolean') throw new Error('Invalid Ask Sorlo access update.');
      const old = await read(), keys = new Set(old), next = new Set(old);
      for (const item of paths) { const normalized = path.resolve(item); if (allowed) next.add(normalized); else next.delete(normalized); }
      const result = [...next]; if (result.length !== keys.size || result.some(item => !keys.has(item))) { await write(result); state = result; }
      return [...state];
    }),
    authorize: async scope => {
      const allowed = await read();
      const permits = item => allowed.includes(path.resolve(item)) || allowed.some(root => item.startsWith(root + path.sep));
      const files = (scope.files || []).filter(permits), folders = (scope.folders || []).filter(permits);
      const folder = scope.folder && permits(scope.folder) ? scope.folder : undefined;
      return { scope: { files, folders, ...(folder ? { folder } : {}), recursive: Boolean(scope.recursive) }, blocked: (scope.files || []).length + (scope.folders || []).length + Number(Boolean(scope.folder)) - files.length - folders.length - Number(Boolean(folder)) };
    }
  };
}
module.exports = { createAccessStore };
