'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { statEntry, validPath, expandPath, completeDirectories, listChildren, describeError, getPlaces, getDrives, moveItem, moveItems, copyItems, renameItem, createFolder } = require('../app/file-service');

test('directory completion is bounded, Unicode-safe, and ignores files and links', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'morrow-complete-'));
  try {
    fs.mkdirSync(path.join(fixture, 'Résumé'));
    fs.mkdirSync(path.join(fixture, 'Research'));
    fs.writeFileSync(path.join(fixture, 'Report.txt'), 'content');
    const suggestions = await completeDirectories(path.join(fixture, 'Re'), 1);
    assert.equal(suggestions.length, 1);
    assert.ok(['Research', 'Résumé'].includes(path.basename(suggestions[0])));
    assert.deepEqual(await completeDirectories(path.join(fixture, 'Report')), []);
    assert.deepEqual(await completeDirectories(''), []);
    await assert.rejects(completeDirectories(path.join(fixture, 'missing', 'Re')), { code: 'ENOENT' });
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('breadcrumb child listing returns direct folders and files with icons metadata', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'morrow-children-'));
  try {
    fs.mkdirSync(path.join(fixture, 'Folder'));
    fs.writeFileSync(path.join(fixture, 'Résumé.txt'), 'content');
    const entries = await listChildren(fixture, '');
    assert.deepEqual(entries.map(entry => entry.name), ['Folder', 'Résumé.txt']);
    assert.equal(entries[0].isDirectory, true);
    assert.equal(entries[1].kind, 'TXT');
    assert.deepEqual((await listChildren(fixture, 'rés')).map(entry => entry.name), ['Résumé.txt']);
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('read-only entry metadata covers Unicode files, folders, and removed items', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'filemeadow-'));
  try {
    fs.writeFileSync(path.join(fixture, 'Résumé 🗂.txt'), 'hello');
    fs.mkdirSync(path.join(fixture, 'subfolder'));
    const file = await statEntry(fixture, 'Résumé 🗂.txt');
    const folder = await statEntry(fixture, 'subfolder');
    const missing = await statEntry(fixture, 'removed.txt');
    assert.equal(file.name, 'Résumé 🗂.txt');
    assert.equal(file.size, 5);
    assert.equal(file.kind, 'TXT');
    assert.equal(folder.isDirectory, true);
    assert.equal(folder.size, null);
    assert.equal(missing.kind, 'Unavailable');
    assert.match(missing.error, /no longer exists/i);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});

test('path validation preserves names and rejects empty or NUL paths', () => {
  assert.equal(validPath('  '), false);
  assert.equal(validPath('a\0b'), false);
  assert.equal(validPath(' folder '), true);
  assert.equal(expandPath(' folder '), path.resolve(' folder '));
  assert.equal(expandPath('~'), os.homedir());
  assert.equal(describeError({ code: 'EACCES' }), 'Access denied.');
});

test('places reflect real local locations and grouped navigation', async () => {
  const result = await getPlaces();
  assert.equal(result.home, os.homedir());
  assert.ok(result.places.some(place => place.path === os.homedir() && place.group === 'Quick access'));
  assert.ok(result.places.some(place => place.group === 'Storage'));
});

test('mounted drives are returned as distinct navigable locations', async () => {
  const drives = await getDrives();
  if (process.platform === 'win32') {
    assert.ok(drives.some(drive => drive.path === path.parse(os.homedir()).root));
    assert.ok(drives.every(drive => /^[A-Z]:\\$/.test(drive.path)));
  }
  assert.equal(new Set(drives.map(drive => drive.path)).size, drives.length);
  assert.ok(drives.every(drive => drive.group === 'Storage'));
  assert.ok(drives.every(drive => drive.storage == null || (Number.isFinite(drive.storage.total) && Number.isFinite(drive.storage.free) && drive.storage.total >= drive.storage.free)));
});

