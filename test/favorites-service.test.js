'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FavoritesStore } = require('../app/favorites-service');

function fixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-favorites-'));
  return { directory, file: path.join(directory, 'favorites.json') };
}

test('favorites persist across store instances without changing the target files', async () => {
  const { directory, file } = fixture();
  const target = path.join(directory, 'Résumé 🗂.txt');
  fs.writeFileSync(target, 'unchanged');
  try {
    const store = new FavoritesStore(file);
    assert.deepEqual(await store.load(), []);
    assert.deepEqual(await store.set(target, true), [target]);
    assert.equal(fs.readFileSync(target, 'utf8'), 'unchanged');

    const reloaded = new FavoritesStore(file);
    assert.deepEqual(await reloaded.load(), [target]);
    assert.deepEqual(await reloaded.set(target, false), []);
    assert.equal(fs.readFileSync(target, 'utf8'), 'unchanged');
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('favorites retain unavailable references and merge a legacy import once', async () => {
  const { directory, file } = fixture();
  const missing = path.join(directory, 'disconnected-volume', 'Report.pdf');
  const second = path.join(directory, 'Folder');
  try {
    const store = new FavoritesStore(file);
    assert.deepEqual(await store.import([missing, missing, '', second]), [missing, second]);
    assert.deepEqual(await store.import([second]), [missing, second]);

    const document = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(document.version, 1);
    assert.deepEqual(document.favorites.map(item => item.path), [missing, second]);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('favorite details distinguish folders, file types, and unavailable references', async () => {
  const { directory, file } = fixture();
  const folder = path.join(directory, 'Folder');
  const image = path.join(directory, 'photo.PNG');
  const missing = path.join(directory, 'missing.txt');
  fs.mkdirSync(folder);
  fs.writeFileSync(image, 'image fixture');
  try {
    const store = new FavoritesStore(file);
    await store.import([folder, image, missing]);
    const details = await store.details();
    assert.deepEqual(details.map(item => ({ name: item.name, isDirectory: item.isDirectory, kind: item.kind, available: item.available })), [
      { name: 'Folder', isDirectory: true, kind: 'Folder', available: true },
      { name: 'photo.PNG', isDirectory: false, kind: 'PNG', available: true },
      { name: 'missing.txt', isDirectory: false, kind: 'Unavailable', available: false }
    ]);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('serialized updates do not lose favorites', async () => {
  const { directory, file } = fixture();
  try {
    const store = new FavoritesStore(file);
    const targets = Array.from({ length: 20 }, (_, index) => path.join(directory, `item-${index}.txt`));
    await Promise.all(targets.map(target => store.set(target, true)));
    assert.deepEqual((await store.load()).sort(), targets.sort());
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('reordering persists relative placement and preserves concurrent additions and removals', async () => {
  const { directory, file } = fixture();
  const [a, b, c, d] = ['Résumé 🗂.txt', 'Folder', 'missing', 'new'].map(name => path.join(directory, name));
  fs.writeFileSync(a, 'unchanged');
  try {
    const store = new FavoritesStore(file);
    await store.import([a, b, c]);
    assert.deepEqual(await store.reorder(c, a, false), [c, a, b]);
    assert.deepEqual(await store.reorder(c, b, true), [a, b, c]);
    await Promise.all([store.set(d, true), store.reorder(c, a, false), store.set(b, false)]);
    assert.deepEqual(await new FavoritesStore(file).load(), [c, a, d]);
    await assert.rejects(store.reorder(b, a), /removed/);
    await assert.rejects(store.reorder(a, d, 'yes'), /placement/);
    assert.deepEqual(await store.reorder(a, a), [c, a, d]);
    assert.equal(fs.readFileSync(a, 'utf8'), 'unchanged');
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('a failed reorder save preserves the previous order', async () => {
  const { directory, file } = fixture();
  try {
    const store = new FavoritesStore(file);
    const a = path.join(directory, 'a'); const b = path.join(directory, 'b');
    await store.import([a, b]);
    fs.unlinkSync(file); fs.mkdirSync(file);
    await assert.rejects(store.reorder(b, a));
    assert.deepEqual(store.list(), [a, b]);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('a corrupt favorites file is reported instead of silently overwritten', async () => {
  const { directory, file } = fixture();
  try {
    fs.writeFileSync(file, '{not-json');
    await assert.rejects(new FavoritesStore(file).load(), SyntaxError);
    assert.equal(fs.readFileSync(file, 'utf8'), '{not-json');
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('a failed save leaves the in-memory favorites unchanged', async () => {
  const { directory } = fixture();
  const storageDirectory = path.join(directory, 'storage');
  const file = path.join(storageDirectory, 'favorites.json');
  fs.mkdirSync(storageDirectory);
  try {
    const store = new FavoritesStore(file);
    assert.deepEqual(await store.load(), []);
    fs.rmdirSync(storageDirectory);
    fs.writeFileSync(storageDirectory, 'blocks directory creation');
    await assert.rejects(store.set(path.join(directory, 'item.txt'), true));
    assert.deepEqual(store.list(), []);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
