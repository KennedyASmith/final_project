'use strict';

const fs = require('node:fs');
const path = require('node:path');

const FORMAT_VERSION = 1;
const MAX_FAVORITES = 1000;

function normalizeFavorite(value) {
  if (typeof value !== 'string' || !value || value.length > 32767 || value.includes('\0')) {
    throw new Error('Invalid favorite path.');
  }
  return path.resolve(value);
}

function decodeFavorites(value) {
  if (!value || value.version !== FORMAT_VERSION || !Array.isArray(value.favorites)) {
    throw new Error('The Sorlo Favorites file has an unsupported format.');
  }
  const favorites = [];
  for (const item of value.favorites) {
    const candidate = typeof item === 'string' ? item : item?.path;
    try {
      const normalized = normalizeFavorite(candidate);
      if (!favorites.includes(normalized)) favorites.push(normalized);
    } catch { /* Ignore malformed individual references without losing valid ones. */ }
    if (favorites.length >= MAX_FAVORITES) break;
  }
  return favorites;
}

async function describeFavorite(location) {
  const name = path.basename(location) || location;
  try {
    const stat = await fs.promises.lstat(location);
    const extension = path.extname(name).slice(1).toLocaleUpperCase();
    return {
      path: location,
      name,
      isDirectory: stat.isDirectory(),
      isSymlink: stat.isSymbolicLink(),
      kind: stat.isDirectory() ? 'Folder' : extension || 'File',
      available: true
    };
  } catch {
    return { path: location, name, isDirectory: false, isSymlink: false, kind: 'Unavailable', available: false };
  }
}

class FavoritesStore {
  constructor(filePath) {
    if (typeof filePath !== 'string' || !filePath) throw new Error('A favorites storage path is required.');
    this.filePath = filePath;
    this.loaded = false;
    this.loading = null;
    this.favorites = [];
    this.pending = Promise.resolve();
  }

  async load() {
    if (this.loaded) return this.list();
    if (!this.loading) {
      this.loading = (async () => {
        try {
          const document = JSON.parse(await fs.promises.readFile(this.filePath, 'utf8'));
          this.favorites = decodeFavorites(document);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          this.favorites = [];
        }
        this.loaded = true;
      })().finally(() => { this.loading = null; });
    }
    await this.loading;
    return this.list();
  }

  list() {
    return this.favorites.slice();
  }

  async details() {
    await this.load();
    const details = new Array(this.favorites.length);
    let next = 0;
    async function worker() {
      while (true) {
        const index = next++;
        if (index >= details.length) return;
        details[index] = await describeFavorite(this.favorites[index]);
      }
    }
    await Promise.all(Array.from({ length: Math.min(16, details.length) }, worker.bind(this)));
    return details;
  }

  async set(location, favorite) {
    const normalized = normalizeFavorite(location);
    if (typeof favorite !== 'boolean') throw new Error('Favorite state must be true or false.');
    return this.#enqueue(async () => {
      await this.load();
      const exists = this.favorites.includes(normalized);
      let next = this.list();
      if (favorite && !exists) {
        if (this.favorites.length >= MAX_FAVORITES) throw new Error(`Sorlo Favorites is limited to ${MAX_FAVORITES} items.`);
        next.push(normalized);
      } else if (!favorite && exists) {
        next = this.favorites.filter(item => item !== normalized);
      }
      if (exists !== favorite) {
        await this.#write(next);
        this.favorites = next;
      }
      return this.list();
    });
  }

  async reorder(location, target, after = false) {
    const sourcePath = normalizeFavorite(location);
    const targetPath = normalizeFavorite(target);
    if (typeof after !== 'boolean') throw new Error('Favorite placement must be true or false.');
    return this.#enqueue(async () => {
      await this.load();
      if (!this.favorites.includes(sourcePath) || !this.favorites.includes(targetPath)) {
        throw new Error('A favorite was removed. Refresh and try again.');
      }
      if (sourcePath === targetPath) return this.list();
      const next = this.favorites.filter(item => item !== sourcePath);
      next.splice(next.indexOf(targetPath) + Number(after), 0, sourcePath);
      if (next.some((item, index) => item !== this.favorites[index])) {
        await this.#write(next);
        this.favorites = next;
      }
      return this.list();
    });
  }

  async import(paths) {
    if (!Array.isArray(paths)) throw new Error('Favorites import must be a list of paths.');
    return this.#enqueue(async () => {
      await this.load();
      const next = this.list();
      let changed = false;
      for (const value of paths) {
        let normalized;
        try { normalized = normalizeFavorite(value); } catch { continue; }
        if (!next.includes(normalized)) {
          if (next.length >= MAX_FAVORITES) break;
          next.push(normalized);
          changed = true;
        }
      }
      if (changed) {
        await this.#write(next);
        this.favorites = next;
      }
      return this.list();
    });
  }

  #enqueue(operation) {
    const result = this.pending.then(operation, operation);
    this.pending = result.catch(() => {});
    return result;
  }

  async #write(favorites) {
    const directory = path.dirname(this.filePath);
    const temporary = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    const document = `${JSON.stringify({ version: FORMAT_VERSION, favorites: favorites.map(item => ({ path: item })) }, null, 2)}\n`;
    await fs.promises.mkdir(directory, { recursive: true });
    try {
      await fs.promises.writeFile(temporary, document, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      await fs.promises.rename(temporary, this.filePath);
    } catch (error) {
      try { await fs.promises.unlink(temporary); } catch { /* Nothing to clean up. */ }
      throw error;
    }
  }
}

function registerFavoritesHandlers(ipcMain, storagePath) {
  const store = new FavoritesStore(storagePath);
  ipcMain.handle('fm:favorites-list', () => store.pending.then(() => store.load()));
  ipcMain.handle('fm:favorites-details', () => store.pending.then(() => store.details()));
  ipcMain.handle('fm:favorites-set', (_event, location, favorite) => store.set(location, favorite));
  ipcMain.handle('fm:favorites-reorder', (_event, location, target, after) => store.reorder(location, target, after));
  ipcMain.handle('fm:favorites-import', (_event, paths) => store.import(paths));
  return store;
}

module.exports = { FavoritesStore, decodeFavorites, describeFavorite, normalizeFavorite, registerFavoritesHandlers };
