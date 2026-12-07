'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { isTextFile, previewRegularFile, readZipEntries, extractZipEntry, xmlToText, decodeXmlEntities } = require('./preview-service');

const MAX_FILES = 300;
const MAX_ENTRIES = 5000;
const MAX_BYTES = 20 * 1024 * 1024;
const PDF_PAGES = 30;
const BUNDLED_APPLE_HELPER = path.join(__dirname, '..', 'build', 'ask-sorlo-apple-text');
const IMAGES = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.tif', '.tiff']);
const STOP_WORDS = new Set('a about across address again all an and answer any are as at be breakdown by called check class contents compare cover covers could did do does every explain file files find for from give had has have head header heading headers headings how i in inside is it look me my named of on only please related search semester show so summarize tell text that the their these this those through to us was we were what when where which who why will with would you'.split(' '));
const MONTHS = 'january february march april may june july august september october november december'.split(' ');
const MONTH_NAMES = [...MONTHS, ...MONTHS.map(month => month.slice(0, 3)), 'sept'].join('|');
const DATE_ENDPOINT = `(?:\\d{4}-\\d{2}-\\d{2}|(?:${MONTH_NAMES})\\.?(?:\\s+\\d{1,2}(?:st|nd|rd|th)?[,]?\\s+\\d{4}|\\s+(?:of\\s+)?\\d{4})?)`;
const DATE_RANGE = new RegExp(`\\b(?:between\\s+(${DATE_ENDPOINT})\\s+and\\s+(${DATE_ENDPOINT})|from\\s+(${DATE_ENDPOINT})\\s+(?:to|through|until)\\s+(${DATE_ENDPOINT}))(?![\\w-])`, 'i');
const DATE_SINCE = new RegExp(`\\b(?:from|since|starting(?:\\s+from)?|after)\\s+(${DATE_ENDPOINT})(?![\\w-])`, 'i');

class AskSorloDateError extends Error {}
const RELATED_CONCEPTS = [
  { query: /\b(?:statistics|stats)\b/, evidence: /\b(?:hypothesis testing|standard deviation|regression|confidence interval|probability distribution|p-value)\b/, score: 4 },
  { query: /\btesting (?:the )?null hypothesis\b/, evidence: /\b(?:null hypothesis|significance level|p-value|test statistic)\b/, score: 3 },
  { query: /\b(?:homework|assignments?|problem sets?)\b/, evidence: /\b(?:homework|assignments?|problem sets?)\b/, score: 6 },
  { query: /\b(?:slides?|slideshows?|lectures?)\b/, evidence: /\b(?:slides?|slideshows?|lectures?)\b/, score: 4 }
];

function validLocation(value) {
  return typeof value === 'string' && value.length <= 4096 && !value.includes('\0') && path.isAbsolute(value) &&
    !/^[\\/]{2}[?.][\\/]/.test(value);
}

async function verifiedPath(location, directory = false) {
  if (!validLocation(location)) throw new Error('Choose a file or folder in Sorlo.');
  const resolved = path.resolve(location);
  const canonical = await fs.promises.realpath(resolved);
  const same = process.platform === 'win32' ? canonical.toLowerCase() === resolved.toLowerCase() : canonical === resolved;
  const stat = await fs.promises.lstat(resolved);
  if (!same || stat.isSymbolicLink() || !(directory ? stat.isDirectory() : stat.isFile())) {
    throw new Error('Only regular files and folders are searchable. Links are skipped.');
  }
  return { resolved, stat };
}

async function withRegularFile(location, use) {
  const { resolved, stat } = await verifiedPath(location);
  const handle = await fs.promises.open(resolved, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev) throw new Error('The file changed while opening.');
    await verifiedPath(resolved);
    const read = async limit => {
      const buffer = Buffer.alloc(Math.min(opened.size, limit));
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      return buffer.subarray(0, offset);
    };
    return await use(opened, read);
  } finally { await handle.close(); }
}

