'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { moveItem, renameItem, validPath } = require('./file-service');
const { isTextFile } = require('./preview-service');

const MAX_TEXT_BYTES = 1024 * 1024;
const MAX_CREATE_BYTES = 32 * 1024;
const MAX_EDIT_BYTES = 16 * 1024;
const MAX_UNDO_FILE_BYTES = 256 * 1024 * 1024;
const hash = value => createHash('sha256').update(value).digest('hex');

async function digestFile(location) {
  const handle = await fs.open(location, 'r');
  const digest = createHash('sha256'), buffer = Buffer.alloc(64 * 1024);
  try {
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (!bytesRead) break;
      digest.update(buffer.subarray(0, bytesRead));
    }
    return digest.digest('hex');
  } finally { await handle.close(); }
}

async function replaceAtomically(location, content, mode) {
  const temporary = path.join(path.dirname(location), '.' + path.basename(location) + '.sorlo-' + randomUUID() + '.tmp');
  try {
    await fs.writeFile(temporary, content, { flag: 'wx', mode: mode & 0o777 });
    await fs.rename(temporary, location);
  } finally { await fs.rm(temporary, { force: true }).catch(() => {}); }
}

function inside(parent, candidate) {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function scopeAllows(location, scope, mode = 'file') {
  const target = path.resolve(location);
  const files = (scope.files || []).map(value => path.resolve(value));
  const folders = [...(scope.folder ? [scope.folder] : []), ...(scope.folders || [])].map(value => path.resolve(value));
  if (mode === 'file' && files.includes(target)) return true;
  return folders.some(root => {
    const candidate = mode === 'create' ? path.dirname(target) : target;
    if (!inside(root, candidate)) return false;
    const relative = path.relative(root, candidate);
    if (mode === 'create' || mode === 'folder') return scope.recursive || relative === '';
    return scope.recursive || relative === '' || !relative.includes(path.sep);
  });
}

async function assertNoSymlinkPath(location, includeLeaf = true) {
  const resolved = path.resolve(location), root = path.parse(resolved).root;
  const parts = resolved.slice(root.length).split(path.sep).filter(Boolean);
  let current = root;
  const end = includeLeaf ? parts.length : Math.max(0, parts.length - 1);
  for (const part of parts.slice(0, end)) {
    current = path.join(current, part);
    const stat = await fs.lstat(current);
    if (stat.isSymbolicLink()) throw new Error('Sorlo cannot change a file through a symbolic link.');
  }
}

async function readTextFile(location) {
  const stat = await fs.lstat(location);
  if (stat.isSymbolicLink() || !stat.isFile() || !isTextFile(location)) throw new Error('Ask Sorlo can edit supported text files only.');
  if (stat.size > MAX_TEXT_BYTES) throw new Error('This file is too large for a safe Ask Sorlo edit.');
  const content = await fs.readFile(location);
  if (content.includes(0)) throw new Error('Ask Sorlo can edit text files only.');
  const text = content.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(content)) throw new Error('This file is not valid UTF-8 text and cannot be safely edited.');
  return { stat, buffer: content, text, digest: hash(content) };
}

function validateArguments(name, args) {
  const keys = { create_file: ['path', 'content'], edit_file: ['path', 'old_text', 'new_text'], move_file: ['path', 'destination_folder'], rename_file: ['path', 'new_name'], delete_file: ['path'] }[name];
  if (!keys || Object.keys(args).length !== keys.length || keys.some(key => typeof args[key] !== 'string' || args[key].length > MAX_TEXT_BYTES)) throw new Error('The proposed file operation has invalid or oversized arguments.');
  for (const key of ['path', 'destination_folder']) if (!args[key] || !validPath(args[key]) || !path.isAbsolute(args[key])) throw new Error('File tools require full local paths.');
  if (name === 'rename_file' && (!args.new_name.trim() || args.new_name.length > 255 || /[\\/\0]/.test(args.new_name) || args.new_name !== path.basename(args.new_name) || ['.', '..'].includes(args.new_name))) throw new Error('Enter a valid new file name without a path.');
  for (const key of ['content', 'old_text']) if (Object.hasOwn(args, key) && !args[key].length) throw new Error('The proposed file operation has empty content.');
}

