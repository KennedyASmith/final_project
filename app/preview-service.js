'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.markdown', '.json', '.csv', '.tsv', '.log', '.xml', '.html', '.htm', '.css', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.java', '.c', '.h', '.cpp', '.hpp', '.rs', '.go', '.rb', '.php', '.sh', '.zsh', '.yaml', '.yml', '.toml', '.ini', '.cfg']);
const IMAGE_MIME_TYPES = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.gif', 'image/gif'], ['.webp', 'image/webp'], ['.bmp', 'image/bmp']
]);
const MEDIA_MIME_TYPES = new Map([
  ['.mp3', 'audio/mpeg'], ['.wav', 'audio/wav'], ['.m4a', 'audio/mp4'], ['.ogg', 'audio/ogg'], ['.flac', 'audio/flac'],
  ['.mp4', 'video/mp4'], ['.m4v', 'video/mp4'], ['.webm', 'video/webm'], ['.mov', 'video/quicktime']
]);

const MAX_TEXT_BYTES = 1024 * 1024;
const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 2000;
const MAX_XML_BYTES = 2 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 80_000_000;
const MAX_SLIDES = 100;

function isTextFile(location) { return TEXT_EXTENSIONS.has(path.extname(location).toLocaleLowerCase()); }

function decodeXmlEntities(value) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_match, digits) => String.fromCodePoint(Number.parseInt(digits, 16)))
    .replace(/&#([0-9]+);/g, (_match, digits) => String.fromCodePoint(Number.parseInt(digits, 10)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function cleanExtractedText(value, limit = MAX_TEXT_BYTES) {
  const clean = value.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text: clean.slice(0, limit), truncated: clean.length > limit };
}

function xmlToText(xml, family) {
  let value = xml;
  if (family === 'word') {
    value = value.replace(/<w:tab\b[^>]*\/?\s*>/gi, '\t').replace(/<w:br\b[^>]*\/?\s*>/gi, '\n').replace(/<\/w:p\s*>/gi, '\n');
  } else {
    value = value.replace(/<a:br\b[^>]*\/?\s*>/gi, '\n').replace(/<\/a:p\s*>/gi, '\n');
  }
  return decodeXmlEntities(value.replace(/<[^>]+>/g, ''));
}

function findEndOfCentralDirectory(buffer) {
  const minimum = Math.max(0, buffer.length - 65_557);
  for (let offset = buffer.length - 22; offset >= minimum; offset--) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  throw new Error('The document package is damaged or incomplete.');
}

function readZipEntries(buffer) {
  const end = findEndOfCentralDirectory(buffer);
  if (buffer.readUInt16LE(end + 4) !== 0 || buffer.readUInt16LE(end + 6) !== 0) throw new Error('Multi-part document packages are not supported.');
  const entryCount = buffer.readUInt16LE(end + 10);
  const centralSize = buffer.readUInt32LE(end + 12);
  const centralOffset = buffer.readUInt32LE(end + 16);
  if (entryCount > MAX_ARCHIVE_ENTRIES || centralOffset + centralSize > buffer.length) throw new Error('The document package exceeds the safe preview limits.');
  const entries = new Map();
  let offset = centralOffset;
  for (let index = 0; index < entryCount; index++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('The document package directory is invalid.');
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const next = offset + 46 + nameLength + extraLength + commentLength;
    if (next > buffer.length) throw new Error('The document package directory is truncated.');
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8').replace(/\\/g, '/');
    entries.set(name, { flags, method, compressedSize, uncompressedSize, localOffset });
    offset = next;
  }
  return entries;
}

function extractZipEntry(buffer, entry, budget) {
  if (!entry) return null;
  if (entry.flags & 1) throw new Error('Password-protected document packages cannot be previewed.');
  if (entry.uncompressedSize > MAX_XML_BYTES || budget.used + entry.uncompressedSize > MAX_EXTRACTED_BYTES) throw new Error('The document content exceeds the safe preview limits.');
  const offset = entry.localOffset;
  if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== 0x04034b50) throw new Error('The document package entry is invalid.');
  const nameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  const start = offset + 30 + nameLength + extraLength;
  const end = start + entry.compressedSize;
  if (end > buffer.length) throw new Error('The document package entry is truncated.');
  const compressed = buffer.subarray(start, end);
  let output;
  if (entry.method === 0) output = Buffer.from(compressed);
  else if (entry.method === 8) output = zlib.inflateRawSync(compressed, { maxOutputLength: Math.min(MAX_XML_BYTES, Math.max(1, entry.uncompressedSize)) });
  else throw new Error('This document uses an unsupported compression method.');
  if (output.length !== entry.uncompressedSize || output.length > MAX_XML_BYTES) throw new Error('The document package entry has an invalid size.');
  budget.used += output.length;
  return output;
}