function runTool(command, args, input, signal, maxOutput = 2 * 1024 * 1024, timeout = 20_000) {
  return new Promise((resolve, reject) => {
    // Only operator-configured absolute executables. Source bytes go through stdin.
    if (!command || !path.isAbsolute(command)) return reject(new Error('Local text extraction helper is unavailable.'));
    const { SystemRoot, WINDIR, TESSDATA_PREFIX, LANG } = process.env;
    const env = Object.fromEntries(Object.entries({ SystemRoot, WINDIR, TESSDATA_PREFIX, LANG }).filter(([, value]) => value));
    const child = spawn(command, args, { signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env });
    let length = 0;
    const chunks = [];
    child.on('error', reject);
    child.stdin.on('error', () => {});
    child.stdout.on('data', chunk => {
      length += chunk.length;
      if (length > maxOutput) {
        reject(new Error('Text extraction exceeded its output limit.'));
        child.kill();
      } else chunks.push(chunk);
    });
    child.on('close', code => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error('Local text extraction could not finish.')));
    child.stdin.end(input);
  });
}

function textLines(text, location, firstIsHeading = false, inferHeadings = false) {
  return text.split(/\r?\n/).map((line, i, lines) => ({
    text: line.replace(/^\s{0,3}#{1,6}\s+/, '').trim(),
    heading: /^\s{0,3}#{1,6}\s+/.test(line) || (firstIsHeading && i === 0) ||
      (inferHeadings && line.trim().length > 3 && line.trim().length < 85 && !/[.!?;]$/.test(line.trim()) && (i === 0 || /^\s*$/.test(lines[i - 1]))),
    location: location || 'Line ' + (i + 1),
    context: lines[i + 1]?.trim().slice(0, 180)
  })).filter(line => line.text);
}

function docxLines(buffer) {
  const entries = readZipEntries(buffer);
  const xml = extractZipEntry(buffer, entries.get('word/document.xml'), { used: 0 });
  if (!xml) throw new Error('No main document text.');
  return [...xml.toString().matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(([, block], i) => ({
    text: xmlToText(block, 'word').trim(),
    heading: /<w:pStyle\b[^>]*\bw:val=["'](?:heading\d+|title|subtitle)["']/i.test(block) || /<w:outlineLvl\b/.test(block),
    location: 'Paragraph ' + (i + 1)
  })).filter(line => line.text);
}

function xlsxLines(buffer) {
  const entries = readZipEntries(buffer);
  const budget = { used: 0 };
  const read = name => extractZipEntry(buffer, entries.get(name), budget)?.toString() || '';
  const strings = [...read('xl/sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(([, value]) => xmlToText(value, 'presentation'));
  const lines = [];
  const sheets = [...entries.keys()].filter(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
  for (const name of sheets) {
    const label = 'Sheet ' + name.match(/(\d+)\.xml$/)[1];
    for (const [, attributes, body] of read(name).matchAll(/<c\b([^>]*[^/>])>([\s\S]*?)<\/c>/g)) {
      const cell = attributes.match(/\br=["']([A-Z]+\d+)["']/)?.[1];
      const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const text = /\bt=["']s["']/.test(attributes) ? strings[Number(raw)] : raw ? decodeXmlEntities(raw) : xmlToText(body.match(/<is>([\s\S]*?)<\/is>/)?.[1] || '', 'presentation');
      if (text?.trim()) lines.push({ text, heading: /^[A-Z]+1$/.test(cell || ''), location: label + (cell ? ' · ' + cell : '') });
    }
  }
  return lines;
}

async function pdfLines(buffer, signal, env) {
  if (!env.SORLO_PDFTOTEXT) throw new Error('PDF text extraction is unavailable. On macOS, restart Sorlo using npm start to build its extractor. On Windows, configure SORLO_PDFTOTEXT.');
  const text = await runTool(env.SORLO_PDFTOTEXT, ['-f', '1', '-l', String(PDF_PAGES + 1), '-layout', '-enc', 'UTF-8', '-', '-'], buffer, signal);
  const pages = text.toString().split('\f');
  if (!pages.at(-1)?.trim()) pages.pop();
  const lines = [];
  let partial = pages.length > PDF_PAGES;
  for (const [i, page] of pages.slice(0, PDF_PAGES).entries()) {
    signal.throwIfAborted();
    const location = 'Page ' + (i + 1);
    if (page.trim()) {
      lines.push(...textLines(page, location, false, true));
      continue;
    }
    try {
      const raster = await runTool(env.SORLO_PDFTOPPM, ['-f', String(i + 1), '-l', String(i + 1), '-scale-to', '1800', '-singlefile', '-png', '-'], buffer, signal, 16 * 1024 * 1024);
      const ocr = await runTool(env.SORLO_TESSERACT, ['stdin', 'stdout'], raster, signal);
      lines.push(...textLines(ocr.toString(), location + ' · OCR', false, true));
    } catch { signal.throwIfAborted(); partial = true; }
  }
  return { lines, partial };
}

async function appleLines(helper, extension, data, signal) {
  const output = await runTool(helper, [extension === '.pdf' ? 'pdf' : 'image'], data, signal, 6 * 1024 * 1024);
  const { pages, partial } = JSON.parse(output);
  return {
    lines: pages.flatMap(page => textLines(page.text, (page.page ? 'Page ' + page.page : 'Image text') + (page.ocr ? ' · OCR' : ''), false, true)),
    partial
  };
}

async function extract(location, signal, env) {
  return withRegularFile(location, async (stat, read) => {
    if (stat.size > MAX_BYTES) throw new Error('This file exceeds the read limit.');
    const extension = path.extname(location).toLowerCase();
    const helper = env.SORLO_APPLE_TEXT_HELPER || (process.platform === 'darwin' && fs.existsSync(BUNDLED_APPLE_HELPER) ? BUNDLED_APPLE_HELPER : '');
    if (helper && (extension === '.pdf' || IMAGES.has(extension))) return appleLines(helper, extension, await read(MAX_BYTES), signal);
    if (extension === '.pdf') return pdfLines(await read(MAX_BYTES), signal, env);
    if (IMAGES.has(extension)) {
      if (!env.SORLO_TESSERACT) throw new Error('Image text extraction is unavailable. On macOS, restart using npm start to build its extractor. On Windows, configure SORLO_TESSERACT.');
      const output = await runTool(env.SORLO_TESSERACT, ['stdin', 'stdout'], await read(MAX_BYTES), signal);
      return { lines: textLines(output.toString(), 'Image text · OCR', false, true) };
    }
    if (extension === '.xlsx') return { lines: xlsxLines(await read(MAX_BYTES)) };
    if (extension === '.docx') return { lines: docxLines(await read(MAX_BYTES)) };
    if (!isTextFile(location) && !['.rtf', '.pptx'].includes(extension)) throw new Error('Content search does not support this format.');
    const preview = await previewRegularFile(location, stat, read);
    if (preview.type === 'presentation') return {
      lines: preview.slides.flatMap(slide => slide.text === 'This slide has no extractable text.' ? [] : textLines(slide.text, 'Slide ' + slide.number, true)),
      partial: preview.truncated
    };
    if (!['text', 'document'].includes(preview.type)) throw new Error('File text could not be extracted.');
    return { lines: textLines(preview.text, '', ['.csv', '.tsv'].includes(extension)), partial: preview.truncated };
  });
}

function datePeriod(value, impliedYear) {
  if (typeof value !== 'string' || !value) return null;
  const day = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const month = value.match(/^([a-z]+)\.?(?:\s+(?:(\d{1,2})(?:st|nd|rd|th)?[,]?\s+|of\s+)?(\d{4}))?$/i);
  const year = Number(day?.[1] || month?.[3] || impliedYear);
  const monthIndex = day ? Number(day[2]) - 1 : MONTHS.findIndex(name => name.startsWith(month?.[1].slice(0, 3).toLowerCase()));
  const dayNumber = Number(day?.[3] || month?.[2] || 1);
  if (!year || monthIndex < 0 || monthIndex > 11 || dayNumber < 1 || dayNumber > 31) return null;
  const start = new Date(0);
  start.setFullYear(year, monthIndex, dayNumber);
  start.setHours(0, 0, 0, 0);
  if (start.getMonth() !== monthIndex || start.getDate() !== dayNumber) return null;
  const end = new Date(start);
  if (day || month?.[2]) end.setDate(end.getDate() + 1);
  else end.setMonth(end.getMonth() + 1);
  return { start, end };
}

function parseDates(question, filters) {
  const range = question.match(DATE_RANGE);
  const since = range ? null : question.match(DATE_SINCE);
  const startText = range ? range[1] || range[3] : since?.[1];
  const endText = range && (range[2] || range[4]);
  const start = datePeriod(startText, endText?.match(/\b\d{4}\b/)?.[0]);
  const end = datePeriod(endText, startText?.match(/\b\d{4}\b/)?.[0]);
  if ((range && (!start || !end)) || (since && /\d/.test(startText) && !start)) {
    throw new AskSorloDateError('Use a valid date or month and year, such as “between January 2026 and May 2026.”');
  }
  const from = datePeriod(filters.from)?.start || start?.start || null;
  const to = datePeriod(filters.to)?.end || end?.end || (start ? new Date() : null);
  if (from && to && from >= to) {
    throw new AskSorloDateError('Choose an end date on or after the start date.');
  }
  const dateText = range?.[0] || (start ? since?.[0] : null);
  const field = question.match(/\b(added|modified|updated)\s+(?:between|from|since|after)\b/i)?.[1];
  const dateField = field === 'added' ? 'added' : field ? 'modified' : 'activity';
  return { from, to, dateText, dateField };
}

function parseQuery(question, filters = {}, previousTerms = []) {
  const quoted = question.match(/["“]([^"”\n]{2,120})["”]/)?.[1];
  const lower = question.toLowerCase();
  const { from, to, dateText, dateField } = parseDates(lower.replace(/["“][^"”\n]*["”]/g, ' '), filters);
  const inferredTypes = [...lower.matchAll(/\b(pdf|docx|pptx|xlsx|txt|csv|png|jpe?g|webp|tiff?)s?\b/g)].map(match => match[1]);
  const types = String(filters.types || '').split(/[,\s]+/).map(type => type.replace(/^\./, '').toLowerCase()).filter(type => /^[a-z0-9]{1,10}$/.test(type));
  const topic = dateText ? lower.replace(dateText, ' ').replace(/\b(?:added|updated|between)\b/g, ' ') : lower;
  const bare = topic.replace(/\b(?:downloaded|modified|recently|today|now|started|taking|starting|til|until|stats class)\b/g, part => part === 'stats class' ? 'statistics' : '');
  const ownTerms = [...new Set((bare.match(/[\p{L}\p{N}]{2,}/gu) || []).filter(word =>
    !STOP_WORDS.has(word) && !MONTHS.includes(word) && !inferredTypes.includes(word.replace(/s$/, ''))))].slice(0, 18);
  const terms = !quoted && !ownTerms.length && /\b(?:it|that|those|this|them|these)\b/i.test(question) ? previousTerms : ownTerms;
  const mode = ['names', 'headings', 'anywhere'].includes(filters.mode) ? filters.mode : /\b(?:as|in|under)\s+(?:(?:a|the|their|section)\s+)*(?:heading|header)s?\b/i.test(question) ? 'headings' : 'anywhere';
  const hypothesisTesting = /(?<![\p{L}\p{N}])hypothesis\s+testing(?![\p{L}\p{N}])/u;
  const phrase = (quoted || (hypothesisTesting.test(lower) ? 'hypothesis testing' : terms.join(' '))).trim().toLowerCase().replace(/\s+/g, ' ');
  const exact = Boolean(quoted?.trim()) || phrase === 'hypothesis testing';
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactPhrase = exact ? new RegExp('(?<![\\p{L}\\p{N}])' + escaped + '(?![\\p{L}\\p{N}])', 'u') : null;
  const dateOnly = Boolean((from || to) && !phrase);
  return { from, to, dateField, dateOnly, types: types.length ? types : inferredTypes, mode, terms, phrase, exactPhrase, find: dateOnly || /\b(?:find|locate|where(?:'s| is)|which files|list files|show files|search)\b/i.test(question), breakdown: /\bfile.by.file\b/i.test(question) };
}

async function collect(scope, signal) {
  const paths = new Set();
  const entries = [];
  const skipped = [];
  let visited = 0;
  let limited = false;
  const visitedFolders = new Set();
  for (const location of scope.files || []) {
    if (paths.size >= MAX_FILES) { limited = true; break; }
    if (validLocation(location)) paths.add(path.resolve(location));
  }
  async function walk(folder) {
    signal.throwIfAborted();
    try {
      const { resolved } = await verifiedPath(folder, true);
      const identity = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
      if (visitedFolders.has(identity)) return;
      visitedFolders.add(identity);
      entries.push({ path: resolved, name: path.basename(resolved) || resolved, kind: 'Folder' });
      for await (const item of await fs.promises.opendir(resolved)) {
        signal.throwIfAborted();
        if (++visited > MAX_ENTRIES || paths.size >= MAX_ENTRIES) { limited = true; break; }
        const location = path.join(resolved, item.name);
        if (item.isDirectory()) {
          entries.push({ path: location, name: item.name, kind: 'Folder' });
          if (scope.recursive) await walk(location);
        }
        if (item.isFile()) {
          paths.add(location);
          try { entries.push({ path: location, name: item.name, kind: 'File', size: (await fs.promises.lstat(location)).size }); } catch { /* The file may disappear during enumeration. */ }
        }
        if (item.isSymbolicLink()) skipped.push({ path: location, name: item.name, reason: 'Link skipped.' });
        if (limited) break;
      }
    } catch {
      signal.throwIfAborted();
      skipped.push({ path: folder, name: path.basename(folder), reason: 'Folder could not be read. Check OS access permissions and that it still exists.' });
    }
  }
  const roots = [...new Set([...(scope.folder ? [scope.folder] : []), ...(scope.folders || [])])];
  for (const folder of roots) { signal.throwIfAborted(); if (limited) break; await walk(folder); }
  return { paths, entries, skipped, limited };
}

function matchLine(line, criteria) {
  const text = line.toLowerCase().replace(/\s+/g, ' ');
  const { phrase, exactPhrase } = criteria;
  if (exactPhrase) return exactPhrase.test(text) ? { score: 10, key: phrase } : { score: 0, key: '' };
  if (phrase && text.includes(phrase)) return { score: 10, key: phrase };
  const position = criteria.terms.map(term => [term, text.indexOf(term)]).filter(([, at]) => at >= 0);
  if (position.length) return { score: position.length === criteria.terms.length && criteria.terms.length > 1 ? 6 : 2, key: position[0][0] };
  for (const concept of RELATED_CONCEPTS) {
    if (!concept.query.test(phrase)) continue;
    const match = text.match(concept.evidence);
    if (match) return { score: concept.score, key: match[0] };
  }
  return { score: 0, key: '' };
}

function formatExcerpt(text, key) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const start = Math.max(0, clean.toLowerCase().indexOf(key) - 55);
  return (start ? '…' : '') + clean.slice(start, start + 240) + (clean.length > start + 240 ? '…' : '');
}

async function spotlightDates(location, signal) {
  if (process.platform !== 'darwin') return {};
  try {
    const output = await runTool('/usr/bin/mdls', ['-name', 'kMDItemDateAdded', '-name', 'kMDItemDownloadedDate', location], undefined, signal, 4096, 1500);
    const fields = {};
    for (const [, field, value] of output.toString().matchAll(/^(kMDItem\w+)\s*=\s*(\([^)]*\)|[^\r\n]*)/gm)) {
      fields[field] = (value.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} [+-]\d{4}/g) || [])
        .map(date => Date.parse(date.replace(' ', 'T').replace(' ', ''))).filter(Number.isFinite);
    }
    return { added: fields.kMDItemDateAdded?.[0], downloaded: fields.kMDItemDownloadedDate || [] };
  } catch {
    signal.throwIfAborted();
    return {};
  }
}

async function fileDate(location, stat, criteria, signal) {
  const inRange = time => Number.isFinite(time) && (!criteria.from || time >= criteria.from.getTime()) &&
    (!criteria.to || time < criteria.to.getTime());
  if (criteria.dateField === 'added') {
    const { added, downloaded = [] } = await spotlightDates(location, signal);
    if (added !== undefined) return inRange(added) ? { time: added, label: 'Date added' } : null;
    if (downloaded.length) {
      const time = Math.min(...downloaded);
      return inRange(time) ? { time, label: 'Download date' } : null;
    }
    if (!(stat.birthtimeMs > 0)) return { unavailable: true };
    return inRange(stat.birthtimeMs) ? { time: stat.birthtimeMs, label: 'Creation date (fallback)' } : null;
  }
  if (inRange(stat.mtimeMs)) return { time: stat.mtimeMs, label: 'Modified date' };
  if (criteria.dateField === 'modified') return null;
  const { downloaded = [] } = await spotlightDates(location, signal);
  const time = downloaded.find(inRange);
  return time === undefined ? null : { time, label: 'Download date' };
}

async function search(question, scope, filters, signal, env = process.env, progress = () => {}, previousTerms = []) {
  const criteria = parseQuery(question, filters, previousTerms);
  const listing = await collect(scope, signal);
  const matches = [];
  const checked = [];
  const unchecked = listing.skipped;
  let limited = listing.limited;
  let attempted = 0;
  for (const location of listing.paths) {
    signal.throwIfAborted();
    const name = path.basename(location);
    if (criteria.types.length && !criteria.types.includes(path.extname(location).slice(1).toLowerCase())) continue;
    if (attempted >= MAX_FILES) { limited = true; break; }
    let stat;
    try { ({ stat } = await verifiedPath(location)); }
    catch { attempted++; unchecked.push({ path: location, name, reason: 'File could not be opened safely.' }); continue; }
    const source = { path: location, name };
    const date = criteria.from || criteria.to ? await fileDate(location, stat, criteria, signal) : null;
    if (date?.unavailable) {
      attempted++;
      unchecked.push({ ...source, reason: 'No added, downloaded, or creation date is available.' });
      continue;
    }
    if ((criteria.from || criteria.to) && !date) continue;
    attempted++;
    if (criteria.dateOnly) {
      const text = new Date(date.time).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
      checked.push(source);
      matches.push({ ...source, confidence: true, excerpts: [{ text, location: date.label, key: '' }] });
      progress(attempted);
      continue;
    }
    const nameMatch = matchLine(name.replace(/[_-]/g, ' '), criteria);
    let lines = [];
    if (criteria.mode !== 'names') {
      try {
        const result = await extract(location, signal, env);
        lines = result.lines;
        if (result.partial || !lines.length) unchecked.push({ ...source, reason: result.partial ? 'Some content could not be checked.' : 'No searchable text was found.' });
      } catch (error) {
        signal.throwIfAborted();
        unchecked.push({ ...source, reason: error.message.startsWith('ENOENT') ? 'Local PDF or OCR helper is unavailable.' : error.message.slice(0, 180) });
      }
    }
    if (criteria.mode === 'names' || lines.length) checked.push(source);
    const candidates = lines.filter(line => criteria.mode !== 'headings' || line.heading).map(line => ({ ...line, ...matchLine(line.text, criteria) }));
    if (criteria.mode !== 'headings' && nameMatch.score) candidates.push({ text: name, location: 'Filename', ...nameMatch, key: name.toLowerCase().includes(nameMatch.key) ? nameMatch.key : '' });
    candidates.sort((a, b) => b.score - a.score || Number(Boolean(b.heading)) - Number(Boolean(a.heading)));
    const selected = candidates.filter(line => line.score).slice(0, 3);
    if (!selected.length && !criteria.exactPhrase && criteria.mode !== 'headings' && (!criteria.find || !criteria.terms.length) && lines.length) {
      selected.push({ ...lines[0], score: 0, key: '' });
    }
    if (selected.length || (criteria.mode === 'names' && !criteria.exactPhrase && !criteria.terms.length)) {
      const confident = (selected[0]?.score || 0) >= 6 || (criteria.terms.includes('statistics') && selected.filter(line => line.score === 4).length >= 2);
      const excerpts = selected.map(line => ({
        text: formatExcerpt(line.context && (line.heading || line.text.length < 65) ? line.text + ' · ' + line.context : line.text, line.key),
        key: line.key, location: line.location, heading: Boolean(line.heading)
      }));
      matches.push({ ...source, confidence: confident, excerpts });
    }
    progress(attempted);
  }
  matches.sort((a, b) => Number(a.confidence) - Number(b.confidence) || a.name.localeCompare(b.name));
  return { matches, checked, unchecked: unchecked.slice(0, MAX_FILES), limited, find: criteria.find, breakdown: criteria.breakdown, mode: criteria.mode, terms: criteria.terms };
}

// Context assembly deliberately does not rank or discard files using question keywords.
async function readContext(scope, signal, env = process.env, progress = () => {}) {
  const listing = await collect(scope, signal), sources = [], checked = [], unchecked = [...listing.skipped];
  let remaining = 48000, limited = listing.limited;
  const candidates = [...listing.paths];
  if ((scope.folder || scope.folders?.length) && listing.entries.length) {
    const rows = listing.entries.slice(0, 500).map(item => `${item.kind}\t${item.path}${item.size === undefined ? '' : `\t${item.size} bytes`}`);
    const listingText = `Approved folder listing (names, paths, and file sizes only; file contents are not included here):\n${rows.join('\n')}${listing.entries.length > rows.length ? `\n… ${listing.entries.length - rows.length} more entries omitted.` : ''}`;
    sources.push({ id: 1, path: scope.folder || scope.folders[0], name: 'Folder contents', isFolder: true, size: listingText.length, truncated: listing.entries.length > rows.length, excerpts: [{ text: listingText, location: 'Direct folder listing', key: '' }] });
    checked.push({ path: scope.folder || scope.folders[0], name: 'Folder contents' });
    remaining -= listingText.length;
  }
  const perFile = Math.min(8000, Math.max(600, Math.floor(48000 / Math.max(1, Math.min(candidates.length, 80)))));
  for (const location of candidates.slice(0, MAX_FILES)) {
    signal.throwIfAborted();
    const name = path.basename(location);
    if (remaining <= 0) { limited = true; break; }
    try {
      const { stat } = await verifiedPath(location);
      const extracted = await extract(location, signal, env);
      const text = extracted.lines.map(line => line.text).join('\n').trim();
      checked.push({ path: location, name });
      if (!text) { unchecked.push({ path: location, name, reason: IMAGES.has(path.extname(location).toLowerCase()) ? 'No readable text was found in this image. Chat currently uses OCR, rather than visual image analysis.' : 'No extractable text.' }); continue; }
      const excerpt = text.slice(0, Math.min(perFile, remaining)); remaining -= excerpt.length;
      sources.push({ id: sources.length + 1, path: location, name, size: stat.size, truncated: Boolean(extracted.partial || excerpt.length < text.length), excerpts: [{ text: excerpt, location: 'File content', key: '' }] });
    } catch (error) {
      signal.throwIfAborted();
      const reason = ['EACCES', 'EPERM'].includes(error.code) ? 'The operating system denied file access. Check permissions for Sorlo or the app launching it.'
        : ['ENOENT', 'ENOTDIR'].includes(error.code) ? 'This file is no longer available at its attached path.' : error.message.slice(0, 240);
      unchecked.push({ path: location, name, reason });
    }
    progress(checked.length + unchecked.length);
  }
  if (candidates.length > MAX_FILES || sources.some(source => source.truncated)) limited = true;
  const result = { matches: sources.map(source => ({ ...source, confidence: true })), checked, unchecked, limited, find: false, breakdown: false, mode: 'anywhere', topic: '', context: true };
  return { sources, result, omitted: Math.max(0, candidates.length - sources.length), limited };
}

module.exports = { extract, search, validLocation, verifiedPath, parseQuery, AskSorloDateError, readContext };