function createFileTools({ accessStore, trashItem }) {
  async function authorize(location, isFolder, temporary) {
    if (temporary) return;
    const result = await accessStore.authorize(isFolder ? { folders: [location] } : { files: [location] });
    if (result.blocked) throw new Error('This item is locked for Ask Sorlo. Unlock it in the attachment chip before asking for a change.');
  }

  async function prepare(name, args, { scope, temporaryAccess }) {
    validateArguments(name, args);
    const target = path.resolve(args.path);
    if (name === 'create_file') {
      if (Buffer.byteLength(args.content) > MAX_CREATE_BYTES) throw new Error('New files are limited to 32 KB per change.');
      if (!scopeAllows(target, scope, 'create')) throw new Error('New files must be created inside an attached folder.');
      const parent = path.dirname(target);
      await authorize(parent, true, temporaryAccess);
      await assertNoSymlinkPath(parent);
      const parentStat = await fs.stat(parent);
      if (!parentStat.isDirectory()) throw new Error('The destination is not a folder.');
      try { await fs.lstat(target); throw new Error('That path already exists. Sorlo will not overwrite it.'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      return { name, preview: { action: 'Create file', path: target, newText: args.content }, execute: async () => {
        await assertNoSymlinkPath(parent);
        const handle = await fs.open(target, 'wx', 0o600);
        try { await handle.writeFile(args.content, 'utf8'); await handle.sync(); }
        catch (error) { await handle.close().catch(() => {}); await fs.rm(target, { force: true }).catch(() => {}); throw error; }
        await handle.close();
        const createdDigest = hash(Buffer.from(args.content, 'utf8'));
        return { ok: true, summary: 'Created ' + target, undo: async () => {
          const current = await fs.lstat(target);
          if (current.isSymbolicLink() || !current.isFile() || await digestFile(target) !== createdDigest) throw new Error('The new file changed after this edit. It was left untouched.');
          await trashItem(target);
          return { summary: 'Moved the created file to Trash: ' + target };
        } };
      } };
    }
    if (!scopeAllows(target, scope)) throw new Error('This file is outside the attached file and folder scope.');
    await authorize(target, false, temporaryAccess);
    await assertNoSymlinkPath(target);
    if (name === 'delete_file' || name === 'move_file' || name === 'rename_file') {
      const stat = await fs.lstat(target);
      if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('Only regular files can be moved or deleted with Ask Sorlo.');
      const snapshot = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}`;
      const unchanged = async () => {
        const latest = await fs.lstat(target);
        if (latest.isSymbolicLink() || !latest.isFile() || `${latest.dev}:${latest.ino}:${latest.size}:${latest.mtimeMs}` !== snapshot) throw new Error('The file changed after the preview. Nothing was changed.');
      };
      if (name === 'delete_file') return { name, preview: { action: 'Move to Trash', path: target }, execute: async () => {
        await unchanged(); await trashItem(target);
        return { ok: true, summary: 'Moved to Trash: ' + target };
      } };
      if (name === 'rename_file') {
        if (stat.size > MAX_UNDO_FILE_BYTES) throw new Error('Files over 256 MB cannot be renamed with Ask Sorlo.');
        const destination = path.join(path.dirname(target), args.new_name.trim());
        if (path.resolve(destination) === target) throw new Error('The file already has that name.');
        try { await fs.lstat(destination); throw new Error('That name already exists. Sorlo will not overwrite it.'); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
        const contentDigest = await digestFile(target);
        return { name, preview: { action: 'Rename file', path: target, destination }, execute: async () => {
          await unchanged();
          const renamed = await renameItem(target, args.new_name);
          return { ok: true, summary: renamed.destination, undo: async () => {
            try { await fs.lstat(target); throw new Error('The original name is now in use. The rename was left as-is.'); }
            catch (error) { if (error.code !== 'ENOENT') throw error; }
            if (await digestFile(destination) !== contentDigest) throw new Error('The renamed file changed after this edit. It was left untouched.');
            await renameItem(destination, path.basename(target));
            return { summary: 'Restored the name ' + path.basename(target) };
          } };
        } };
      }
      const destinationFolder = path.resolve(args.destination_folder);
      if (!scopeAllows(destinationFolder, scope, 'folder')) throw new Error('The destination must be an attached folder.');
      await authorize(destinationFolder, true, temporaryAccess);
      await assertNoSymlinkPath(destinationFolder);
      if (!(await fs.stat(destinationFolder)).isDirectory()) throw new Error('The move destination is not a folder.');
      const destination = path.join(destinationFolder, path.basename(target));
      try { await fs.lstat(destination); throw new Error('That destination already exists. Sorlo will not overwrite it.'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      if (stat.size > MAX_UNDO_FILE_BYTES) throw new Error('Files over 256 MB cannot be moved with Ask Sorlo.');
      const contentDigest = await digestFile(target);
      return { name, preview: { action: 'Move file', path: target, destination }, execute: async () => {
        await unchanged();
        const moved = await moveItem(target, destinationFolder);
        return { ok: true, summary: moved.destination, undo: async () => {
          try { await fs.lstat(target); throw new Error('The original location now contains an item. The move was left as-is.'); }
          catch (error) { if (error.code !== 'ENOENT') throw error; }
          if (await digestFile(destination) !== contentDigest) throw new Error('The moved file changed after this edit. It was left untouched.');
          await moveItem(destination, path.dirname(target));
          return { summary: 'Moved the file back to ' + target };
        } };
      } };
    }
    const current = await readTextFile(target);
    if (name === 'edit_file') {
      const { old_text: oldText, new_text: newText } = args;
      if (!oldText || Buffer.byteLength(oldText) > MAX_EDIT_BYTES || Buffer.byteLength(newText) > MAX_EDIT_BYTES) throw new Error('Text replacements are limited to 16 KB each.');
      const first = current.text.indexOf(oldText);
      if (first < 0 || current.text.indexOf(oldText, first + oldText.length) >= 0) throw new Error('The proposed original text must match exactly once. The file may have changed; ask Sorlo to reread it.');
      const next = current.text.slice(0, first) + newText + current.text.slice(first + oldText.length);
      if (Buffer.byteLength(next) > MAX_TEXT_BYTES) throw new Error('Edited files are limited to 1 MB.');
      const before = current.text.slice(Math.max(0, first - 240), Math.min(current.text.length, first + oldText.length + 240));
      const after = next.slice(Math.max(0, first - 240), Math.min(next.length, first + newText.length + 240));
      return { name, preview: { action: 'Edit file', path: target, oldText: before, newText: after }, execute: async () => {
        const check = await readTextFile(target);
        if (check.digest !== current.digest) throw new Error('The file changed after the preview. Nothing was edited; ask Sorlo to prepare a new change.');
        const nextBuffer = Buffer.from(next, 'utf8');
        await replaceAtomically(target, nextBuffer, current.stat.mode);
        const nextDigest = hash(nextBuffer);
        return { ok: true, summary: 'Edited ' + target, undo: async () => {
          if (await digestFile(target) !== nextDigest) throw new Error('The file changed after this edit. It was left untouched.');
          await replaceAtomically(target, current.buffer, current.stat.mode);
          return { summary: 'Restored the earlier contents of ' + target };
        } };
      } };
    }
    throw new Error('Unsupported file tool.');
  }
  return { prepare };
}

module.exports = { createFileTools, scopeAllows };
