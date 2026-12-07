'use strict';

const path = require('node:path');
const { validateDraft, location, portableName, defaultEdges } = require('./schema');
const { metadataReader } = require('./reader');

// These dependencies expose inspection and planning only; no operation executor exists.
async function planRule(source, rule, reader) {
  if (rule.action === 'delete') throw new Error('Delete execution is not connected yet.');
  if (rule.action === 'unzip') throw new Error('Unzip extraction is not connected yet.');
  if (rule.action === 'ai-categorize') throw new Error('AI Conditions execution is not connected yet.');
  if (rule.action === 'ai-action') throw new Error('AI Action execution is not connected yet.');
  if (rule.filenameInput) throw new Error('A filename data input must be resolved before planning a Rename.');
  const name = path.basename(source);
  const destinationDirectory = rule.action === 'rename' ? path.dirname(source) : (await reader.directory(rule.destination)).path;
  const nextName = rule.action === 'rename' ? rule.prefix + name : name;
  if (!portableName(nextName)) throw new Error('The proposed filename is not portable to Windows and macOS.');
  const destination = path.join(destinationDirectory, nextName);
  if (destination === source) return { destination, status: 'unchanged', reason: 'The proposed path is unchanged.' };
  if (await reader.exists(destination)) return { destination, status: 'conflict', reason: 'An item already exists at the proposed destination. Nothing will be replaced.' };
  return { destination, status: 'proposed', reason: 'Shadow preview only. No files will be changed.' };
}
async function previewTask(input, samples, { reader = metadataReader, planner = planRule } = {}) {
  const draft = validateDraft(input);
  if (draft.edges?.some(edge => edge.from.startsWith('data:'))) throw new Error('Variable folder inputs are saved drafts. Folder variable resolution is not connected to previews yet.');
  if (draft.rules.some(rule => rule.action === 'delete')) throw new Error('Delete is a saved draft. Trash/Recycle Bin execution and confirmation are not connected yet.');
  if (draft.rules.some(rule => rule.action === 'unzip')) throw new Error('Unzip is a saved draft. Archive extraction and folder output resolution are not connected to previews yet.');
  if (draft.rules.some(rule => rule.action === 'ai-categorize')) throw new Error('AI Conditions is a saved draft. Ask Sorlo categorization is not connected to previews yet.');
  if (draft.edges?.some(edge => edge.port && draft.rules.some(rule => rule.action === 'copy' && edge.from === 'action:' + rule.id))) throw new Error('Copy output branches are saved drafts. Original/copied file resolution is not connected to previews yet.');
  if (draft.edges?.some(edge => edge.input === 'destination')) throw new Error('Connected folder destinations are saved drafts. Folder input resolution is not connected to previews yet.');
  if (draft.rules.some(rule => rule.action === 'ai-action')) throw new Error('AI Action is a saved draft. Ask Sorlo action planning is not connected to previews yet.');
  if (draft.logicNodes?.length) throw new Error('Logic nodes are saved drafts. Loop execution is not connected to previews yet.');
  const dataInput = draft.rules.find(rule => rule.filenameInput);
  if (dataInput) {
    const source = draft.dataNodes?.find(node => node.id === dataInput.filenameInput.nodeId);
    throw new Error(!source ? 'Connect a data source to the Rename filename input before previewing.' : source.type === 'variable' ? 'Variable filename inputs are saved drafts. Variable resolution is not connected to previews yet.' : 'AI Response is a draft data input. Ask Sorlo generation is not connected yet, so this Rename cannot be previewed.');
  }
  if (draft.nodes && (!draft.nodes.includes('trigger') || !draft.rules.length)) throw new Error('Add a starting event and an action from the toolbox before previewing.');
  if (draft.nodes && draft.rules.some(rule => !draft.nodes.includes('action:' + rule.id))) throw new Error('A destination node has no action connected. Add an action before previewing.');
  if (draft.edges) {
    const key = edges => edges.map(edge => edge.from + '>' + edge.to).sort().join('\n');
    if (key(draft.edges) !== key(defaultEdges(draft))) throw new Error('This custom branch layout is a saved draft. Preview currently supports a starting event, optional file-type routing, and independent actions.');
  }
  if (draft.conditions?.some(condition => draft.edges.filter(edge => edge.conditionId === condition.id).length > 1)) throw new Error('This custom branch layout is a saved draft. Preview supports one next step per condition.');
  if (!Array.isArray(samples) || samples.length < 1 || samples.length > 100 || samples.some(sample => typeof sample !== 'string')) throw new Error('Choose between 1 and 100 sample files.');
  const fallback = draft.edges?.find(edge => edge.from === 'route' && edge.branch === 'otherwise');
  const fallbackRule = draft.rules.find(rule => fallback && [ 'action:' + rule.id, 'destination:' + rule.id ].includes(fallback.to));
  const orderedRules = fallbackRule ? [...draft.rules.filter(rule => rule.id !== fallbackRule.id), fallbackRule] : draft.rules;
  const scope = (await reader.directory(draft.scope)).path;
  const results = [];
  const reserved = new Set();
  const seen = new Set();
  for (const sample of samples) {
    const source = sample;
    try {
      const resolved = location(sample);
      if (path.dirname(resolved) !== scope) throw new Error('Samples must be directly inside the selected folder.');
      if (seen.has(resolved)) throw new Error('This sample was selected more than once.');
      seen.add(resolved);
      const file = await reader.file(resolved);
      if (path.dirname(file.path) !== scope) throw new Error('The sample is outside the selected folder.');
      const extension = path.extname(file.path).slice(1).toLowerCase();
      let rule;
      if (draft.nodes && !draft.nodes.includes('route')) {
        const edge = draft.edges?.find(item => item.from === 'trigger' && (item.to.startsWith('action:') || item.to.startsWith('destination:')));
        rule = edge && draft.rules.find(item => item.id === edge.to.slice(edge.to.indexOf(':') + 1));
        if (!rule) { results.push({ source, status: 'skipped', reason: 'No action is connected to this starting event.' }); continue; }
      } else if (draft.conditions) {
        const condition = draft.conditions.find(item => item.type === 'match' && (item.extensions.includes('*') || item.extensions.includes(extension))) || draft.conditions.find(item => item.type === 'otherwise');
        const edge = condition && draft.edges.find(edge => edge.from === 'route' && edge.conditionId === condition.id);
        rule = edge && draft.rules.find(item => ['action:' + item.id, 'destination:' + item.id].includes(edge.to));
        if (condition && !rule) { results.push({ source, status: 'skipped', reason: edge?.to === 'skip' ? 'The matching condition keeps this file in place.' : 'The matching condition has no next action connected.' }); continue; }
      } else rule = orderedRules.find(candidate => candidate.extensions.includes('*') || candidate.extensions.includes(extension));
      if (!rule) { results.push({ source, status: 'skipped', reason: 'No extension rule matched.' }); continue; }
      const proposal = await planner(file.path, rule, reader);
      const result = { source, ...proposal, action: rule.action, ruleId: rule.id };
      const key = result.destination && (process.platform === 'win32' ? result.destination.toLowerCase() : result.destination);
      if (result.status === 'proposed' && reserved.has(key)) { result.status = 'conflict'; result.reason = 'Another sample proposes the same destination.'; }
      if (result.status === 'proposed') reserved.add(key);
      results.push(result);
    } catch (error) { results.push({ source, status: 'error', reason: error.message || 'The sample could not be inspected.' }); }
  }
  const summary = { proposed: 0, skipped: 0, unchanged: 0, conflict: 0, error: 0 };
  for (const result of results) summary[result.status]++;
  return { status: 'previewed', results, summary };
}
module.exports = { previewTask, planRule };