function readCoreProperties(buffer, entries, budget) {
  const core = extractZipEntry(buffer, entries.get('docProps/core.xml'), budget);
  if (!core) return {};
  const xml = core.toString('utf8');
  const value = tag => {
    const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
    return match ? decodeXmlEntities(match[1].replace(/<[^>]+>/g, '')).trim().slice(0, 300) : undefined;
  };
  return { title: value('dc:title'), author: value('dc:creator') };
}

function parseDocx(buffer) {
  const entries = readZipEntries(buffer);
  const budget = { used: 0 };
  const document = extractZipEntry(buffer, entries.get('word/document.xml'), budget);
  if (!document) throw new Error('The DOCX package does not contain a main document.');
  const extracted = cleanExtractedText(xmlToText(document.toString('utf8'), 'word'));
  return { type: 'document', format: 'DOCX', fidelity: 'reduced', ...readCoreProperties(buffer, entries, budget), ...extracted };
}

function parsePptx(buffer) {
  const entries = readZipEntries(buffer);
  const budget = { used: 0 };
  const slideNames = [...entries.keys()].filter(name => /^ppt\/slides\/slide\d+\.xml$/i.test(name)).sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]));
  if (slideNames.length === 0) throw new Error('The PPTX package does not contain any slides.');
  const slides = [];
  let truncated = slideNames.length > MAX_SLIDES;
  for (const [index, name] of slideNames.slice(0, MAX_SLIDES).entries()) {
    const content = extractZipEntry(buffer, entries.get(name), budget);
    const extracted = cleanExtractedText(xmlToText(content.toString('utf8'), 'presentation'), 32 * 1024);
    slides.push({ number: index + 1, text: extracted.text || 'This slide has no extractable text.' });
    truncated ||= extracted.truncated;
  }
  return { type: 'presentation', format: 'PPTX', fidelity: 'reduced', slideCount: slideNames.length, slides, truncated, ...readCoreProperties(buffer, entries, budget) };
}

function parseRtf(buffer) {
  let value = buffer.toString('latin1');
  value = value.replace(/\\par[d]?\b ?/gi, '\n').replace(/\\line\b ?/gi, '\n').replace(/\\tab\b ?/gi, '\t');
  value = value.replace(/\\u(-?\d+)\??/g, (_match, number) => String.fromCharCode((Number(number) + 65536) % 65536));
  value = value.replace(/\\'([0-9a-f]{2})/gi, (_match, hex) => Buffer.from([Number.parseInt(hex, 16)]).toString('latin1'));
  value = value.replace(/\{\\\*[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, '').replace(/\\[a-z]+-?\d* ?/gi, '').replace(/\\[^a-z]/gi, '').replace(/[{}]/g, '');
  return { type: 'document', format: 'RTF', fidelity: 'reduced', ...cleanExtractedText(value) };
}

function imageDimensions(buffer, extension) {
  if (extension === '.png' && buffer.length >= 24 && buffer.toString('ascii', 1, 4) === 'PNG') return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  if (extension === '.gif' && buffer.length >= 10 && buffer.toString('ascii', 0, 3) === 'GIF') return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8), animated: buffer.includes(Buffer.from('NETSCAPE2.0')) };
  if (extension === '.bmp' && buffer.length >= 26 && buffer.toString('ascii', 0, 2) === 'BM') return { width: Math.abs(buffer.readInt32LE(18)), height: Math.abs(buffer.readInt32LE(22)) };
  if (['.jpg', '.jpeg'].includes(extension) && buffer.length >= 4 && buffer.readUInt16BE(0) === 0xffd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) { offset++; continue; }
      const marker = buffer[offset + 1];
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
      if (marker === 0xda || marker === 0xd9) break;
      const length = buffer.readUInt16BE(offset + 2);
      if (length < 2) break;
      offset += length + 2;
    }
  }
  return {};
}

