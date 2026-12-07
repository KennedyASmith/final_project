'use strict';

// Shared contracts for saved graphs, toolbox insertion, and drag connections.
((root) => {
  const entities = ['file', 'folder'];
  function eventOutputs(trigger) {
    if (['file-added', 'file-changed'].includes(trigger?.type)) return [
      { port: 'file', label: trigger.type === 'file-added' ? 'Added file' : 'Changed file', type: 'file' },
      { port: 'folder', label: 'Folder', type: 'folder' }
    ];
    return [{ port: 'folder', label: trigger?.type === 'folder-added' ? 'Added folder' : 'Folder', type: 'folder' }];
  }
  function dataOutputType(node) { return node?.type === 'variable' && node.variable === 'folder-path' ? 'folder' : 'text'; }
  function ruleFor(draft, id) { return draft.rules.find(rule => id === 'action:' + rule.id || id === 'destination:' + rule.id); }
  function actionOutputs(draft, id) {
    const rule = ruleFor(draft, id);
    if (id.startsWith('action:') && rule?.action === 'unzip') return [{ port: 'folder', label: 'Extracted folder', type: 'folder' }];
    if (id.startsWith('action:') && rule?.action === 'ai-categorize') return (rule.categories || []).map(category => ({ port: 'category:' + category.id, label: category.label, type: 'file' }));
    return id.startsWith('action:') && ruleFor(draft, id)?.action === 'copy' ? [
      { port: 'original', label: 'Original file', type: 'file' },
      { port: 'copied', label: 'Copied file', type: 'file' }
    ] : [];
  }
  function inputTypes(draft, id, input = 'flow') {
    if (input === 'destination') return id.startsWith('action:') && ruleFor(draft, id)?.action === 'move' ? ['folder'] : [];
    if (id === 'trigger' || id.startsWith('data:')) return [];
    const loop = draft.logicNodes?.find(node => id === 'logic:' + node.id);
    if (loop) return loop.type === 'for-each-file' ? ['folder'] : entities;
    if (id.startsWith('action:') && ruleFor(draft, id)?.action === 'delete') return entities;
    if (id === 'skip' || ruleFor(draft, id)?.action === 'ai-action') return entities;
    return ['file'];
  }
  function outputTypes(draft, id, port, edges = draft.edges || [], visiting = new Set()) {
    if (id.startsWith('action:') && ruleFor(draft, id)?.action === 'delete') return [];
    if (id.startsWith('data:')) {
      const node = draft.dataNodes?.find(node => 'data:' + node.id === id);
      return node ? [dataOutputType(node)] : [];
    }
    if (id === 'trigger') {
      // Older event connections represented sample-file context. Preserve these
      // untyped edges; every new event connection names its output explicitly.
      return port ? eventOutputs(draft.trigger).filter(item => item.port === port).map(item => item.type) : ['file'];
    }
    if (id.startsWith('action:') && ruleFor(draft, id)?.action === 'unzip') return port === undefined || port === 'folder' ? ['folder'] : [];
    if (ruleFor(draft, id)?.action === 'ai-categorize' || actionOutputs(draft, id).length && port !== undefined) return actionOutputs(draft, id).filter(output => output.port === port).map(output => output.type);
    const loop = draft.logicNodes?.find(node => id === 'logic:' + node.id);
    if (loop?.type === 'for-each-file') return port === 'body' ? ['file'] : port === 'done' ? ['folder'] : [];
    if (loop || ruleFor(draft, id)?.action === 'ai-action') {
      if (visiting.has(id)) return entities;
      const next = new Set(visiting); next.add(id);
      const incoming = edges.filter(edge => edge.to === id);
      return incoming.length ? [...new Set(incoming.flatMap(edge => outputTypes(draft, edge.from, edge.port, edges, next)))] : entities;
    }
    return ['file'];
  }
  function graphIssue(draft, edges = draft.edges || []) {
    for (const edge of edges) {
      const accepts = inputTypes(draft, edge.to, edge.input), sends = outputTypes(draft, edge.from, edge.port, edges);
      if (edge.input === 'destination' && !accepts.length) return 'Folder destination inputs are supported on Move file only.';
      if (!sends.length || !sends.every(type => accepts.includes(type))) {
        const target = draft.logicNodes?.find(node => 'logic:' + node.id === edge.to)?.name || ruleFor(draft, edge.to)?.action || (edge.to === 'route' ? 'Conditions' : edge.to);
        return target + (edge.input === 'destination' ? ' destination' : '') + ' accepts ' + accepts.join(' or ') + ' input; this branch provides ' + (sends.join(' or ') || 'an unavailable output') + '.';
      }
    }
    return null;
  }
  function connectionIssue(draft, edge) { return graphIssue(draft, [...(draft.edges || []), edge]); }
  const api = Object.freeze({ dataOutputType, eventOutputs, actionOutputs, inputTypes, outputTypes, graphIssue, connectionIssue });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.sorloPortTypes = api;
})(globalThis);
