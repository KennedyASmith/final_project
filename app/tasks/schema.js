'use strict';

const path = require('node:path');
const { presets: textHarnesses, validateAttemptLimit } = require('./text-harness');
const portTypes = require('./port-types');
const { validateCategories } = require('./category-harness');
const MAX_RULES = 50;
function plain(value) { return value && typeof value === 'object' && !Array.isArray(value); }
function keys(value, allowed) { if (Object.keys(value).some(key => !allowed.includes(key))) throw new Error('Unsupported task field.'); }
function identifier(value) { return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value); }
function location(value) {
  if (typeof value !== 'string' || !value || value.length > 4096 || value.includes('\0') || !path.isAbsolute(value) || /^[\\/]{2}[?.][\\/]/.test(value)) throw new Error('Choose an absolute folder path.');
  return path.resolve(value);
}
function portableName(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 255 && !/[<>:"/\\|?*\x00-\x1f]/.test(value) && !/[ .]$/.test(value) && value !== '.' && value !== '..' && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value);
}
function validatePermissions(value = { read: false, write: false }) {
  if (!plain(value)) throw new Error('AI permissions must specify Read and Write.');
  keys(value, ['read', 'write']);
  if (typeof value.read !== 'boolean' || typeof value.write !== 'boolean') throw new Error('AI Read and Write permissions must be boolean values.');
  return { read: value.read, write: value.write };
}
function validatePrompt(value) {
  if (typeof value !== 'string' || value.length > 4000 || value.includes('\0')) throw new Error('Use a prompt of at most 4000 characters.');
  return value;
}
function validateTrigger(input = { type: 'manual' }) {
  if (!plain(input)) throw new Error('Choose a starting event.');
  const simple = ['manual', 'folder-added', 'file-added', 'file-changed', 'computer-startup'];
  if (simple.includes(input.type)) { keys(input, ['type']); return { type: input.type }; }
  if (input.type === 'interval') {
    keys(input, ['type', 'minutes']);
    if (!Number.isSafeInteger(input.minutes) || input.minutes < 1 || input.minutes > 525600) throw new Error('Enter an interval from 1 to 525600 minutes.');
    return { type: 'interval', minutes: input.minutes };
  }
  if (input.type === 'daily') {
    keys(input, ['type', 'time', 'timeZone']);
    if (typeof input.time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new Error('Choose a valid daily time.');
    if (typeof input.timeZone !== 'string' || !input.timeZone || input.timeZone.length > 100) throw new Error('Choose a valid IANA time zone.');
    try { new Intl.DateTimeFormat('en', { timeZone: input.timeZone }); } catch { throw new Error('Choose a valid IANA time zone, such as America/Chicago.'); }
    return { type: 'daily', time: input.time, timeZone: input.timeZone };
  }
  throw new Error('Unsupported starting event.');
}
function defaultEdges(draft) {
  const nodes = new Set(draft.nodes || ['trigger', 'route', 'skip', ...draft.rules.flatMap(rule => ['destination:' + rule.id, 'action:' + rule.id])]);
  const edges = [];
  const add = (from, to) => { if (nodes.has(from) && nodes.has(to)) edges.push({ from, to }); };
  const routed = nodes.has('route');
  if (routed) add('trigger', 'route');
  for (const rule of draft.rules) {
    const source = routed ? 'route' : 'trigger';
    if (nodes.has('destination:' + rule.id)) { add(source, 'destination:' + rule.id); add('destination:' + rule.id, 'action:' + rule.id); }
    else add(source, 'action:' + rule.id);
  }
  const fallback = draft.edges?.find(edge => edge.from === 'route' && edge.branch === 'otherwise');
  if (routed && (draft.conditions ? draft.edges?.some(edge => edge.from === 'route' && edge.to === 'skip') : !fallback || fallback.to === 'skip')) add('route', 'skip'); return edges;
}
function validateEdges(edges, nodes, rules, conditions, logicNodes, trigger, dataNodes) {
  if (!nodes || !Array.isArray(edges) || edges.length > 200) throw new Error('Invalid task connections.');
  const seen = new Set(), adjacency = new Map(nodes.map(id => [id, []]));
  const result = edges.map(edge => {
    if (!plain(edge)) throw new Error('Invalid task connection.');
    keys(edge, ['from', 'to', 'branch', 'conditionId', 'port', 'input']);
    if (edge.input !== undefined && edge.input !== 'destination') throw new Error('Choose a valid node input.');
    const { from, to } = edge;
    if (!adjacency.has(from) || !adjacency.has(to) || from === to || to === 'trigger' || from === 'skip' || (from.startsWith('data:') && !dataNodes?.some(node => 'data:' + node.id === from && portTypes.dataOutputType(node) === 'folder')) || to.startsWith('data:')) throw new Error('Connections must join valid output and input nodes in the same flow.');
    if (rules.some(rule => rule.action === 'delete' && from === 'action:' + rule.id)) throw new Error('Delete is a terminal action and has no output.');
    const loop = logicNodes?.find(node => 'logic:' + node.id === from);
    const outputs = from === 'trigger' ? portTypes.eventOutputs(trigger) : portTypes.actionOutputs({ rules }, from);
    const categorize = rules.some(rule => rule.action === 'ai-categorize' && from === 'action:' + rule.id);
    if (loop ? !['body', 'done'].includes(edge.port) : categorize ? !outputs.some(output => output.port === edge.port) : outputs.length ? edge.port !== undefined && !outputs.some(output => output.port === edge.port) : edge.port !== undefined) throw new Error('Choose a valid output port for this node.');
    const condition = conditions?.find(item => item.id === edge.conditionId);
    if (edge.conditionId !== undefined && (from !== 'route' || !condition)) throw new Error('Choose a condition from this node.');
    if (conditions && from === 'route' && !condition) throw new Error('Every conditional connection needs a condition row.');
    if (condition && edge.branch !== condition.type) throw new Error('The connection outcome must match its condition.');
    const key = from + '>' + to + ':' + (edge.conditionId || '') + ':' + (edge.port || '') + ':' + (edge.input || 'flow');
    if (seen.has(key)) throw new Error('Duplicate task connection.');
    if (edge.branch !== undefined) {
      if (from !== 'route' || !['match', 'otherwise'].includes(edge.branch)) throw new Error('Conditional outcomes belong to a condition node.');
      const rule = rules.find(rule => to === 'action:' + rule.id || to === 'destination:' + rule.id);
      if (edge.branch === 'match' && !rule && !logicNodes?.some(node => 'logic:' + node.id === to)) throw new Error('A matching outcome needs an action branch.');
      if (edge.branch === 'otherwise' && !condition && to !== 'skip' && (!rule || rule.extensions.length !== 1 || rule.extensions[0] !== '*')) throw new Error('An Otherwise action must cover unmatched files.');
    }
    seen.add(key); adjacency.get(from).push(to); return { from, to, ...(edge.branch ? { branch: edge.branch } : {}), ...(condition ? { conditionId: condition.id } : {}), ...(edge.port ? { port: edge.port } : {}), ...(edge.input ? { input: edge.input } : {}) };
  });
  if (!conditions && result.filter(edge => edge.from === 'route' && (edge.branch === 'otherwise' || edge.to === 'skip')).length > 1) throw new Error('A condition can have only one Otherwise outcome.');
  const visiting = new Set(), visited = new Set();
  function visit(id) {
    if (visiting.has(id)) throw new Error('Task connections cannot contain cycles.');
    if (visited.has(id)) return;
    visiting.add(id); for (const next of adjacency.get(id)) visit(next);
    visiting.delete(id); visited.add(id);
  }
  for (const id of nodes) visit(id);
  const destinations = new Set();
  for (const edge of result.filter(edge => edge.input === 'destination')) {
    if (destinations.has(edge.to)) throw new Error('A Move file destination accepts one folder connection.');
    destinations.add(edge.to);
    if (rules.find(rule => 'action:' + rule.id === edge.to)?.destination) throw new Error('Choose a folder connection or a literal destination, not both.');
  }
  const typeIssue = portTypes.graphIssue({ rules, logicNodes, trigger, dataNodes }, result);
  if (typeIssue) throw new Error(typeIssue);
  return result;
}
function validateDraft(input) {
  if (!plain(input)) throw new Error('Invalid task draft.');
  keys(input, ['schemaVersion', 'id', 'revision', 'updatedAt', 'name', 'scope', 'rules', 'mode', 'state', 'trigger', 'nodes', 'edges', 'conditions', 'dataNodes', 'logicNodes']);
  if (input.schemaVersion !== 1 || input.mode !== 'shadow' || input.state !== 'paused') throw new Error('Only paused shadow drafts are supported.');
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 120) throw new Error('Enter a task name of at most 120 characters.');
  if (input.id !== undefined && !identifier(input.id)) throw new Error('Invalid task ID.');
  if (input.revision !== undefined && (!Number.isSafeInteger(input.revision) || input.revision < 1)) throw new Error('Invalid task revision.');
  if (input.updatedAt !== undefined && (typeof input.updatedAt !== 'string' || input.updatedAt.length > 40 || !Number.isFinite(Date.parse(input.updatedAt)))) throw new Error('Invalid task timestamp.');
  if (!Array.isArray(input.rules) || input.rules.length > MAX_RULES) throw new Error('Use at most 50 rules.');
  let dataNodes;
  if (input.dataNodes !== undefined) {
    if (!Array.isArray(input.dataNodes) || input.dataNodes.length > 20) throw new Error('Use at most 20 data nodes.');
    const dataIds = new Set();
    dataNodes = input.dataNodes.map(node => {
      if (!plain(node)) throw new Error('Invalid data node.');
      keys(node, node.type === 'variable' ? ['id', 'type', 'name', 'variable'] : ['id', 'type', 'name', 'prompt', 'permissions']);
      if (!identifier(node.id) || dataIds.has(node.id) || !['ai-response', 'variable'].includes(node.type)) throw new Error('Data nodes need unique IDs and a supported type.');
      if (typeof node.name !== 'string' || !node.name.trim() || node.name.length > 80) throw new Error('Enter a data name of at most 80 characters.');
      if (node.type === 'variable') {
        if (!['file-count', 'folder-name', 'folder-path', 'file-name', 'file-stem', 'file-extension', 'file-path'].includes(node.variable)) throw new Error('Choose a supported folder or file variable.');
        dataIds.add(node.id); return { id: node.id, type: 'variable', name: node.name.trim(), variable: node.variable };
      }
      validatePrompt(node.prompt);
      dataIds.add(node.id); return { id: node.id, type: 'ai-response', name: node.name.trim(), prompt: node.prompt, permissions: validatePermissions(node.permissions) };
    });
  }
  let logicNodes;
  if (input.logicNodes !== undefined) {
    if (!Array.isArray(input.logicNodes) || input.logicNodes.length > 20) throw new Error('Use at most 20 logic nodes.');
    const ids = new Set();
    logicNodes = input.logicNodes.map(node => {
      if (!plain(node)) throw new Error('Invalid logic node.');
      keys(node, node.type === 'repeat' ? ['id', 'type', 'name', 'count'] : ['id', 'type', 'name', 'maxItems']);
      if (!identifier(node.id) || ids.has(node.id) || !['for-each-file', 'repeat'].includes(node.type)) throw new Error('Logic nodes need unique IDs and a supported loop type.');
      if (typeof node.name !== 'string' || !node.name.trim() || node.name.length > 80) throw new Error('Enter a logic name of at most 80 characters.');
      const value = node.type === 'repeat' ? node.count : node.maxItems;
      if (!Number.isSafeInteger(value) || value < 1 || value > (node.type === 'repeat' ? 1000 : 10000)) throw new Error('Choose a positive whole-number loop limit within the supported bounds.');
      ids.add(node.id); return { id: node.id, type: node.type, name: node.name.trim(), ...(node.type === 'repeat' ? { count: value } : { maxItems: value }) };
    });
  }
  const seen = new Set();
  const rules = input.rules.map(rule => {
    if (!plain(rule)) throw new Error('Invalid rule.');
    keys(rule, ['id', 'extensions', 'action', 'destination', 'prefix', 'filenameInput', ...(['ai-action', 'ai-categorize'].includes(rule.action) ? ['prompt', 'permissions'] : []), ...(rule.action === 'ai-categorize' ? ['categories', 'maxAttempts'] : [])]);
    if (!identifier(rule.id) || seen.has(rule.id)) throw new Error('Rules need unique IDs.');
    seen.add(rule.id);
    if (!['copy', 'move', 'rename', 'unzip', 'delete', 'ai-action', 'ai-categorize'].includes(rule.action)) throw new Error('Unsupported task action.');
    if (!Array.isArray(rule.extensions) || !rule.extensions.length || rule.extensions.length > 30 || rule.extensions.some(ext => typeof ext !== 'string' || !/^(?:\*|\.?[a-zA-Z0-9_-]{1,24})$/.test(ext))) throw new Error('Use extensions such as pdf, jpg, or *.');
    if (typeof rule.prefix !== 'string' || rule.prefix.length > 100 || /[<>:"/\\|?*\x00-\x1f]/.test(rule.prefix)) throw new Error('Use a filename prefix without path separators or reserved characters.');
    if (typeof rule.destination !== 'string') throw new Error('Invalid rule destination.');
    let filenameInput;
    if (rule.filenameInput !== undefined) {
      const binding = rule.filenameInput;
      if (rule.action !== 'rename' || !plain(binding)) throw new Error('Filename data inputs are supported on Rename actions only.');
      keys(binding, ['nodeId', 'output', 'preserveExtension', 'harness', 'maxAttempts']);
      if (binding.output !== 'text' || binding.preserveExtension !== true || binding.nodeId !== null && (!identifier(binding.nodeId) || !dataNodes?.some(node => node.id === binding.nodeId))) throw new Error('Choose a text output from a data node in this flow.');
      const harness = binding.harness === undefined ? 'clean-name' : binding.harness;
      if (!textHarnesses.some(item => item.id === harness)) throw new Error('Choose a supported text harness.');
      filenameInput = { nodeId: binding.nodeId, output: 'text', preserveExtension: true, harness, maxAttempts: validateAttemptLimit(binding.maxAttempts) };
    }
    return { ...(rule.action === 'ai-categorize' ? { categories: validateCategories(rule.categories), maxAttempts: validateAttemptLimit(rule.maxAttempts) } : {}), ...(['ai-action', 'ai-categorize'].includes(rule.action) ? { prompt: validatePrompt(rule.prompt), permissions: validatePermissions(rule.permissions) } : {}), ...(filenameInput ? { filenameInput } : {}), id: rule.id, extensions: [...new Set(rule.extensions.map(ext => ext.replace(/^\./, '').toLowerCase()))], action: rule.action, destination: !rule.destination ? '' : location(rule.destination), prefix: rule.prefix };
  });
  let nodes;
  if (input.nodes !== undefined) {
    const allowed = new Set(['trigger', 'route', 'skip', ...rules.flatMap(rule => ['destination:' + rule.id, 'action:' + rule.id]), ...(dataNodes || []).map(node => 'data:' + node.id), ...(logicNodes || []).map(node => 'logic:' + node.id)]);
    if (!Array.isArray(input.nodes) || input.nodes.length > 143 || new Set(input.nodes).size !== input.nodes.length || input.nodes.some(id => !allowed.has(id))) throw new Error('Invalid task nodes.');
    if (input.nodes.includes('trigger') && input.trigger === null) throw new Error('A starting-event node needs an event.');
    if (rules.some(rule => !input.nodes.includes('action:' + rule.id) && !input.nodes.includes('destination:' + rule.id))) throw new Error('Each rule needs an action or destination node.');
    nodes = [...input.nodes];
  }
  if (dataNodes && (!nodes || dataNodes.some(node => !nodes.includes('data:' + node.id)))) throw new Error('Each data source needs a visible data node.');
  if (logicNodes && (!nodes || logicNodes.some(node => !nodes.includes('logic:' + node.id)))) throw new Error('Each loop needs a visible logic node.');
  let conditions;
  if (input.conditions !== undefined) {
    if (!nodes?.includes('route') || !Array.isArray(input.conditions) || input.conditions.length > MAX_RULES || input.edges === undefined) throw new Error('Conditions need a condition node and explicit connections; use at most 50 rows.');
    const ids = new Set();
    conditions = input.conditions.map(condition => {
      if (!plain(condition)) throw new Error('Invalid condition.');
      keys(condition, ['id', 'type', 'extensions']);
      if (!identifier(condition.id) || ids.has(condition.id)) throw new Error('Conditions need unique IDs.');
      ids.add(condition.id);
      if (!['match', 'otherwise'].includes(condition.type) || !Array.isArray(condition.extensions)) throw new Error('Invalid condition type.');
      if (condition.type === 'otherwise' ? condition.extensions.length !== 0 : !condition.extensions.length || condition.extensions.length > 30 || condition.extensions.some(ext => typeof ext !== 'string' || !/^(?:\*|\.?[a-zA-Z0-9_-]{1,24})$/.test(ext))) throw new Error('Use file extensions such as pdf, jpg, or *.');
      return { id: condition.id, type: condition.type, extensions: [...new Set(condition.extensions.map(ext => ext.replace(/^\./, '').toLowerCase()))] };
    });
    if (conditions.filter(condition => condition.type === 'otherwise').length > 1) throw new Error('A condition node can have only one Otherwise row.');
  }
  const edges = input.edges === undefined ? undefined : validateEdges(input.edges, nodes, rules, conditions, logicNodes, input.trigger, dataNodes);
  return { ...(logicNodes ? { logicNodes } : {}), ...(dataNodes ? { dataNodes } : {}), ...(conditions ? { conditions } : {}), ...(edges ? { edges } : {}), ...(nodes ? { nodes } : {}), schemaVersion: 1, ...(input.id ? { id: input.id } : {}), ...(input.revision ? { revision: input.revision } : {}), ...(input.updatedAt ? { updatedAt: input.updatedAt } : {}), name: input.name.trim(), scope: location(input.scope), trigger: input.trigger === null && nodes ? null : validateTrigger(input.trigger), rules, mode: 'shadow', state: 'paused' };
}
module.exports = { validateDraft, location, portableName, identifier, validateTrigger, defaultEdges };
