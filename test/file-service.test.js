'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { statEntry, validPath, expandPath, completeDirectories, listChildren, describeError, getPlaces, getDrives, trashItem, moveItem, moveItems, copyItems, renameItem, createFolder, previewFile, searchFileContents, searchFolder, analyzeStorage } = require('../app/file-service');

function createStoredZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, value] of Object.entries(files)) {
    const fileName = Buffer.from(name, 'utf8');
    const data = Buffer.from(value, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6); local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(fileName.length, 26);
    localParts.push(local, fileName, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0, 8); central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(fileName.length, 28); central.writeUInt32LE(offset, 42);
    centralParts.push(central, fileName);
    offset += local.length + fileName.length + data.length;
  }
  const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
  const end = Buffer.alloc(22);
  const count = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

test('AskSorlo uses Office headings and cells as source locations without reading body text as a heading', async () => {
  const { search } = require('../app/ask-sorlo-search');
  const fixture = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'sorlo-office-search-'));
  try {
    const document = path.join(fixture, 'lesson.docx');
    const slides = path.join(fixture, 'class_3.pptx');
    const workbook = path.join(fixture, 'notes.xlsx');
    fs.writeFileSync(document, createStoredZip({
      'word/document.xml': '<w:document><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Hypothesis testing</w:t></w:r></w:p><w:p><w:r><w:t>Other concepts</w:t></w:r></w:p></w:document>'
    }));
    fs.writeFileSync(slides, createStoredZip({
      'ppt/slides/slide1.xml': '<p:sld><a:p><a:r><a:t>Introduction</a:t></a:r></a:p><a:p><a:r><a:t>Hypothesis testing</a:t></a:r></a:p></p:sld>'
    }));
    fs.writeFileSync(workbook, createStoredZip({
      'xl/sharedStrings.xml': '<sst><si><t>Hypothesis testing</t></si></sst>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>'
    }));
    const signal = new AbortController().signal;
    const question = 'Find which files cover "hypothesis testing"';
    const scope = { files: [document, slides, workbook] };
    const headings = await search(question, scope, { mode: 'headings' }, signal);
    assert.deepEqual(headings.matches.map(match => match.excerpts[0].location), ['Paragraph 1', 'Sheet 1 · A1']);
    const anywhere = await search(question, scope, {}, signal);
    assert.equal(anywhere.matches.find(match => match.path === slides).excerpts[0].location, 'Slide 1');
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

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

test('local preview and content search are bounded to supported files', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-preview-'));
  try {
    const note = path.join(fixture, 'note.md');
    const binary = path.join(fixture, 'archive.bin');
    fs.writeFileSync(note, '# Private plan\nThe cobalt folder contains the receipt.');
    fs.writeFileSync(binary, Buffer.from([0, 1, 2, 3]));
    const preview = await previewFile(note);
    assert.equal(preview.type, 'text');
    assert.match(preview.text, /cobalt folder/);
    const matches = await searchFileContents([note, binary], 'receipt');
    assert.deepEqual(matches.map(match => match.path), [note]);
    assert.deepEqual(await searchFileContents([note], ''), []);
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('document previews extract bounded DOCX, RTF, and PPTX content locally', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-document-preview-'));
  try {
    const docx = path.join(fixture, 'brief.docx');
    fs.writeFileSync(docx, createStoredZip({
      'word/document.xml': '<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>Sorlo preview brief</w:t></w:r></w:p><w:p><w:r><w:t>Second paragraph</w:t></w:r></w:p></w:body></w:document>',
      'docProps/core.xml': '<cp:coreProperties><dc:title>Preview plan</dc:title><dc:creator>Local test</dc:creator></cp:coreProperties>'
    }));
    const documentPreview = await previewFile(docx);
    assert.equal(documentPreview.type, 'document');
    assert.equal(documentPreview.format, 'DOCX');
    assert.equal(documentPreview.fidelity, 'reduced');
    assert.equal(documentPreview.title, 'Preview plan');
    assert.match(documentPreview.text, /Sorlo preview brief\nSecond paragraph/);

    const rtf = path.join(fixture, 'notes.rtf');
    fs.writeFileSync(rtf, '{\\rtf1\\ansi First line\\par Second line}');
    const rtfPreview = await previewFile(rtf);
    assert.equal(rtfPreview.type, 'document');
    assert.equal(rtfPreview.format, 'RTF');
    assert.match(rtfPreview.text, /First line\nSecond line/);

    const pptx = path.join(fixture, 'deck.pptx');
    fs.writeFileSync(pptx, createStoredZip({
      'ppt/slides/slide1.xml': '<p:sld><a:p><a:r><a:t>Opening slide</a:t></a:r></a:p></p:sld>',
      'ppt/slides/slide2.xml': '<p:sld><a:p><a:r><a:t>Next step</a:t></a:r></a:p></p:sld>'
    }));
    const presentationPreview = await previewFile(pptx);
    assert.equal(presentationPreview.type, 'presentation');
    assert.equal(presentationPreview.slideCount, 2);
    assert.deepEqual(presentationPreview.slides.map(slide => slide.text), ['Opening slide', 'Next step']);
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('preview rejects active, misleading, and malformed document formats explicitly', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-preview-safety-'));
  try {
    const macro = path.join(fixture, 'active.docm');
    const legacy = path.join(fixture, 'legacy.doc');
    const svg = path.join(fixture, 'active.svg');
    const badDocx = path.join(fixture, 'broken.docx');
    const fakePdf = path.join(fixture, 'fake.pdf');
    fs.writeFileSync(macro, 'not opened'); fs.writeFileSync(legacy, 'not opened');
    fs.writeFileSync(svg, '<svg><script>alert(1)</script></svg>'); fs.writeFileSync(badDocx, 'not a zip'); fs.writeFileSync(fakePdf, 'not a pdf');
    assert.match((await previewFile(macro)).reason, /Macro-enabled/i);
    assert.match((await previewFile(legacy)).reason, /Legacy Office/i);
    assert.match((await previewFile(svg)).reason, /active content/i);
    assert.equal((await previewFile(badDocx)).code, 'malformed');
    assert.equal((await previewFile(fakePdf)).code, 'invalid-format');
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('PDF preview validates the header without reading the entire document', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-pdf-preview-'));
  try {
    const pdf = path.join(fixture, 'sample.pdf');
    fs.writeFileSync(pdf, '%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
    const preview = await previewFile(pdf);
    assert.deepEqual(preview, { type: 'pdf', format: 'PDF', fidelity: 'thumbnail', size: fs.statSync(pdf).size });
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('storage analysis is read-only and lists largest files first', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-storage-'));
  try {
    fs.writeFileSync(path.join(fixture, 'small.txt'), 'a');
    fs.writeFileSync(path.join(fixture, 'large.txt'), 'a'.repeat(100));
    const result = await analyzeStorage(fixture);
    assert.equal(result.files[0].name, 'large.txt');
    assert.equal(fs.readFileSync(path.join(fixture, 'small.txt'), 'utf8'), 'a');
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('preview returns actionable permission failures for metadata, text, folder and document reads', async t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-preview-denied-'));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  const note = path.join(fixture, 'note.txt'), document = path.join(fixture, 'document.docx');
  fs.writeFileSync(note, 'Readable after permission is restored.'); fs.writeFileSync(document, 'blocked before parsing');
  const lstat = fs.promises.lstat, open = fs.promises.open, opendir = fs.promises.opendir;
  let deniedAt = 'metadata', code = 'EPERM';
  const denied = () => Object.assign(new Error('internal filesystem details'), { code });
  t.mock.method(fs.promises, 'lstat', (...args) => { if (deniedAt === 'metadata') throw denied(); return lstat(...args); });
  t.mock.method(fs.promises, 'open', (...args) => { if (deniedAt === 'content') throw denied(); return open(...args); });
  t.mock.method(fs.promises, 'opendir', (...args) => { if (deniedAt === 'folder') throw denied(); return opendir(...args); });
  for (const stage of ['metadata', 'content', 'folder']) {
    deniedAt = stage;
    for (code of ['EPERM', 'EACCES']) {
      const result = await previewFile(stage === 'folder' ? fixture : note);
      assert.equal(result.type, 'error'); assert.equal(result.code, 'access-denied'); assert.equal(result.systemCode, code);
      assert.match(result.message, /permissions.*retry/); assert.ok(!result.message.includes('internal filesystem details'));
    }
  }
  deniedAt = 'content'; const blockedDocument = await previewFile(document);
  assert.equal(blockedDocument.code, 'access-denied');
  deniedAt = null;
  assert.match((await previewFile(note)).text, /permission is restored/);
  assert.equal(fs.readFileSync(note, 'utf8'), 'Readable after permission is restored.');
});

test('preview distinguishes missing items and does not hide unexpected failures', async t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-preview-missing-'));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  const result = await previewFile(path.join(fixture, 'missing.txt'));
  assert.equal(result.type, 'error'); assert.equal(result.code, 'missing'); assert.equal(result.systemCode, 'ENOENT');
  await assert.rejects(previewFile(''), /Invalid preview path/);
  t.mock.method(fs.promises, 'lstat', async () => { throw Object.assign(new Error('Unexpected device error'), { code: 'EIO' }); });
  await assert.rejects(previewFile(path.join(fixture, 'file.txt')), { code: 'EIO' });
});

test('folder search finds nested folders and files of any type by name, with optional text matches', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-folder-search-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const term = path.join(root, 'Yale', '2026 Fall');
  fs.mkdirSync(term, { recursive: true });
  fs.writeFileSync(path.join(term, '2026 Fall.xlsx'), '');
  fs.writeFileSync(path.join(term, '2026 Fall'), '');
  fs.writeFileSync(path.join(term, 'notes.txt'), 'Courses for 2026 Fall');
  fs.writeFileSync(path.join(term, '2026 Winter.pdf'), '');

  const names = await searchFolder(root, '2026 fall');
  assert.deepEqual(names.entries.map(entry => entry.name).sort(), ['2026 Fall', '2026 Fall', '2026 Fall.xlsx']);
  assert.equal(names.entries.find(entry => entry.path === term)?.isDirectory, true);
  assert.equal(names.limited, false);
  const combined = await searchFolder(root, '2026 Fall', true);
  assert.equal(combined.entries.length, 4);
  assert.equal(combined.entries.find(entry => entry.name === 'notes.txt')?.snippet, 'Courses for 2026 Fall');
  assert.deepEqual((await searchFolder(root, '2026 Fall', false, () => true)).entries, []);
  await assert.rejects(searchFolder(path.join(root, 'missing'), '2026 Fall'), { code: 'ENOENT' });
});

test('Trash requires confirmation, propagates system failure, and rejects a replaced item', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-trash-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'Documents.txt');
  const destination = path.join(root, 'simulated-trash');
  fs.writeFileSync(source, 'original');
  const move = target => fs.promises.rename(target, destination);

  assert.equal(await trashItem(source, () => false, move), 'canceled');
  assert.equal(fs.readFileSync(source, 'utf8'), 'original');
  await assert.rejects(trashItem(source, () => true, async () => {
    throw new Error('System Trash unavailable');
  }), /System Trash unavailable/);
  assert.equal(fs.readFileSync(source, 'utf8'), 'original');

  await assert.rejects(trashItem(source, () => {
    fs.renameSync(source, path.join(root, 'previous.txt'));
    fs.writeFileSync(source, 'replacement');
    return true;
  }, move), /item changed/);
  assert.equal(fs.readFileSync(source, 'utf8'), 'replacement');
  assert.equal(fs.existsSync(destination), false);

  await assert.rejects(trashItem(path.parse(root).root, () => true, move), /filesystem root/);
  assert.equal(await trashItem(source, (target, isDirectory) => {
    assert.equal(target, source);
    assert.equal(isDirectory, false);
    return true;
  }, move), 'trashed');
  assert.equal(fs.existsSync(source), false);
  assert.equal(fs.readFileSync(destination, 'utf8'), 'replacement');
});
