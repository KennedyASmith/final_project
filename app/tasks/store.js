'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { validateDraft } = require('./schema');

const MAX_TASKS = 100;
const MAX_BYTES = 2 * 1024 * 1024;
class TaskStore {
  constructor(filePath) { this.filePath = filePath; this.pending = Promise.resolve(); }
  async read() {
    let text;
    try {
      const stat = await fs.lstat(this.filePath);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) throw new Error('Invalid task store.');
      text = await fs.readFile(this.filePath, 'utf8');
    } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    try {
      const document = JSON.parse(text);
      if (document.version !== 1 || !Array.isArray(document.tasks) || document.tasks.length > MAX_TASKS) throw new Error('Invalid document.');
      const ids = new Set();
      return document.tasks.map(item => {
        const task = validateDraft(item);
        if (!task.id || !task.revision || !task.updatedAt || ids.has(task.id)) throw new Error('Invalid task record.');
        ids.add(task.id);
        return task;
      });
    } catch { throw new Error('The task draft store is corrupt or unsupported. It has not been replaced.'); }
  }
  list() { return this.pending.then(() => this.read()); }
  save(input) {
    const operation = this.pending.then(async () => {
      const draft = validateDraft(input);
      const tasks = await this.read();
      const index = tasks.findIndex(task => task.id === draft.id);
      if (draft.id && index < 0) throw new Error('This task no longer exists. Reload the task library.');
      if (index >= 0 && tasks[index].revision !== draft.revision) throw new Error('This task changed in another window. Reload before saving.');
      if (!draft.id && draft.revision) throw new Error('A new task cannot have a revision.');
      if (index < 0 && tasks.length >= MAX_TASKS) throw new Error('The task library is limited to 100 drafts.');
      const saved = { ...draft, id: draft.id || randomUUID(), revision: index >= 0 ? tasks[index].revision + 1 : 1, updatedAt: new Date().toISOString() };
      if (index < 0) tasks.push(saved); else tasks[index] = saved;
      const text = JSON.stringify({ version: 1, tasks }, null, 2) + '\n';
      if (Buffer.byteLength(text) > MAX_BYTES) throw new Error('The task library exceeded its storage limit.');
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      const temporary = `${this.filePath}.${randomUUID()}.tmp`;
      try {
        await fs.writeFile(temporary, text, { flag: 'wx', mode: 0o600 });
        await fs.rename(temporary, this.filePath);
      } finally { try { await fs.unlink(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
      return saved;
    });
    this.pending = operation.catch(() => {});
    return operation;
  }
}
module.exports = { TaskStore };