async function readBounded(location, size, limit) {
  const length = Math.min(size, limit);
  const handle = await fs.promises.open(location, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally { await handle.close(); }
}

async function previewRegularFile(location, stat, read = limit => readBounded(location, stat.size, limit)) {
  const extension = path.extname(location).toLocaleLowerCase();
  if (isTextFile(location)) {
    const buffer = await read(MAX_TEXT_BYTES);
    return { type: 'text', text: buffer.toString('utf8').replace(/\0/g, ''), truncated: stat.size > MAX_TEXT_BYTES, encoding: 'utf-8' };
  }
  if (extension === '.svg') return { type: 'unsupported', format: 'SVG', reason: 'SVG preview is disabled until active content can be safely rasterized.' };
  const imageMime = IMAGE_MIME_TYPES.get(extension);
  if (imageMime) {
    if (stat.size > MAX_MEDIA_BYTES) return { type: 'unsupported', format: extension.slice(1).toLocaleUpperCase(), reason: 'This image is too large for the bounded in-app preview.' };
    const header = await readBounded(location, stat.size, Math.min(stat.size, 256 * 1024));
    const dimensions = imageDimensions(header, extension);
    if (dimensions.width && dimensions.height && dimensions.width * dimensions.height > MAX_IMAGE_PIXELS) return { type: 'unsupported', format: extension.slice(1).toLocaleUpperCase(), reason: 'This image has too many pixels for the bounded in-app preview.' };
    const data = await fs.promises.readFile(location);
    return { type: 'image', format: extension.slice(1).toLocaleUpperCase(), mime: imageMime, dataUrl: `data:${imageMime};base64,${data.toString('base64')}`, ...dimensions };
  }
  const mediaMime = MEDIA_MIME_TYPES.get(extension);
  if (mediaMime) {
    if (stat.size > MAX_MEDIA_BYTES) return { type: 'unsupported', format: extension.slice(1).toLocaleUpperCase(), reason: 'This media file is too large for the bounded in-app preview.' };
    const data = await fs.promises.readFile(location);
    return { type: mediaMime.split('/')[0], format: extension.slice(1).toLocaleUpperCase(), mime: mediaMime, dataUrl: `data:${mediaMime};base64,${data.toString('base64')}` };
  }
  if (['.docm', '.dotm', '.pptm', '.potm', '.ppsm'].includes(extension)) return { type: 'unsupported', format: extension.slice(1).toLocaleUpperCase(), reason: 'Macro-enabled Office files are not read by the built-in preview. Open this file in a trusted application.' };
  if (['.doc', '.ppt'].includes(extension)) return { type: 'unsupported', format: extension.slice(1).toLocaleUpperCase(), reason: 'Legacy Office files need a platform preview provider or a trusted application.' };
  if (extension === '.pdf') {
    const header = await readBounded(location, stat.size, Math.min(stat.size, 1024));
    if (!header.subarray(0, 8).toString('latin1').includes('%PDF-')) return { type: 'error', code: 'invalid-format', message: 'This file does not contain a valid PDF header.' };
    return { type: 'pdf', format: 'PDF', fidelity: 'thumbnail', size: stat.size };
  }
  if (extension === '.rtf') {
    if (stat.size > MAX_DOCUMENT_BYTES) return { type: 'unsupported', format: 'RTF', reason: 'This document is too large for the bounded in-app preview.' };
    return parseRtf(await read(stat.size));
  }
  if (['.docx', '.pptx'].includes(extension)) {
    if (stat.size > MAX_DOCUMENT_BYTES) return { type: 'unsupported', format: extension.slice(1).toLocaleUpperCase(), reason: 'This document is too large for the bounded in-app preview.' };
    try {
      const buffer = await read(stat.size);
      return extension === '.docx' ? parseDocx(buffer) : parsePptx(buffer);
    } catch (error) {
      if (['EACCES', 'EPERM', 'ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
      return { type: 'error', code: /password-protected/i.test(error.message) ? 'locked' : 'malformed', message: error.message || 'This document could not be previewed.' };
    }
  }
  return { type: 'unsupported', format: extension ? extension.slice(1).toLocaleUpperCase() : undefined, reason: stat.size > MAX_MEDIA_BYTES ? 'This file is too large for the bounded in-app preview.' : 'This file type does not have an in-app preview yet.' };
}

module.exports = { isTextFile, previewRegularFile, readZipEntries, extractZipEntry, xmlToText, decodeXmlEntities };
