'use strict';

const path = require('node:path');
const { validateDraft } = require('./schema');
const { metadataReader } = require('./reader');

// Executes graph control/data flow only. Filesystem actions return proposals; the
// operation executor is deliberately a separate stage.
async function runFlow(input, addedPath, { reader = metadataReader, classify } = {}) {
  const draft = validateDraft(input);
  const file = await reader.file(addedPath);
  if (path.dirname(file.path) !== draft.scope) throw new Error('The added file is outside this task folder.');
  const edges = draft.edges || [];
  const connected = (from, port) => edges.filter(edge => edge.from === from && (port === undefined || edge.port === port));
  const trace = [], outputs = new Map();
  const queue = [{ id: 'trigger', value: file.path, kind: 'file' }];
  let steps = 0;
  while (queue.length && steps++ < 1000) {
    const current = queue.shift(); trace.push({ node: current.id, input: current.value, kind: current.kind });
    if (current.id === 'trigger') {
      for (const edge of connected('trigger')) if (edge.port === 'file' || !edge.port) queue.push({ id: edge.to, value: file.path, kind: 'file' });
      continue;
    }
    if (current.id === 'route') {
      const rule = draft.rules.find(item => item.extensions.includes('*') || item.extensions.includes(path.extname(file.path).slice(1).toLowerCase()));
      const edge = edges.find(item => item.from === 'route' && (rule ? item.to === 'action:' + rule.id || item.to === 'destination:' + rule.id : item.branch === 'otherwise' || item.to === 'skip'));
      if (edge) queue.push({ id: edge.to, value: file.path, kind: 'file' });
      continue;
    }
    const rule = draft.rules.find(item => current.id === 'action:' + item.id || current.id === 'destination:' + item.id);
    const logic = draft.logicNodes?.find(item => current.id === 'logic:' + item.id);
    if (rule) {
      if (['ai-action', 'ai-categorize'].includes(rule.action) && classify) await classify({ rule, file: file.path, signal: undefined });
      trace.at(-1).action = rule.action; trace.at(-1).status = 'proposed';
      if (rule.action === 'unzip') outputs.set(current.id, { value: path.join(path.dirname(file.path), path.parse(file.path).name), kind: 'folder' });
      else if (rule.action === 'copy') { outputs.set(current.id + ':original', { value: file.path, kind: 'file' }); outputs.set(current.id + ':copied', { value: path.join(rule.destination, path.basename(file.path)), kind: 'file' }); }
      continue;
    }
    if (logic) {
      if (logic.type === 'for-each-file') {
        const folder = current.kind === 'folder' ? current.value : path.dirname(current.value);
        outputs.set(current.id + ':done', { value: folder, kind: 'folder' });
        const children = (await require('node:fs/promises').readdir(folder, { withFileTypes: true })).filter(item => item.isFile()).slice(0, logic.maxItems);
        for (const child of children) for (const edge of connected(current.id, 'body')) queue.push({ id: edge.to, value: path.join(folder, child.name), kind: 'file' });
      } else {
        outputs.set(current.id + ':done', { value: current.value, kind: current.kind });
        for (let index = 0; index < logic.count; index++) for (const edge of connected(current.id, 'body')) queue.push({ id: edge.to, value: current.value, kind: current.kind });
      }
    }
    for (const edge of connected(current.id)) {
      const output = outputs.get(current.id + ':' + (edge.port || '')) || outputs.get(current.id);
      if (output) queue.push({ id: edge.to, ...output });
    }
  }
  if (steps >= 1000) throw new Error('Task exceeded the execution step limit.');
  return { task: draft.name, trigger: file.path, trace };
}
module.exports = { runFlow };