test('moveItem moves files and folders without overwriting collisions', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'morrow-move-'));
  try {
    const sourceDirectory = path.join(fixture, 'source');
    const destinationDirectory = path.join(fixture, 'destination');
    fs.mkdirSync(sourceDirectory);
    fs.mkdirSync(destinationDirectory);
    fs.writeFileSync(path.join(sourceDirectory, 'note.txt'), 'safe move');
    const moved = await moveItem(path.join(sourceDirectory, 'note.txt'), destinationDirectory);
    assert.equal(moved.status, 'moved');
    assert.equal(fs.existsSync(path.join(sourceDirectory, 'note.txt')), false);
    assert.equal(fs.readFileSync(path.join(destinationDirectory, 'note.txt'), 'utf8'), 'safe move');

    fs.mkdirSync(path.join(sourceDirectory, 'Folder'));
    fs.writeFileSync(path.join(sourceDirectory, 'Folder', 'child.txt'), 'child');
    await moveItem(path.join(sourceDirectory, 'Folder'), destinationDirectory);
    assert.equal(fs.readFileSync(path.join(destinationDirectory, 'Folder', 'child.txt'), 'utf8'), 'child');

    fs.writeFileSync(path.join(sourceDirectory, 'collision.txt'), 'source');
    fs.writeFileSync(path.join(destinationDirectory, 'collision.txt'), 'destination');
    await assert.rejects(moveItem(path.join(sourceDirectory, 'collision.txt'), destinationDirectory), /already exists/i);
    assert.equal(fs.readFileSync(path.join(sourceDirectory, 'collision.txt'), 'utf8'), 'source');
    assert.equal(fs.readFileSync(path.join(destinationDirectory, 'collision.txt'), 'utf8'), 'destination');
    await assert.rejects(moveItem(destinationDirectory, path.join(destinationDirectory, 'Folder')), /inside itself/i);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});

test('moveItems preflights the complete selection before moving', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'morrow-move-many-'));
  try {
    const source = path.join(fixture, 'source');
    const destination = path.join(fixture, 'destination');
    fs.mkdirSync(source); fs.mkdirSync(destination);
    fs.writeFileSync(path.join(source, 'one.txt'), 'one');
    fs.writeFileSync(path.join(source, 'two.txt'), 'two');
    fs.writeFileSync(path.join(destination, 'two.txt'), 'existing');
    await assert.rejects(moveItems([path.join(source, 'one.txt'), path.join(source, 'two.txt')], destination), /already exists/i);
    assert.equal(fs.existsSync(path.join(source, 'one.txt')), true);
    assert.equal(fs.existsSync(path.join(source, 'two.txt')), true);
    fs.rmSync(path.join(destination, 'two.txt'));
    const results = await moveItems([path.join(source, 'one.txt'), path.join(source, 'two.txt')], destination);
    assert.equal(results.filter(result => result.status === 'moved').length, 2);
    assert.equal(fs.readFileSync(path.join(destination, 'one.txt'), 'utf8'), 'one');
    assert.equal(fs.readFileSync(path.join(destination, 'two.txt'), 'utf8'), 'two');
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('copyItems preserves sources and refuses collisions before copying', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'morrow-copy-many-'));
  try {
    const source = path.join(fixture, 'source');
    const destination = path.join(fixture, 'destination');
    fs.mkdirSync(source); fs.mkdirSync(destination);
    fs.writeFileSync(path.join(source, 'one.txt'), 'one');
    fs.mkdirSync(path.join(source, 'Folder')); fs.writeFileSync(path.join(source, 'Folder', 'child.txt'), 'child');
    const results = await copyItems([path.join(source, 'one.txt'), path.join(source, 'Folder')], destination);
    assert.equal(results.length, 2);
    assert.equal(fs.readFileSync(path.join(source, 'one.txt'), 'utf8'), 'one');
    assert.equal(fs.readFileSync(path.join(destination, 'Folder', 'child.txt'), 'utf8'), 'child');
    await assert.rejects(copyItems([path.join(source, 'one.txt')], destination), /already exists/i);
    assert.equal(fs.readFileSync(path.join(destination, 'one.txt'), 'utf8'), 'one');
    await assert.rejects(copyItems([source], path.join(source, 'Folder')), /inside itself/i);
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('renameItem preserves the source on collision and rejects path-like names', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'morrow-rename-'));
  try {
    fs.writeFileSync(path.join(fixture, 'before.txt'), 'safe');
    const renamed = await renameItem(path.join(fixture, 'before.txt'), 'after.txt');
    assert.equal(renamed.status, 'renamed');
    assert.equal(fs.readFileSync(path.join(fixture, 'after.txt'), 'utf8'), 'safe');
    fs.writeFileSync(path.join(fixture, 'taken.txt'), 'existing');
    await assert.rejects(renameItem(path.join(fixture, 'after.txt'), 'taken.txt'), /already exists/i);
    assert.equal(fs.existsSync(path.join(fixture, 'after.txt')), true);
    await assert.rejects(renameItem(path.join(fixture, 'after.txt'), '..\\outside.txt'), /path separator/i);
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('createFolder never overwrites an existing folder and rejects path-like names', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'morrow-create-folder-'));
  try {
    const created = await createFolder(fixture, 'Receipts');
    assert.equal(created.status, 'created');
    assert.equal(fs.statSync(created.destination).isDirectory(), true);
    await assert.rejects(createFolder(fixture, 'Receipts'), /already exists/i);
    await assert.rejects(createFolder(fixture, '..\\outside'), /path separator/i);
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});
