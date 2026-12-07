'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { location } = require('./schema');

async function checkedPath(input, directory) {
  const resolved = location(input);
  const canonical = await fs.realpath(resolved);
  // Resolve aliases only in the native picker. Typed paths must not traverse links.
  const same = process.platform === 'win32' ? resolved.toLowerCase() === canonical.toLowerCase() : resolved === canonical;
  if (!same) throw new Error('Symbolic links and linked parent folders are not supported.');
  let current = path.parse(resolved).root;
  for (const segment of resolved.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    if ((await fs.lstat(current)).isSymbolicLink()) throw new Error('Symbolic links and linked parent folders are not supported.');
  }
  const stat = await fs.lstat(resolved);
  if (directory ? !stat.isDirectory() : !stat.isFile()) throw new Error(directory ? 'Choose an existing folder.' : 'Samples must be regular files.');
  return { path: canonical, size: stat.size, modified: stat.mtimeMs, identity: `${stat.dev}:${stat.ino}` };
}
const metadataReader = {
  directory: input => checkedPath(input, true),
  file: input => checkedPath(input, false),
  exists: async input => { try { await fs.lstat(input); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } }
};
module.exports = { metadataReader, checkedPath };
