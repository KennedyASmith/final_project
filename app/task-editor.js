'use strict';

(() => {
  if (!window.folderTasks || window !== window.top) return;
  const api = window.folderTasks;
  const portTypes = window.sorloPortTypes;
  const make = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (text, action, className) => {
    const node = make('button', text, className); node.type = 'button';
    node.addEventListener('click', action); return node;
  };
  const clone = value => JSON.parse(JSON.stringify(value));
  const basename = value => value?.split(/[\\/]/).filter(Boolean).at(-1) || value || 'Choose a folder';
  const symbols = {
    logic: '<path d="M6 7h12M15 3l4 4-4 4M18 17H6M9 13l-4 4 4 4"/><path d="M5 7a5 5 0 0 0-2 4M19 17a5 5 0 0 0 2-4"/>',
    variable: '<path d="M8 3H6c-2 0-2 2-2 4v2c0 2-1 3-3 3 2 0 3 1 3 3v2c0 2 0 4 2 4h2M16 3h2c2 0 2 2 2 4v2c0 2 1 3 3 3-2 0-3 1-3 3v2c0 2 0 4-2 4h-2"/>',
    count: '<path d="m9 3-2 18M17 3l-2 18M3 9h18M2 15h18"/>',
    data: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
    aiResponse: '<path d="M4 4h16v12H9l-5 4zM12 6l1.2 3.8L17 11l-3.8 1.2L12 16l-1.2-3.8L7 11l3.8-1.2z"/>',
    event: '<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',
    condition: '<path d="m12 3 7 7-7 7-7-7zM12 17v4M5 10H2M19 10h3"/>',
    actionType: '<path d="M4 6h12M12 2l4 4-4 4M20 18H8M12 14l-4 4 4 4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    interval: '<path d="M20 8a9 9 0 1 0 1 7M20 3v5h-5M12 7v5l3 2"/>',
    power: '<path d="M12 2v10M6 5a9 9 0 1 0 12 0"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
    back: '<path d="m14 5-7 7 7 7M7 12h14"/>',
    play: '<path d="m8 4 12 8-12 8z"/>',
    folderAdd: '<path d="M3 7V5h7l2 3h9v12H3zM12 11v6M9 14h6"/>',
    fileAdd: '<path d="M5 3h9l5 5v13H5zM14 3v6h5M12 11v6M9 14h6"/>',
    trigger: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    route: '<path d="M5 4v6c0 2 2 2 4 2h6M12 8l4 4-4 4M5 10v10M2 17l3 3 3-3"/>',
    destination: '<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9H3z"/>',
    action: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',
    rename: '<path d="m4 16 11-11 4 4L8 20H4zM13 7l4 4M13 21h8"/>',
    skip: '<path d="M5 7h6a7 7 0 0 1 7 7v5M2 10l3-3 3 3M14 16l4 4 4-4"/>'
  };
  function icon(type) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    // Static local icon paths, never file or user-provided markup.
    svg.innerHTML = symbols[type] || symbols.action; return svg;
  }
  const dialog = make('dialog', '', 'task-editor'); dialog.id = 'folder-tasks-dialog';
  dialog.setAttribute('aria-labelledby', 'folder-task-title');
  const shell = make('div', '', 'task-shell');
  const header = make('header', '', 'task-header');
  const heading = make('div', '', 'task-heading');
  const pageTitle = make('h2', 'Task', 'task-page-title'); pageTitle.id = 'folder-task-title'; pageTitle.tabIndex = -1;
  const nameLabel = make('label', '', 'task-field task-flow-name'); nameLabel.append(make('span', 'Flow name'));
  const name = make('input'); name.id = 'task-name'; name.maxLength = 120; name.setAttribute('aria-label', 'Flow name');
  name.addEventListener('input', () => { draft.name = name.value; edited(); renderGraph(); renderLibrary(); });
  nameLabel.append(name);
  const backToFiles = button('', requestClose, 'task-back-to-files'); backToFiles.id = 'task-back-to-files'; backToFiles.append(icon('back')); backToFiles.title = 'Back to files'; backToFiles.setAttribute('aria-label', 'Back to files');
  heading.append(backToFiles, pageTitle);
  const headerActions = make('div', '', 'task-actions');
  const libraryToggle = button('Your Tasks', () => { library.hidden = !library.hidden; libraryToggle.setAttribute('aria-expanded', String(!library.hidden)); requestAnimationFrame(() => fit()); });
  libraryToggle.id = 'task-library-toggle';
  libraryToggle.setAttribute('aria-expanded', 'false');
  headerActions.append(button('+ New Flow', newFlow), libraryToggle); header.append(heading, headerActions);

  const body = make('div', '', 'task-body');
  const library = make('aside', '', 'task-library'); library.hidden = true; library.setAttribute('aria-label', 'Saved task drafts');
  const libraryHead = make('div', '', 'task-library-head');
  const hideLibrary = button('Hide', () => { library.hidden = true; libraryToggle.setAttribute('aria-expanded', 'false'); requestAnimationFrame(() => fit()); });
  hideLibrary.setAttribute('aria-label', 'Hide Folder flows');
  libraryHead.append(make('h3', 'Folder flows'), button('+ New', newFlow), hideLibrary);
  const libraryList = make('div', '', 'task-library-list'); library.append(libraryHead, nameLabel, libraryList);
  const workspace = make('section', '', 'task-workspace'); workspace.setAttribute('aria-label', 'Task flow canvas');
  const toolbar = make('div', '', 'task-canvas-toolbar');
  const viewGroup = make('div', '', 'task-view-toggle');
  const flowToggle = button('Flow', () => setView('flow')); flowToggle.setAttribute('aria-pressed', 'true');
  const stepsToggle = button('Steps', () => setView('steps')); stepsToggle.setAttribute('aria-pressed', 'false');
  viewGroup.append(flowToggle, stepsToggle);
  const addRule = button('Toolbox', () => { toolbox.hidden = !toolbox.hidden; addRule.setAttribute('aria-expanded', String(!toolbox.hidden)); requestAnimationFrame(() => fit()); }, 'task-add-rule'); addRule.id = 'task-toolbox-toggle'; addRule.setAttribute('aria-expanded', 'true'); addRule.setAttribute('aria-controls', 'task-toolbox');
  const zoomTools = make('div', '', 'task-zoom-tools');
  const zoomLabel = make('span', '100%'); zoomLabel.id = 'task-zoom-label';
  const zoomOut = button('−', () => setZoom(zoom - .1)); zoomOut.setAttribute('aria-label', 'Zoom out');
  const zoomIn = button('+', () => setZoom(zoom + .1)); zoomIn.setAttribute('aria-label', 'Zoom in');
  const fitButton = button('Fit', () => fit(true)); fitButton.id = 'task-fit';
  const layoutButton = button('Arrange', () => { positions.clear(); renderGraph(); fit(true); });
  zoomTools.append(zoomOut, zoomLabel, zoomIn, fitButton, layoutButton);
  toolbar.append(viewGroup, addRule, zoomTools);
  const viewport = make('div', '', 'task-canvas-viewport'); viewport.tabIndex = 0;
  viewport.setAttribute('aria-label', 'Task graph. Scroll to pan in any direction; pinch the trackpad to zoom. Drag empty grid space or use the middle mouse button to pan. With the grid focused, use arrow keys to pan and Home to fit. Select nodes to edit; use Alt and arrow keys to move a focused node.');
  const stage = make('div', '', 'task-graph-stage');
  const world = make('div', '', 'task-graph-world');
  const wires = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  wires.classList.add('task-wires'); wires.setAttribute('aria-hidden', 'true');
  const nodeLayer = make('div', '', 'task-node-layer'); world.append(wires, nodeLayer); stage.append(world); viewport.append(stage);
  const steps = make('ol', '', 'task-steps'); steps.hidden = true; steps.setAttribute('aria-label', 'Task steps and branches');
  const preview = make('section', '', 'task-preview-results'); preview.hidden = true; preview.setAttribute('aria-label', 'Preview results');
  workspace.append(toolbar, viewport, steps, preview);

  const inspector = make('aside', '', 'task-inspector'); inspector.hidden = true; inspector.setAttribute('aria-label', 'Selected node settings');
  const fields = make('fieldset', '', 'task-fields'); fields.append(make('legend', 'Node settings', 'sr-only'));
  const toolbox = make('section', '', 'task-toolbox'); toolbox.id = 'task-toolbox'; toolbox.setAttribute('aria-label', 'Node toolbox');
  const toolboxHead = make('div', '', 'task-toolbox-head');
  toolboxHead.hidden = true;
  const toolboxSearchLabel = make('div', '', 'task-toolbox-search'); toolboxSearchLabel.id = 'task-toolbox-search-field'; toolboxSearchLabel.hidden = true;
  const searchBack = button('', () => setToolboxSearchOpen(false, true), 'task-toolbox-search-back'); searchBack.append(icon('back')); searchBack.title = 'Close toolbox search'; searchBack.setAttribute('aria-label', 'Close toolbox search');
  const toolboxSearch = make('input'); toolboxSearch.type = 'search'; toolboxSearch.id = 'task-toolbox-search';
  toolboxSearch.placeholder = 'Search nodes…'; toolboxSearch.setAttribute('aria-label', 'Search toolbox nodes');
  toolboxSearch.addEventListener('input', () => renderToolbox());
  toolboxSearchLabel.append(searchBack, toolboxSearch);
  const toolboxTarget = make('p', '', 'task-toolbox-target');
  const toolboxList = make('div', '', 'task-toolbox-list');
  const toolboxFeedback = make('span', '', 'sr-only'); toolboxFeedback.setAttribute('role', 'status');
  const toolboxTabs = make('div', '', 'task-toolbox-tabs'); toolboxTabs.setAttribute('role', 'tablist'); toolboxTabs.setAttribute('aria-label', 'Node types');
  const toolboxTabControls = new Map();
  const toolboxPanels = new Map();
  let activeToolboxCategory = 'events';
  let toolboxCategoryBeforeSearch = 'events';
  let lastToolboxQuery = '';
  const cancelBranch = button('Cancel branch', () => closeBranchPicker(), 'task-cancel-branch'); cancelBranch.hidden = true;
  toolboxHead.append(toolboxTarget, cancelBranch);
  const toolboxBar = make('div', '', 'task-toolbox-bar');
  const toolboxSearchToggle = button('', () => setToolboxSearchOpen(true), 'task-toolbox-search-toggle'); toolboxSearchToggle.id = 'task-toolbox-search-toggle'; toolboxSearchToggle.append(icon('search')); toolboxSearchToggle.title = 'Search nodes'; toolboxSearchToggle.setAttribute('aria-label', 'Search nodes'); toolboxSearchToggle.setAttribute('aria-expanded', 'false'); toolboxSearchToggle.setAttribute('aria-controls', toolboxSearchLabel.id);
  toolboxBar.append(toolboxTabs, toolboxSearchToggle, toolboxSearchLabel);
  toolboxSearchLabel.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setToolboxSearchOpen(false, true); } });
  toolbox.append(toolboxBar, toolboxHead, toolboxList, toolboxFeedback);

  const inspectorContent = make('div', '', 'task-node-settings');
  const scopeLabel = make('label', '', 'task-field task-scope-field');
  scopeLabel.append(make('span', 'Task folder · direct files only'));
  const scopeRow = make('div', '', 'task-path-row');
  const scope = make('input'); scope.id = 'task-scope'; scope.spellcheck = false; scope.readOnly = true;
  scope.addEventListener('input', () => { draft.scope = scope.value; samples = []; edited(); renderSamples(); renderLibrary(); renderGraph(); });
  scopeRow.append(scope); scopeLabel.append(scopeRow);
  const sampleHead = make('div', '', 'task-section-head'); sampleHead.append(make('h3', 'Sample files'), button('Choose…', chooseSamples));
  const sampleList = make('div', '', 'task-samples'); sampleList.setAttribute('aria-label', 'Selected sample files');
  const privacy = make('p', 'Manual preview · Metadata only. No files are changed.', 'task-privacy');
  const previewSetup = make('details', '', 'task-inspector-section task-preview-setup'); previewSetup.append(make('summary', 'Preview setup'), scopeLabel, sampleHead, sampleList, privacy);
  fields.append(inspectorContent); library.append(previewSetup); inspector.append(fields);
  body.append(library, workspace, inspector);
  const confirm = make('div', '', 'task-discard'); confirm.hidden = true; confirm.setAttribute('role', 'alert');
  confirm.append(make('span', 'Discard unsaved changes across this folder’s flows?'), button('Keep editing', () => { pendingDiscard = null; confirm.hidden = true; pageTitle.focus(); }), button('Discard changes', () => {
    const action = pendingDiscard; pendingDiscard = null; confirm.hidden = true; action?.();
  }, 'task-danger'));
  const feedback = make('p', 'Paused draft', 'task-feedback sr-only'); feedback.id = 'task-feedback'; feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite');
  const save = button('Save Flow', saveDraft, 'task-secondary'); save.id = 'task-save';
  const run = button('Run Preview', runPreview, 'task-primary'); run.id = 'task-run-preview';
  headerActions.append(save, run);
  shell.append(header, feedback, body, toolbox, confirm); dialog.append(shell); document.querySelector('.main').append(dialog);
  const branchPicker = make('div', '', 'task-toolbox-connections'); branchPicker.hidden = true;
  branchPicker.setAttribute('aria-label', 'Connect an existing node'); toolbox.append(branchPicker);
  const nodeMenu = make('div', '', 'task-node-menu'); nodeMenu.id = 'task-node-menu'; nodeMenu.hidden = true;
  nodeMenu.setAttribute('role', 'menu'); nodeMenu.setAttribute('aria-label', 'Node actions'); dialog.append(nodeMenu);
  let nodeMenuContext = null;


  let draft = fresh('');
  let baseline = '';
  let samples = [];
  let savedDrafts = [];
  const flowSessions = new Map();
  let activeFlowKey = crypto.randomUUID();
  let flowLanes = [];
  let busy = false;
  let generation = 0;
  let previousFocus;
  let pendingDiscard = null;
  let selectedNode = null;
  let selectedConditionId = null;
  let view = 'flow';
  let zoom = 1;
  const camera = { x: 0, y: 0 };
  let cameraAdjusted = false;
  let worldHeight = 540;
  let worldWidth = 1040;
  let branchContext = null;
  let wireDrag = null;
  let toolboxDrag = null;
  let suppressToolboxClick = false;
  let suppressWireClick = false;
  let graphNodes = [];
  const positions = new Map();
  let dragged = false;

  function newRule(extensions = ['pdf']) { return { id: crypto.randomUUID(), extensions, action: 'copy', destination: '', prefix: '' }; }
  function fresh(folder) { return { schemaVersion: 1, name: folder ? basename(folder) + ' folder tasks' : 'New folder task', scope: folder || '', trigger: null, rules: [], nodes: [], mode: 'shadow', state: 'paused' }; }
  function payload() {
    const { id, revision, schemaVersion, name, scope, trigger, rules, nodes, edges, conditions, dataNodes, logicNodes, mode, state } = draft;
    return { ...(id ? { id, revision } : {}), schemaVersion, name, scope, trigger: clone(trigger), ...(nodes ? { nodes: [...nodes] } : {}), ...(edges ? { edges: clone(edges) } : {}), ...(conditions ? { conditions: clone(conditions) } : {}), ...(dataNodes ? { dataNodes: clone(dataNodes) } : {}), ...(logicNodes ? { logicNodes: clone(logicNodes) } : {}), rules: clone(rules), mode, state };
  }
  function signature() { return JSON.stringify(payload()); }
  function dirty() { return signature() !== baseline || [...flowSessions].some(([key, session]) => key !== activeFlowKey && session.dirty); }
  function status(message, error = false) { feedback.textContent = message; feedback.classList.toggle('task-error', error); feedback.classList.toggle('sr-only', !error); }
  function edited() {
    preview.hidden = true;
    const label = signature() !== baseline ? 'Unsaved flow' : dirty() ? 'Other flows have unsaved changes' : 'Draft';
    status(label + ' · paused');
  }
  function setBusy(value) {
    if (value) { finishToolboxDrag(); cancelWireDrag(); closeBranchPicker(false); closeNodeMenu(false); }
    busy = value; fields.disabled = value; name.disabled = value;
    for (const control of [backToFiles, save, run, addRule, ...library.querySelectorAll('button'), ...nodeLayer.querySelectorAll('button'), ...steps.querySelectorAll('button'), ...toolbox.querySelectorAll('button')]) control.disabled = value;
    dialog.setAttribute('aria-busy', String(value));
    renderToolbox();
    for (const control of headerActions.querySelectorAll('button')) control.disabled = value;
  }
  async function perform(message, operation) {
    if (busy) return;
    const current = generation; setBusy(true); status(message);
    try { await operation(() => current === generation && dialog.open); }
    catch (error) { if (current === generation) status(error.message || 'The task request failed.', true); }
    finally { if (current === generation) setBusy(false); }
  }
  function discardThen(action) {
    if (busy) return;
    if (!dirty()) return action();
    pendingDiscard = action; confirm.hidden = false; confirm.querySelector('button').focus();
  }
  const coveredElements = new Map();
  function coverExplorer() {
    for (const element of dialog.parentElement.children) if (element !== dialog && !coveredElements.has(element)) { coveredElements.set(element, element.inert); element.inert = true; }
  }
  function requestClose() { discardThen(() => dialog.close()); }
  dialog.addEventListener('cancel', event => { event.preventDefault(); requestClose(); });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    for (const [element, inert] of coveredElements) element.inert = inert;
    coveredElements.clear();
    finishPan(); finishToolboxDrag(); cancelWireDrag(); closeNodeMenu(false); closeBranchPicker(false);
    setBusy(false); generation++; pendingDiscard = null; confirm.hidden = true;
    if (previousFocus?.isConnected) previousFocus.focus();
  });
  function loadDraft(value) {
    finishPan(); closeNodeMenu(false);
    closeBranchPicker(false);
    generation++; setBusy(false); draft = upgradeConditions(clone(value)); if (draft.trigger === undefined) draft.trigger = { type: 'manual' }; baseline = signature(); samples = [];
    pendingDiscard = null; confirm.hidden = true; positions.clear(); selectedNode = null; selectedConditionId = null;
    name.value = draft.name; scope.value = draft.scope; preview.hidden = true; preview.replaceChildren();
    renderLibrary(); renderGraph(); renderInspector(); renderSamples();
    status(draft.id ? 'Saved draft · revision ' + draft.revision + ' · paused' : 'Paused draft · no file changes');
    requestAnimationFrame(() => fit());
  }
  function rememberFlow() {
    flowSessions.set(activeFlowKey, { draft, baseline, dirty: signature() !== baseline, samples: [...samples], positions: new Map(positions), selectedNode, selectedConditionId });
  }
  function newFlow() {
    if (busy) return;
    if (flowSessions.size >= 100) return status('This pane supports at most 100 flows.', true);
    rememberFlow();
    activeFlowKey = crypto.randomUUID();
    const next = fresh(draft.scope); next.name = 'Flow ' + (flowSessions.size + 1);
    loadDraft(next); rememberFlow(); renderLibrary(); renderGraph();
    library.hidden = false; libraryToggle.setAttribute('aria-expanded', 'true');
    status('New empty flow · other flows remain on this canvas');
  }
  function activateFlow(key, nodeId) {
    if (busy) return;
    if (key === activeFlowKey) { if (nodeId) selectNode(nodeId); return; }
    rememberFlow();
    const session = flowSessions.get(key); if (!session) return;
    activeFlowKey = key; loadDraft(session.draft);
    baseline = session.dirty ? session.baseline : signature(); samples = [...session.samples];
    positions.clear(); for (const [id, position] of session.positions) positions.set(id, position);
    selectedNode = nodeId || session.selectedNode; selectedConditionId = session.selectedConditionId || null;
    renderGraph(); renderInspector(); renderSamples(); renderLibrary(); edited();
  }
  function canvasFlows() {
    const entries = [...flowSessions].map(([key, session]) => ({ key, ...session }));
    const index = entries.findIndex(item => item.key === activeFlowKey);
    const active = { key: activeFlowKey, draft, positions, dirty: signature() !== baseline };
    if (index < 0) entries.push(active); else entries[index] = active;
    return entries.filter(item => sameFolder(item.draft.scope, draft.scope));
  }
  function renderLibrary() {
    libraryList.replaceChildren();
    for (const item of canvasFlows()) {
      const entry = button('', () => activateFlow(item.key), 'task-library-entry');
      entry.dataset.flowKey = item.key;
      entry.append(make('strong', item.draft.name), make('small', item.dirty ? 'Unsaved changes' : item.draft.id ? 'Paused · revision ' + item.draft.revision : 'Empty draft'));
      entry.setAttribute('aria-current', String(item.key === activeFlowKey)); entry.disabled = busy; libraryList.append(entry);
    }
  }
  function branchLabel(rule) { return rule.extensions.includes('*') ? 'Any file' : rule.extensions.map(ext => '.' + ext.toUpperCase()).join(' / ') || 'Set extensions'; }
  function actionLabel(rule) { return rule.action === 'delete' ? 'Delete' : rule.action === 'unzip' ? 'Unzip' : rule.action === 'ai-categorize' ? 'AI Conditions' : rule.action === 'ai-action' ? 'AI Action' : rule.action === 'rename' ? 'Rename file' : rule.action === 'move' ? 'Move file' : 'Copy file'; }
  function selectNode(id, focus = false) {
    if (busy) return;
    selectedNode = id; if (!id) selectedConditionId = null;
    for (const node of nodeLayer.querySelectorAll('.task-node')) { node.dataset.selected = String(node.dataset.nodeId === id); (node.querySelector('.task-condition-header') || node).setAttribute('aria-pressed', String(node.dataset.nodeId === id)); }
    renderInspector(); renderSteps();
    if (focus) { const target = nodeLayer.querySelector(`[data-node-id="${id}"]`); (target?.querySelector('.task-condition-header') || target)?.focus(); }
  }
  function nodeDescription(id) { return graphNodes.find(node => node.id === id); }
  function upgradeConditions(value) {
    if (value.conditions || value.nodes && !value.nodes.includes('route')) return value;
    const edges = connectionsFor(value);
    value.conditions = [];
    for (const edge of edges.filter(edge => edge.from === 'route')) {
      const rule = value.rules.find(rule => ['action:' + rule.id, 'destination:' + rule.id].includes(edge.to));
      const type = edge.branch === 'otherwise' || edge.to === 'skip' ? 'otherwise' : 'match';
      const id = type === 'otherwise' ? 'otherwise' : 'condition-' + value.conditions.length + '-' + rule.id.slice(0, 50) + (edge.to.startsWith('destination:') ? '-destination' : '-action');
      value.conditions.push({ id, type, extensions: type === 'otherwise' ? [] : [...rule.extensions] });
      edge.conditionId = id; edge.branch = type;
    }
    value.conditions = [...value.conditions.filter(condition => condition.type === 'match'), ...value.conditions.filter(condition => condition.type === 'otherwise')];
    value.edges = edges; return value;
  }
  function conditionLabel(condition) { return condition.type === 'otherwise' ? 'Otherwise' : 'File type: ' + (condition.extensions.includes('*') ? 'Any file' : condition.extensions.map(ext => '.' + ext.toUpperCase()).join(', ')); }
  function selectCondition(flowKey, conditionId) {
    if (busy) return;
    if (flowKey !== activeFlowKey) activateFlow(flowKey, 'route');
    selectedNode = 'route'; selectedConditionId = conditionId; renderInspector();
    for (const row of nodeLayer.querySelectorAll('.task-condition-row')) row.setAttribute('aria-current', String(row.dataset.flowKey === activeFlowKey && row.dataset.conditionId === conditionId));
    (document.getElementById('task-condition-extensions') || document.getElementById('task-condition-type'))?.focus();
  }
  function addCondition(flowKey) {
    if (busy) return;
    if (flowKey !== activeFlowKey) activateFlow(flowKey, 'route');
    if (draft.conditions.length >= 50) return status('A condition node supports at most 50 conditions.', true);
    const condition = { id: crypto.randomUUID(), type: 'match', extensions: ['pdf'] };
    const fallbackIndex = draft.conditions.findIndex(item => item.type === 'otherwise');
    if (fallbackIndex >= 0) draft.conditions.splice(fallbackIndex, 0, condition); else draft.conditions.push(condition);
    selectedNode = 'route'; selectedConditionId = condition.id; positions.delete('route');
    edited(); renderGraph(); renderInspector(); fit(); document.getElementById('task-condition-extensions')?.focus();
  }
  function syncCondition(condition) {
    for (const edge of draft.edges.filter(edge => edge.conditionId === condition.id)) {
      edge.branch = condition.type;
      const rule = draft.rules.find(rule => ['action:' + rule.id, 'destination:' + rule.id].includes(edge.to));
      if (rule) rule.extensions = condition.type === 'otherwise' ? ['*'] : [...condition.extensions];
    }
  }
  function renderConditionInspector() {
    const conditions = draft.conditions || [];
    const condition = conditions.find(item => item.id === selectedConditionId);
    inspectorContent.append(button('+ Add condition', () => addCondition(activeFlowKey), 'task-add-inspector-condition'));
    const list = make('div', '', 'task-branch-list');
    for (const item of conditions) { const choose = button(conditionLabel(item), () => selectCondition(activeFlowKey, item.id)); choose.setAttribute('aria-pressed', String(item === condition)); list.append(choose); }
    inspectorContent.append(list);
    if (!condition) { inspectorContent.append(make('p', 'Add conditions inside the node. Click a condition row to choose its next action.', 'task-help')); return; }
    const typeLabel = make('label', '', 'task-field'); const type = make('select'); type.id = 'task-condition-type';
    for (const [value, text] of [['match', 'File type matches'], ['otherwise', 'Otherwise']]) { const option = make('option', text); option.value = value; type.append(option); }
    type.value = condition.type; typeLabel.append(make('span', 'Condition'), type);
    type.addEventListener('change', () => {
      if (type.value === 'otherwise' && conditions.some(item => item !== condition && item.type === 'otherwise')) { type.value = condition.type; return status('This node already has an Otherwise condition.', true); }
      condition.type = type.value; condition.extensions = type.value === 'otherwise' ? [] : ['pdf'];
      if (condition.type === 'otherwise') { conditions.splice(conditions.indexOf(condition), 1); conditions.push(condition); }
      draft.edges = draft.edges.filter(edge => !(edge.conditionId === condition.id && edge.to === 'skip' && condition.type === 'match'));
      syncCondition(condition); edited(); renderGraph(); renderInspector(); document.getElementById('task-condition-type').focus();
    });
    inspectorContent.append(typeLabel);
    if (condition.type === 'match') {
      const extensions = field('File extensions', condition.extensions.join(', '), 'task-condition-extensions', value => { condition.extensions = value.split(',').map(part => part.trim().replace(/^\./, '').toLowerCase()).filter(Boolean); syncCondition(condition); });
      extensions.input.placeholder = 'pdf, docx or *'; inspectorContent.append(extensions.wrapper);
    }
    const controls = make('div', '', 'task-rule-controls'); const index = conditions.indexOf(condition);
    for (const [label, delta] of [['Earlier', -1], ['Later', 1]]) {
      const move = button(label, () => { [conditions[index], conditions[index + delta]] = [conditions[index + delta], conditions[index]]; edited(); renderGraph(); renderInspector(); });
      move.disabled = index + delta < 0 || index + delta >= conditions.length || condition.type === 'otherwise' || conditions[index + delta].type === 'otherwise'; controls.append(move);
    }
    controls.append(button('Delete condition', () => deleteCondition(activeFlowKey, condition.id), 'task-text-action task-delete-condition'));
    inspectorContent.append(make('p', condition.type === 'otherwise' ? 'Used when none of the other conditions match.' : 'Matching conditions are checked in order. The first match chooses the branch.', 'task-help'), controls);
    inspectorContent.append(button('Choose next action', () => {
      const anchor = [...nodeLayer.querySelectorAll('.task-condition-row')].find(row => row.dataset.flowKey === activeFlowKey && row.dataset.conditionId === condition.id);
      if (anchor) openBranchPicker(nodeDescription('route'), anchor, condition.id);
    }, 'task-choose-condition-action'));
  }
  function filenameBinding(nodeId, previous) { return { nodeId, output: 'text', preserveExtension: true, harness: previous?.harness || 'clean-name', maxAttempts: previous?.maxAttempts ?? window.sorloSettings.get().aiMaxAttempts }; }
  function dataBindings(value) {
    return value.rules.filter(rule => rule.action === 'rename' && rule.filenameInput?.nodeId && value.nodes?.includes('data:' + rule.filenameInput.nodeId) && value.nodes.includes('action:' + rule.id))
      .map(rule => ({ from: 'data:' + rule.filenameInput.nodeId, to: 'action:' + rule.id }));
  }
  function connectionsForLayout(value) {
    // A layout query must not recurse through legacy implicit node construction.
    if (value.edges) return value.edges;
    const ids = new Set(value.nodes || ['trigger', 'route', 'skip', ...value.rules.flatMap(rule => ['destination:' + rule.id, 'action:' + rule.id])]);
    const edges = []; const add = (from, to) => { if (ids.has(from) && ids.has(to)) edges.push({ from, to }); };
    add('trigger', 'route');
    if (!value.conditions) {
      for (const rule of value.rules) {
        if (ids.has('destination:' + rule.id)) { add('route', 'destination:' + rule.id); add('destination:' + rule.id, 'action:' + rule.id); }
        else add('route', 'action:' + rule.id);
      }
      add('route', 'skip');
    }
    return edges;
  }
  function insertAIResponse(targetRule = null) {
    if (busy) return;
    ensureExplicitNodes(); draft.dataNodes ||= [];
    if (draft.dataNodes.length >= 20) return status('A flow supports at most 20 data nodes.', true);
    const data = { id: crypto.randomUUID(), type: 'ai-response', name: 'AI Response' + (draft.dataNodes.length ? ' ' + (draft.dataNodes.length + 1) : ''), prompt: '', permissions: { read: false, write: false } };
    draft.dataNodes.push(data); draft.nodes.push('data:' + data.id);
    if (targetRule) targetRule.filenameInput = filenameBinding(data.id, targetRule.filenameInput);
    selectedNode = 'data:' + data.id; closeBranchPicker(false); edited(); renderGraph(); renderInspector(); fit();
    document.getElementById('task-ai-prompt')?.focus(); return data.id;
  }
  function folderVariable(id, value = draft) { return value.dataNodes?.some(node => 'data:' + node.id === id && portTypes.dataOutputType(node) === 'folder'); }
  function variableDefinition(key) { return variableCatalog.find(item => item.key === key); }
  function insertVariable(key) {
    if (busy) return;
    const definition = variableDefinition(key); if (!definition) return;
    ensureExplicitNodes(); draft.dataNodes ||= [];
    if (draft.dataNodes.length >= 20) return status('A flow supports at most 20 data and variable nodes.', true);
    const data = { id: crypto.randomUUID(), type: 'variable', name: definition.label, variable: key };
    draft.dataNodes.push(data); draft.nodes.push('data:' + data.id); selectedNode = 'data:' + data.id;
    closeBranchPicker(false); edited(); renderGraph(); renderInspector(); fit(); document.getElementById('task-variable-type')?.focus();
  }
  function insertLogic(type, sourceId, branch, sourcePort) {
    if (busy) return;
    ensureExplicitNodes(); draft.logicNodes ||= [];
    if (draft.logicNodes.length >= 20) return status('A flow supports at most 20 logic nodes.', true);
    draft.edges ||= connectionsFor(draft);
    const logic = { id: crypto.randomUUID(), type, name: type === 'repeat' ? 'Repeat' : 'For each file', ...(type === 'repeat' ? { count: 10 } : { maxItems: 1000 }) };
    draft.logicNodes.push(logic); selectedNode = 'logic:' + logic.id; draft.nodes.push(selectedNode);
    if (sourceId && canConnect(sourceId, selectedNode, draft.edges)) connectBranch(sourceId, selectedNode, branch, sourcePort);
    closeBranchPicker(false); edited(); renderGraph(); renderInspector(); fit(); document.getElementById('task-loop-limit')?.focus();
  }
  function renderLogicInspector(logic) {
    const name = field('Node name', logic.name, 'task-logic-name', value => { logic.name = value; }); name.input.maxLength = 80;
    const repeat = logic.type === 'repeat';
    const limit = field(repeat ? 'Repeat count' : 'Maximum files', repeat ? logic.count : logic.maxItems, 'task-loop-limit', value => { if (repeat) logic.count = Number(value); else logic.maxItems = Number(value); });
    limit.input.type = 'number'; limit.input.min = '1'; limit.input.max = repeat ? '1000' : '10000'; limit.input.step = '1';
    inspectorContent.append(name.wrapper, limit.wrapper, make('p', repeat ? 'Each repetition passes the input to the loop body. After loop passes the original input to the next step once all repetitions finish.' : 'Each file passes a direct file from the input folder to the body. After loop passes the original input folder to the next step once all files finish, including when the folder is empty.', 'task-help'), make('p', 'Loop execution is not connected yet. These settings and connections save as a draft.', 'task-help'));
  }
  function renderVariableInspector(data) {
    const name = field('Variable name', data.name, 'task-data-name', value => { data.name = value; }); name.input.maxLength = 80;
    const label = make('label', '', 'task-field'); const select = make('select'); select.id = 'task-variable-type';
    for (const definition of variableCatalog) { const option = make('option', definition.label); option.value = definition.key; select.append(option); }
    select.value = data.variable;
    select.addEventListener('change', () => { const old = variableDefinition(data.variable); data.variable = select.value; if (data.variable !== 'folder-path' && draft.edges?.some(edge => edge.from === 'data:' + data.id)) { draft.edges = draft.edges.filter(edge => edge.from !== 'data:' + data.id); status('Folder connections removed because this variable now outputs text.'); } if (data.name === old.label) data.name = variableDefinition(data.variable).label; edited(); renderGraph(); renderInspector(); document.getElementById('task-variable-type').focus(); });
    label.append(make('span', 'Value source'), select);
    const definition = variableDefinition(data.variable);
    inspectorContent.append(name.wrapper, label, make('p', definition.description, 'task-help'), make('p', 'Output: ' + (data.variable === 'folder-path' ? 'folder (the task folder)' : data.variable === 'file-count' ? 'number (converted to text for filename inputs)' : 'text') + '. Values resolve when the flow runs; variable resolution is not connected to previews yet.', 'task-help'));
    renderDataUses(data);
  }
  function renderDataUses(data) {
    const uses = make('details', '', 'task-data-uses task-inspector-section');
    const bindings = draft.rules.filter(rule => rule.action === 'rename' && draft.nodes.includes('action:' + rule.id));
    const folderEdges = draft.edges?.filter(edge => edge.from === 'data:' + data.id) || [];
    const connected = bindings.filter(rule => rule.filenameInput?.nodeId === data.id).length + folderEdges.length;
    uses.append(make('summary', 'Connections' + (connected ? ' · ' + connected : '')));
    for (const rule of bindings) {
      const linked = rule.filenameInput?.nodeId === data.id;
      const choose = button('Rename ' + (draft.rules.indexOf(rule) + 1) + (linked ? ' · Connected' : ' · Connect'), () => bindFilename(rule, data.id), 'task-text-action'); choose.disabled = linked; uses.append(choose);
    }
    if (portTypes.dataOutputType(data) === 'folder') {
      for (const edge of folderEdges) uses.append(button((nodeDescription(edge.to)?.title || edge.to) + (edge.input === 'destination' ? ' · Destination folder' : ' · Folder input'), () => selectNode(edge.to), 'task-text-action'));
      uses.append(button('Connect folder output…', event => openBranchPicker(nodeDescription('data:' + data.id), event.currentTarget), 'task-secondary-action'));
    }
    uses.append(button('+ Add Rename action', () => {
      if (portTypes.dataOutputType(data) !== 'folder') return insertNode('rename', 'data:' + data.id);
      insertNode('rename');
      const rule = draft.rules.find(rule => selectedNode === 'action:' + rule.id);
      if (rule) bindFilename(rule, data.id);
    }, 'task-secondary-action')); inspectorContent.append(uses);
  }
  function bindFilename(rule, nodeId) {
    if (busy || rule.action !== 'rename' || !draft.dataNodes?.some(node => node.id === nodeId)) return;
    rule.filenameInput = filenameBinding(nodeId, rule.filenameInput); selectedNode = 'action:' + rule.id;
    edited(); renderGraph(); renderInspector(); fit(); document.getElementById('task-filename-input')?.focus();
  }
  function renderRenameInput(card, rule) {
    const label = make('label', '', 'task-field'); const select = make('select'); select.id = 'task-filename-input';
    for (const [value, text] of [['prefix', 'Prefix the original filename'], ['pending', 'Choose a data source…'], ...(draft.dataNodes || []).map(node => [node.id, node.name])]) {
      const option = make('option', text); option.value = value; select.append(option);
    }
    select.value = rule.filenameInput ? rule.filenameInput.nodeId || 'pending' : 'prefix';
    select.addEventListener('change', () => {
      if (select.value === 'prefix') delete rule.filenameInput;
      else rule.filenameInput = filenameBinding(select.value === 'pending' ? null : select.value, rule.filenameInput);
      edited(); renderGraph(); renderInspector(); document.getElementById('task-filename-input').focus();
    });
    label.append(make('span', 'Filename input'), select); card.append(label);
    if (!rule.filenameInput) {
      const prefix = field('Filename prefix', rule.prefix, 'task-prefix', value => { rule.prefix = value; }); card.append(prefix.wrapper, make('p', 'The original filename and extension are retained.', 'task-help'));
    } else {
      renderTextHarness(card, rule.filenameInput);
      const source = draft.dataNodes?.find(node => node.id === rule.filenameInput.nodeId);
      card.append(make('p', !source ? 'This filename input is disconnected. Choose a data source before previewing.' : source.type === 'variable' ? 'Use this variable as the name and keep the original extension. Variable resolution is not connected to previews yet.' : 'Use the response as the new name and keep the original file extension. Ask Sorlo generation is not connected yet.', 'task-help'));
    }
    card.append(button('+ AI Response', () => insertAIResponse(rule), 'task-add-data-source task-text-action'));
  }
  function renderTextHarness(card, binding) {
    const harness = window.sorloTextHarness;
    const section = make('div', '', 'task-text-harness');
    const label = make('label', '', 'task-field'); const select = make('select'); select.id = 'task-text-harness';
    for (const preset of harness.presets) { const option = make('option', preset.label); option.value = preset.id; select.append(option); }
    select.value = binding.harness || 'clean-name';
    label.append(make('span', 'Text harness'), select);
    const description = make('p', '', 'task-help');
    const sampleLabel = make('label', '', 'task-field'); const sample = make('input'); sample.id = 'task-harness-sample'; sample.maxLength = 10000; sample.placeholder = 'Example: A beautiful name! / 2026'; sample.spellcheck = false;
    sampleLabel.append(make('span', 'Try sample text'), sample);
    const result = make('output', '', 'task-harness-result'); result.htmlFor = sample.id + ' ' + select.id; result.setAttribute('aria-live', 'polite');
    function preview() {
      description.textContent = harness.presets.find(item => item.id === select.value).description + ' Keeps Unicode letters. The original file extension is appended separately.';
      result.classList.remove('task-error');
      if (!sample.value) { result.textContent = 'Sample only · no AI request or file changes.'; return; }
      try { result.textContent = 'Name: ' + harness.apply(sample.value, select.value); }
      catch (error) { result.textContent = error.message; result.classList.add('task-error'); }
    }
    select.addEventListener('change', () => { binding.harness = select.value; edited(); preview(); });
    sample.addEventListener('input', preview); preview();
    const example = make('details', '', 'task-inspector-section task-harness-example'); example.append(make('summary', 'Try sample text'), sampleLabel, result, make('p', 'Empty, reserved, or oversized names are rejected. Final filename and collision checks still apply.', 'task-help'));
    section.append(label, description);
    const source = draft.dataNodes?.find(node => node.id === binding.nodeId);
    if (!source || source.type === 'ai-response') {
      const attempts = field('Attempt limit', binding.maxAttempts ?? harness.defaultMaxAttempts, 'task-harness-attempts', value => { binding.maxAttempts = Number(value); });
      attempts.input.type = 'number'; attempts.input.min = '1'; attempts.input.max = '100'; attempts.input.step = '1'; attempts.input.required = true; attempts.input.setAttribute('aria-describedby', 'task-harness-attempts-help');
      const help = make('p', '1–100 attempts, including the first response. Stop with a failure if no response passes. AI generation is not connected yet.', 'task-help'); help.id = 'task-harness-attempts-help';
      section.append(attempts.wrapper, help);
    }
    section.append(example); card.append(section);
  }
  function renderAIPermissions(container, settings) {
    settings.permissions ||= { read: false, write: false };
    const group = make('fieldset', '', 'task-ai-permissions'); group.append(make('legend', 'AI permissions'));
    for (const [key, title, description] of [['read', 'Read', 'Files in this task folder.'], ['write', 'Write', 'Propose changes in this folder. Review and confirmation required.']]) {
      const row = make('label', '', 'task-ai-permission'); const check = make('input'); check.type = 'checkbox'; check.checked = settings.permissions[key]; check.dataset.aiPermission = key;
      check.addEventListener('change', () => { settings.permissions[key] = check.checked; edited(); });
      const text = make('span'); text.append(make('strong', title), make('small', description)); row.append(check, text); group.append(row);
    }
    group.append(make('p', 'Applies to this node. AI access is not connected yet.', 'task-help')); container.append(group);
  }
  function addAICategory(ruleId, flowKey = activeFlowKey) {
    if (busy) return;
    if (flowKey !== activeFlowKey) activateFlow(flowKey, 'action:' + ruleId);
    const rule = draft.rules.find(rule => rule.id === ruleId && rule.action === 'ai-categorize'); if (!rule) return;
    if (rule.categories.length >= 20) return status('Use at most 20 categories.', true);
    let number = rule.categories.length + 1; while (rule.categories.some(category => category.label.toLowerCase() === 'category ' + number)) number++;
    const category = { id: crypto.randomUUID(), label: 'Category ' + number }; rule.categories.push(category); selectedNode = 'action:' + rule.id;
    edited(); renderGraph(); renderInspector(); fit(); document.getElementById('task-category-' + category.id)?.focus();
  }
  function renderAICategorizeSettings(container, rule) {
    const label = make('label', '', 'task-field'); const prompt = make('textarea'); prompt.id = 'task-ai-categorize-prompt'; prompt.rows = 4; prompt.maxLength = 4000; prompt.value = rule.prompt;
    prompt.placeholder = 'Figure out which company this receipt belongs to.';
    prompt.addEventListener('input', () => { rule.prompt = prompt.value; edited(); }); label.append(make('span', 'AI prompt'), prompt); container.append(label);
    const group = make('div', '', 'task-ai-categories'); group.append(make('h3', 'Conditions'));
    for (const category of rule.categories) {
      const row = make('div', '', 'task-ai-category-row');
      const label = field('Condition', category.label, 'task-category-' + category.id, value => { category.label = value; }); label.input.maxLength = 80; label.input.placeholder = 'McDonalds, Taco Bell, Unknown…'; label.input.setAttribute('aria-label', 'Condition ' + (rule.categories.indexOf(category) + 1)); label.wrapper.querySelector('span').classList.add('sr-only');
      const remove = button('', () => {
        rule.categories = rule.categories.filter(item => item !== category);
        draft.edges = (draft.edges || []).filter(edge => !(edge.from === 'action:' + rule.id && edge.port === 'category:' + category.id));
        edited(); renderGraph(); renderInspector();
      }, 'task-delete-category'); remove.append(icon('trash')); remove.title = 'Delete condition'; remove.setAttribute('aria-label', 'Delete condition ' + category.label);
      row.append(label.wrapper, remove); group.append(row);
    }
    const add = button('+ Add condition', () => addAICategory(rule.id), 'task-secondary-action'); add.disabled = rule.categories.length >= 20; group.append(add); container.append(group);
    const attempts = field('Attempt limit', rule.maxAttempts ?? window.sorloTextHarness.defaultMaxAttempts, 'task-category-attempts', value => { rule.maxAttempts = Number(value); }); attempts.input.type = 'number'; attempts.input.min = '1'; attempts.input.max = '100'; attempts.input.step = '1'; attempts.input.required = true;
    container.append(attempts.wrapper, make('p', 'Only your categories are allowed. Each output passes the input file along its matching branch. Invalid responses retry up to the limit, then fail. “Unknown” is an ordinary category, not an automatic fallback.', 'task-help'));
    renderAIPermissions(container, rule);
  }
  function renderAIActionSettings(container, rule) {
    const label = make('label', '', 'task-field'); const prompt = make('textarea'); prompt.id = 'task-ai-action-prompt'; prompt.rows = 5; prompt.maxLength = 4000; prompt.value = rule.prompt || '';
    prompt.placeholder = 'Describe what this AI action should do with the files in this folder…';
    prompt.addEventListener('input', () => { rule.prompt = prompt.value; edited(); renderGraph(); }); label.append(make('span', 'Action instructions'), prompt); container.append(label);
    renderAIPermissions(container, rule);
  }
  function renderDataInspector(data) {
    if (data.type === 'variable') return renderVariableInspector(data);
    const name = field('Data name', data.name, 'task-data-name', value => { data.name = value; }); name.input.maxLength = 80;
    const promptLabel = make('label', '', 'task-field'); const prompt = make('textarea'); prompt.id = 'task-ai-prompt'; prompt.rows = 4; prompt.maxLength = 4000; prompt.value = data.prompt;
    prompt.placeholder = 'Come up with a clear name for this file using the format YYYY-MM-DD — Subject. Return only the new name, without the file extension.';
    prompt.addEventListener('input', () => { data.prompt = prompt.value; edited(); renderGraph(); }); promptLabel.append(make('span', 'Custom prompt'), prompt);
    inspectorContent.append(name.wrapper, promptLabel, make('p', 'Text output · AI generation pending.', 'task-help'));
    renderAIPermissions(inspectorContent, data);
    renderDataUses(data);
  }
  function flowNodes(value) {
    const rows = value.rules.length + (value.dataNodes?.length || 0) + (value.logicNodes?.length || 0) + 1;
    const routeHeight = 92 + (value.conditions?.length || 0) * 32;
    const height = Math.max(320, rows * 155 + 100, routeHeight + 100);
    const center = height / 2;
    let nodes = [
      { id: 'trigger', type: 'trigger', title: value.trigger ? triggerTitle(value.trigger) : 'Starting event', text: value.trigger ? triggerDetail(value.trigger, value.scope) : '', x: 28, y: center - 52, width: 220, eventOutputs: portTypes.eventOutputs(value.trigger), height: ['file-added', 'file-changed'].includes(value.trigger?.type) ? 124 : 110 }
    ];
    if (!value.nodes || value.nodes.includes('route')) nodes.push({ id: 'route', type: 'route', title: 'Conditions', text: 'First matching condition wins', x: 254, y: center - routeHeight / 2, width: 240, height: routeHeight, conditions: value.conditions || [] });
    value.rules.forEach((rule, index) => {
      const y = center - ((rows - 1) * 155) / 2 + index * 155 - 50;
      nodes.push(
        { id: 'destination:' + rule.id, type: rule.action === 'rename' ? 'rename' : 'destination', title: rule.action === 'rename' ? 'Choose filename' : 'Choose destination', text: rule.action === 'rename' ? (rule.prefix ? rule.prefix + 'original name' : 'Keep original name') : basename(rule.destination), x: 564, y, width: 188, rule },
        { id: 'action:' + rule.id, type: 'action', title: actionLabel(rule), terminal: rule.action === 'delete', icon: rule.action === 'delete' ? 'trash' : ['ai-action', 'ai-categorize'].includes(rule.action) ? 'aiResponse' : undefined, text: rule.action === 'delete' ? 'Move item to Trash' : rule.action === 'unzip' ? 'Output: Extracted folder' : rule.action === 'ai-action' ? (rule.prompt || '').trim().replace(/\s+/g, ' ') || 'Add action instructions' : rule.filenameInput ? (value.dataNodes?.find(node => node.id === rule.filenameInput.nodeId)?.name || 'Choose filename data') : 'And then…', x: 828, y, width: rule.action === 'ai-categorize' ? 260 : ['copy', 'move', 'unzip', 'delete', 'ai-action'].includes(rule.action) ? 220 : 176, height: rule.action === 'ai-categorize' ? 92 + (rule.categories?.length || 0) * 32 : ['copy', 'ai-action'].includes(rule.action) ? 124 : 110, actionOutputs: portTypes.actionOutputs(value, 'action:' + rule.id), rule }
      );
    });
    nodes.push({ id: 'skip', type: 'skip', title: 'Keep in place', text: 'No matching branch', x: 564, y: center + ((rows - 1) * 155) / 2 - 50, width: 188 });
    for (const [index, data] of (value.dataNodes || []).entries()) nodes.push({ id: 'data:' + data.id, type: 'data', icon: data.type === 'variable' ? variableDefinition(data.variable).icon : 'aiResponse', title: data.name, text: data.type === 'variable' ? (data.variable === 'folder-path' ? 'Output: Folder · Task folder' : variableDefinition(data.variable).short) : data.prompt.trim() ? data.prompt.trim().replace(/\s+/g, ' ').slice(0, 90) : 'Write a prompt', x: 28, y: 40 + index * 155, width: 220, data });
    for (const logic of value.logicNodes || []) nodes.push({ id: 'logic:' + logic.id, type: 'logic', title: logic.name, text: logic.type === 'repeat' ? logic.count + ' repetitions' : 'Up to ' + logic.maxItems + ' files', x: 328, y: 80, width: 220, height: 124, logic });
    for (const node of nodes) { node.height ||= 110; node.accepts = portTypes.inputTypes(value, node.id); }
    if (value.nodes) nodes = nodes.filter(node => value.nodes.includes(node.id));
    if (value.edges || value.dataNodes || value.logicNodes) {
      const layoutEdges = [...connectionsForLayout(value), ...dataBindings(value)];
      const depths = new Map(nodes.map(node => [node.id, 0]));
      // Drafts are validated as acyclic; bounded passes also keep unfinished UI graphs safe.
      for (let pass = 0; pass < nodes.length; pass++) {
        let changed = false;
        for (const edge of layoutEdges) if (depths.has(edge.from) && depths.has(edge.to) && depths.get(edge.to) <= depths.get(edge.from)) {
          depths.set(edge.to, depths.get(edge.from) + 1); changed = true;
        }
        if (!changed) break;
      }
      const levels = new Map();
      for (const node of nodes) { const depth = depths.get(node.id); if (!levels.has(depth)) levels.set(depth, []); levels.get(depth).push(node); }
      for (const [depth, level] of levels) level.forEach((node, index) => { node.x = 28 + depth * 300; node.y = center - ((level.length - 1) * 155) / 2 + index * 155 - node.height / 2; });
    }
    return { nodes, height };
  }
  function renderGraph() {
    cancelWireDrag();
    closeNodeMenu(false);
    pageTitle.textContent = 'Task: ' + (draft.scope || 'Choose a folder'); pageTitle.title = draft.scope || 'Choose a folder';
    graphNodes = []; flowLanes = []; worldHeight = 0;
    for (const flow of canvasFlows()) {
      const built = flowNodes(flow.draft);
      const active = flow.key === activeFlowKey;
      const prefix = active ? '' : flow.key + '/';
      const offsetY = worldHeight + 65;
      flowLanes.push({ ...flow, prefix, offsetY, top: worldHeight, height: built.height + 85 });
      for (const node of built.nodes) {
        const position = flow.positions?.get(node.id); if (position) Object.assign(node, position);
        graphNodes.push({ ...node, localId: node.id, id: prefix + node.id, flowKey: flow.key, active, offsetY, y: node.y + offsetY });
      }
      // Flow labels guide initial placement; moving a node never shifts other flows.
      const extent = built.height;
      flowLanes[flowLanes.length - 1].height = extent + 85;
      worldHeight += extent + 85;
    }
    worldWidth = Math.max(1040, ...graphNodes.map(node => node.x + node.width + 60));
    if (!nodeDescription(selectedNode)) selectedNode = null;
    renderToolbox();
    nodeLayer.replaceChildren();
    for (const lane of flowLanes) {
      const label = button(lane.draft.name + (lane.dirty ? ' · Unsaved' : ' · Paused'), () => activateFlow(lane.key), 'task-flow-label');
      label.dataset.flowKey = lane.key; label.setAttribute('aria-pressed', String(lane.key === activeFlowKey)); label.style.top = (lane.top + 14) + 'px'; label.disabled = busy;
      const divider = make('div', '', 'task-flow-divider'); divider.style.top = (lane.top + lane.height - 1) + 'px'; nodeLayer.append(label, divider);
    }
    for (const node of graphNodes) {
      const isCondition = node.type === 'route', isLogic = Boolean(node.logic), isEvent = node.eventOutputs?.length > 1, isCategorize = node.type === 'action' && node.rule?.action === 'ai-categorize', isActionOutputs = node.actionOutputs?.length > 1 || isCategorize, isContainer = isCondition || isLogic || isEvent || isActionOutputs;
      const chooseNode = () => { if (!dragged) activateFlow(node.flowKey, node.localId); };
      const card = isContainer ? make('div', '', 'task-node task-node-' + node.type) : button('', chooseNode, 'task-node task-node-' + node.type);
      if (isContainer) { card.setAttribute('role', 'group'); card.addEventListener('click', event => { if (!event.target.closest('[data-condition-control]')) chooseNode(); }); }
      if (node.data) card.dataset.dataType = node.data.type;
      card.dataset.nodeId = node.id; card.dataset.flowKey = node.flowKey; card.dataset.activeFlow = String(node.active); card.dataset.selected = String(node.id === selectedNode);
      card.style.left = node.x + 'px'; card.style.top = node.y + 'px'; card.style.width = node.width + 'px'; card.style.height = node.height + 'px';
      card.setAttribute('aria-label', node.title + ': ' + node.text + '. Select to edit.');
      if (!isContainer) { card.setAttribute('aria-pressed', String(node.id === selectedNode)); card.disabled = busy; }
      const top = make('div', '', 'task-node-heading'); const glyph = make('span', '', 'task-node-icon'); glyph.append(icon(node.icon || node.type));
      top.append(glyph, make('strong', node.title));
      if (node.accepts?.length) { const accepts = make('span', node.rule?.action === 'move' ? 'File + Folder' : node.accepts.length > 1 ? 'File / Folder' : node.accepts[0] === 'folder' ? 'Folder' : 'File', 'task-node-input-type'); accepts.title = node.rule?.action === 'move' ? 'File input + destination Folder input' : 'Input: ' + node.accepts.join(' or '); accepts.setAttribute('aria-label', accepts.title); top.append(accepts); }
      let handle = card;
      if (isContainer) {
        handle = button('', chooseNode, 'task-condition-header'); handle.dataset.conditionControl = 'true'; handle.disabled = busy;
        handle.setAttribute('aria-pressed', String(node.id === selectedNode)); handle.setAttribute('aria-label', 'Select ' + (isEvent ? 'event' : isActionOutputs ? 'action' : isLogic ? 'logic' : 'condition') + ' node. Drag to arrange; Alt and arrow keys move it.');
        handle.append(top); card.append(handle);
        if (isCondition) {
        const rows = make('div', '', 'task-condition-rows');
        node.conditions.forEach(condition => {
          const row = make('div', '', 'task-condition-line'); row.dataset.conditionControl = 'true';
          const branch = button(conditionLabel(condition), event => openBranchPicker(node, event.currentTarget, condition.id), 'task-condition-row');
          branch.dataset.conditionId = condition.id; branch.dataset.flowKey = node.flowKey;
          branch.setAttribute('aria-label', 'Branch from ' + conditionLabel(condition)); branch.setAttribute('aria-current', String(node.active && selectedConditionId === condition.id)); branch.title = 'Choose the next action for ' + conditionLabel(condition); branch.disabled = busy;
          const edit = button('✎', () => selectCondition(node.flowKey, condition.id), 'task-condition-edit'); edit.disabled = busy; edit.setAttribute('aria-label', 'Edit ' + conditionLabel(condition));
          row.append(branch, edit); rows.append(row);
        });
        const addConditionButton = button('+ Add condition', () => addCondition(node.flowKey), 'task-add-condition'); addConditionButton.disabled = busy; addConditionButton.dataset.conditionControl = 'true'; addConditionButton.dataset.flowKey = node.flowKey; addConditionButton.dataset.activeFlow = String(node.active);
        card.append(rows, addConditionButton);
        } else {
          const outputs = make('div', '', 'task-condition-rows');
          for (const [port, label] of (isEvent || isActionOutputs ? (node.eventOutputs || node.actionOutputs).map(output => [output.port, output.label]) : [['body', node.logic.type === 'repeat' ? 'Each repetition' : 'Each file'], ['done', node.logic.type === 'for-each-file' ? 'After loop · Folder' : 'After loop']])) {
            const line = make('div', '', 'task-logic-line'); line.dataset.conditionControl = 'true';
            const choose = button(label, event => openBranchPicker(node, event.currentTarget, undefined, port), 'task-logic-output'); choose.dataset.logicPort = port; choose.title = node.logic && port === 'done' ? (node.logic.type === 'for-each-file' ? 'Passes the original input folder after all files finish, including an empty folder.' : 'Passes the original input after all repetitions finish.') : isEvent && port === 'folder' ? 'The folder containing this file' : port === 'original' ? 'The source file, unchanged by copying' : port === 'copied' ? 'The new file at the copy destination' : label; choose.disabled = busy;
            line.append(choose); outputs.append(line);
          }
          card.append(outputs);
          if (isCategorize) { const add = button('+ Add condition', () => addAICategory(node.rule.id, node.flowKey), 'task-add-condition'); add.dataset.conditionControl = 'true'; add.disabled = busy; card.append(add); }
        }
      } else {
        card.append(top);
        if (node.rule?.action === 'ai-action') {
          const description = make('span', node.text, 'task-node-description task-node-ai-description');
          description.title = node.text; card.append(description);
        } else if (!node.rule?.filenameInput) card.append(make('span', node.eventOutputs ? 'Output: ' + node.eventOutputs[0].label : node.text, 'task-node-description'));
      }
      if (node.localId !== 'trigger' && !node.data) { const port = make('i', '', 'task-port task-port-in'); port.style.top = (node.height / 2 - 5) + 'px'; port.dataset.inputType = 'flow'; port.dataset.accepts = node.accepts.join(' '); port.title = 'Input: ' + node.accepts.join(' or ') + ' · drop a compatible output here'; card.append(port); }
      if (node.type !== 'skip' && !node.terminal && !isContainer) card.append(make('i', '', 'task-port task-port-out'));
      if (node.type === 'action' && node.rule?.action === 'rename') {
        const input = make('i', '', 'task-port task-port-filename'); input.dataset.inputType = 'filename'; input.title = 'Filename input · drop AI Response or a variable output here'; card.append(input);
        const label = make('span', node.rule.filenameInput ? 'Filename · ' + node.text : 'Filename', 'task-node-filename-input'); card.append(label);
      }
      if (node.type === 'action' && node.rule?.action === 'move') {
        const input = make('i', '', 'task-port task-port-destination'); input.dataset.inputType = 'destination'; input.title = 'Destination folder · drop a folder output here'; card.append(input);
        const edge = canvasFlows().find(flow => flow.key === node.flowKey).draft.edges?.find(edge => edge.to === node.localId && edge.input === 'destination');
        card.append(make('span', edge ? 'Destination · Folder input' : 'Destination · ' + (node.rule.destination ? basename(node.rule.destination) : 'Folder input or path'), 'task-node-filename-input'));
      }
      card.setAttribute('aria-haspopup', 'menu'); card.setAttribute('aria-controls', nodeMenu.id);
      if (isContainer) { handle.setAttribute('aria-haspopup', 'menu'); handle.setAttribute('aria-controls', nodeMenu.id); }
      card.addEventListener('contextmenu', event => {
        event.preventDefault(); event.stopPropagation();
        const conditionId = event.target.closest('.task-condition-line')?.querySelector('.task-condition-row')?.dataset.conditionId;
        const bounds = event.target.getBoundingClientRect();
        openNodeMenu(node, conditionId, event.clientX || bounds.left + bounds.width / 2, event.clientY || bounds.top + bounds.height / 2);
      });
      card.addEventListener('keydown', event => {
        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
        event.preventDefault(); event.stopPropagation();
        const conditionId = event.target.closest('.task-condition-line')?.querySelector('.task-condition-row')?.dataset.conditionId;
        const bounds = event.target.getBoundingClientRect(); openNodeMenu(node, conditionId, bounds.left + 12, bounds.bottom);
      });
      if (node.active) attachNodeDrag(card, node, handle); nodeLayer.append(card);
      const ports = node.terminal ? [] : isCondition ? node.conditions : isLogic ? [{ logicPort: 'body' }, { logicPort: 'done' }] : node.eventOutputs || isCategorize || node.actionOutputs?.length ? (node.eventOutputs || node.actionOutputs).map(output => ({ logicPort: output.port })) : node.type !== 'skip' ? [null] : [];
      for (const condition of ports) {
        const outputName = node.logic && condition?.logicPort === 'done' ? (node.logic.type === 'for-each-file' ? 'After loop · Original input folder' : 'After loop · Original input') : node.actionOutputs?.find(output => output.port === condition?.logicPort)?.label || portLabel(condition?.logicPort);
        const add = button('+', event => openBranchPicker(node, event.currentTarget, condition?.id, condition?.logicPort), 'task-node-add');
        add.dataset.sourceId = node.localId; add.dataset.flowKey = node.flowKey; add.dataset.activeFlow = String(node.active);
        if (condition?.id) add.dataset.conditionId = condition.id;
        if (condition?.logicPort) add.dataset.logicPort = condition.logicPort;
        add.setAttribute('aria-pressed', String(Boolean(branchContext && node.active && branchContext.sourceId === node.localId && branchContext.conditionId === condition?.id && branchContext.port === condition?.logicPort)));
        add.disabled = busy; add.setAttribute('aria-label', node.data ? 'Use ' + node.title + ' as input' : 'Add a branch from ' + (condition?.logicPort ? outputName : condition ? conditionLabel(condition) : node.title)); add.title = node.data && portTypes.dataOutputType(node.data) === 'folder' ? 'Folder output · drag to a folder input, or click to choose the next action' : node.data ? 'Text output · drag to a filename input, or click to use the toolbox' : (condition?.logicPort ? outputName + ' output · ' : '') + 'Drag to a compatible input, or click to use the toolbox';
        add.style.left = (node.x + node.width) + 'px'; add.style.top = (node.y + outputOffset(node, condition?.id, condition?.logicPort)) + 'px'; nodeLayer.append(add);
      }
    }
    world.style.width = worldWidth + 'px'; world.style.height = worldHeight + 'px';
    drawEdges(); renderSteps(); applyZoom(); renderLibrary();
  }
  function drawEdges() {
    wires.replaceChildren(); wires.setAttribute('width', String(worldWidth)); wires.setAttribute('height', String(worldHeight));
    function edge(from, to, label, kind = '', conditionId, port) {
      const a = nodeDescription(from), b = nodeDescription(to);
      if (!a || !b) return;
      const x1 = a.x + a.width, y1 = a.y + outputOffset(a, conditionId, port), x2 = b.x, y2 = b.y + (['task-edge-data', 'task-edge-folder'].includes(kind) ? 84 : b.height / 2);
      const bend = Math.max(40, Math.abs(x2 - x1) * .55);
      const path = document.createElementNS(wires.namespaceURI, 'path');
      path.setAttribute('d', `M${x1} ${y1} C${x1 + bend} ${y1},${x2 - bend} ${y2},${x2} ${y2}`);
      path.setAttribute('class', 'task-edge ' + kind); if (conditionId) path.dataset.conditionId = conditionId; if (port) path.dataset.port = port; path.dataset.connectionType = kind === 'task-edge-data' ? 'data' : kind === 'task-edge-folder' ? 'destination' : 'flow'; path.dataset.fromNode = a.localId; path.dataset.toNode = b.localId; path.dataset.flowKey = a.flowKey; path.dataset.activeFlow = String(a.active); wires.append(path);
      if (label) {
        const text = document.createElementNS(wires.namespaceURI, 'text');
        text.setAttribute('x', String((x1 + x2) / 2)); text.setAttribute('y', String((y1 + y2) / 2 - 10));
        text.setAttribute('text-anchor', 'middle'); text.setAttribute('class', 'task-edge-label'); text.textContent = label.length > 22 ? label.slice(0, 20) + '…' : label; wires.append(text);
      }
    }
    for (const lane of flowLanes) {
      const id = local => lane.prefix + local;
      for (const connection of connectionsFor(lane.draft)) {
        const rule = lane.draft.rules.find(rule => connection.to === 'destination:' + rule.id || connection.to === 'action:' + rule.id);
        const condition = lane.draft.conditions?.find(item => item.id === connection.conditionId);
        edge(id(connection.from), id(connection.to), connection.input === 'destination' ? 'Destination folder' : connection.port ? (portLabel(connection.port, connection.from, lane.draft)) : condition ? conditionLabel(condition) : connection.branch === 'otherwise' || connection.from === 'route' && connection.to === 'skip' ? 'Otherwise' : connection.from === 'route' && rule ? branchLabel(rule) : '', connection.input === 'destination' ? 'task-edge-folder' : connection.branch === 'otherwise' || connection.to === 'skip' ? 'task-edge-fallback' : '', connection.conditionId, connection.port);
      }
      for (const binding of dataBindings(lane.draft)) edge(id(binding.from), id(binding.to), 'Filename', 'task-edge-data');
    }
  }
  function cancelWireDrag() {
    const current = wireDrag; wireDrag = null;
    nodeLayer.querySelectorAll('[data-drop-state]').forEach(port => delete port.dataset.dropState);
    viewport.classList.remove('task-connecting');
    current?.path?.remove();
    if (current && viewport.hasPointerCapture(current.pointerId)) viewport.releasePointerCapture(current.pointerId);
  }
  function wireIssue(source, target, inputType, conditionId, port) {
    if (!source || !target || source.flowKey !== target.flowKey || source.localId === target.localId) return 'Connect different nodes within the same flow.';
    if (source.data && (portTypes.dataOutputType(source.data) !== 'folder' || inputType === 'filename')) return inputType === 'filename' && target.rule?.action === 'rename' ? null : 'Text outputs connect to a Rename filename input.';
    if (!['flow', 'destination'].includes(inputType)) return 'Connect this output to a compatible input.';
    if (!canConnect(source.localId, target.localId, connectionsFor(draft), { port: actualOutputPort(source.localId, port), conditionId, input: inputType })) return 'This connection is duplicated, invalid, or would create a cycle.';
    if (source.logic && !['body', 'done'].includes(port)) return 'Choose a loop output.';
    if (source.localId === 'route') {
      const condition = draft.conditions?.find(item => item.id === conditionId);
      if (!condition) return 'Choose a condition row output.';
      if (condition.type === 'match' && (!condition.extensions.length || condition.extensions.length > 30 || condition.extensions.some(ext => !/^(?:\*|[a-z0-9_-]{1,24})$/.test(ext)))) return 'Configure this condition before connecting it.';
      if (!target.rule && !target.logic && !(target.localId === 'skip' && condition.type === 'otherwise')) return 'Connect a condition to an action, loop, or Otherwise terminal.';
    }
    return portTypes.connectionIssue({ ...draft, edges: connectionsFor(draft) }, { from: source.localId, to: target.localId, ...(inputType === 'destination' ? { input: 'destination' } : {}), ...(actualOutputPort(source.localId, port) ? { port: actualOutputPort(source.localId, port) } : {}) });
  }
  function inputNode(element) { return nodeDescription(element.closest('.task-node')?.dataset.nodeId); }
  function findWireInput(x, y) {
    let closest = null, distance = 18;
    for (const input of nodeLayer.querySelectorAll('[data-input-type]')) {
      const bounds = input.getBoundingClientRect();
      const delta = Math.hypot(x - bounds.left - bounds.width / 2, y - bounds.top - bounds.height / 2);
      if (delta < distance) { distance = delta; closest = input; }
    }
    return closest;
  }
  nodeLayer.addEventListener('pointerdown', event => {
    if (busy || event.button !== 0 || wireDrag) return;
    const output = event.target.closest('.task-node-add, .task-port-out');
    const input = event.target.closest('[data-input-type]');
    if (input) { event.stopPropagation(); return; }
    if (!output) return;
    event.stopPropagation();
    const flowKey = output.dataset.flowKey || output.closest('.task-node')?.dataset.flowKey;
    const sourceId = output.dataset.sourceId || nodeDescription(output.closest('.task-node')?.dataset.nodeId)?.localId;
    if (flowKey !== activeFlowKey) activateFlow(flowKey, sourceId);
    closeNodeMenu(false);
    const source = nodeDescription(sourceId); if (!source) return;
    wireDrag = { pointerId: event.pointerId, source, conditionId: output.dataset.conditionId, port: output.dataset.logicPort, x: event.clientX, y: event.clientY, moved: false, target: null };
  }, { capture: true });
  document.addEventListener('pointermove', event => {
    const current = wireDrag; if (!current || current.pointerId !== event.pointerId) return;
    if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 4) return;
    event.preventDefault();
    if (!current.moved) {
      current.moved = true; suppressWireClick = true;
      closeBranchPicker(false);
      viewport.setPointerCapture(event.pointerId); viewport.classList.add('task-connecting');
      current.path = document.createElementNS(wires.namespaceURI, 'path');
      current.path.setAttribute('class', 'task-edge task-edge-drag' + (current.source.data ? ' task-edge-data' : '')); wires.append(current.path);
      for (const input of nodeLayer.querySelectorAll('[data-input-type]')) if (!wireIssue(current.source, inputNode(input), input.dataset.inputType, current.conditionId, current.port)) input.dataset.dropState = 'compatible';
    }
    const input = findWireInput(event.clientX, event.clientY);
    current.target = input;
    for (const port of nodeLayer.querySelectorAll('[data-drop-state]')) if (port.dataset.dropState === 'hover') port.dataset.dropState = 'compatible'; else if (port.dataset.dropState === 'invalid') delete port.dataset.dropState;
    const issue = input && wireIssue(current.source, inputNode(input), input.dataset.inputType, current.conditionId, current.port);
    if (input) input.dataset.dropState = issue ? 'invalid' : 'hover';
    const bounds = world.getBoundingClientRect();
    const x1 = current.source.x + current.source.width, y1 = current.source.y + outputOffset(current.source, current.conditionId, current.port);
    const targetBounds = input?.getBoundingClientRect();
    const x2 = ((targetBounds ? targetBounds.left + targetBounds.width / 2 : event.clientX) - bounds.left) / zoom;
    const y2 = ((targetBounds ? targetBounds.top + targetBounds.height / 2 : event.clientY) - bounds.top) / zoom;
    const bend = Math.max(40, Math.abs(x2 - x1) * .55);
    current.path.setAttribute('d', `M${x1} ${y1} C${x1 + bend} ${y1},${x2 - bend} ${y2},${x2} ${y2}`);
  }, { passive: false });
  document.addEventListener('pointerup', event => {
    const current = wireDrag; if (!current || current.pointerId !== event.pointerId) return;
    const input = current.moved ? findWireInput(event.clientX, event.clientY) : null;
    const target = input && inputNode(input);
    const issue = input && wireIssue(current.source, target, input.dataset.inputType, current.conditionId, current.port);
    cancelWireDrag();
    if (!current.moved) return;
    setTimeout(() => { suppressWireClick = false; }, 0);
    if (!target || issue) return status(issue || 'Connection canceled. Drop onto a compatible input.', Boolean(issue));
    if (current.source.data && input.dataset.inputType === 'filename') {
      bindFilename(target.rule, current.source.data.id);
    } else {
      const condition = draft.conditions?.find(item => item.id === current.conditionId);
      const branch = condition && { type: condition.type, conditionId: condition.id, extensions: condition.type === 'otherwise' ? ['*'] : [...condition.extensions] };
      ensureExplicitNodes(); draft.edges ||= connectionsFor(draft);
      if (target.rule && branch) target.rule.extensions = branch.extensions;
      connectBranch(current.source.localId, target.localId, branch, current.port, input.dataset.inputType);
      edited(); renderGraph(); renderInspector();
    }
    status('Connected ' + current.source.title + ' to ' + target.title + '. Save the flow to keep this connection.');
  });
  document.addEventListener('pointercancel', () => { cancelWireDrag(); suppressWireClick = false; });
  viewport.addEventListener('lostpointercapture', () => { if (wireDrag) { cancelWireDrag(); suppressWireClick = false; } });
  window.addEventListener('blur', () => { cancelWireDrag(); suppressWireClick = false; });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && wireDrag) { event.preventDefault(); event.stopPropagation(); cancelWireDrag(); status('Connection canceled.'); }
  }, { capture: true });
  document.addEventListener('click', event => {
    if (suppressWireClick) { event.preventDefault(); event.stopPropagation(); suppressWireClick = false; }
  }, { capture: true });
  function attachNodeDrag(card, node, handle = card) {
    let start = null;
    handle.addEventListener('pointerdown', event => {
      if (busy || event.button !== 0) return;
      const bounds = world.getBoundingClientRect();
      dragged = false; start = { x: event.clientX, y: event.clientY, grabX: (event.clientX - bounds.left) / zoom - node.x, grabY: (event.clientY - bounds.top) / zoom - node.y };
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
      if (!start) return;
      const dx = (event.clientX - start.x) / zoom, dy = (event.clientY - start.y) / zoom;
      if (!dragged && Math.hypot(dx, dy) < 4) return;
      const bounds = world.getBoundingClientRect();
      dragged = true; cameraAdjusted = true; node.x = (event.clientX - bounds.left) / zoom - start.grabX; node.y = (event.clientY - bounds.top) / zoom - start.grabY;
      positions.set(node.localId, { x: node.x, y: node.y - node.offsetY }); card.style.left = node.x + 'px'; card.style.top = node.y + 'px'; positionNodeAdd(node); drawEdges();
    });
    const end = () => { start = null; setTimeout(() => { dragged = false; }, 0); };
    handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end); handle.addEventListener('lostpointercapture', end);
    card.addEventListener('keydown', event => {
      if (event.target !== card && event.target !== handle || !event.key.startsWith('Arrow')) return;
      event.preventDefault();
      if (event.altKey) {
        cameraAdjusted = true;
        node.x += event.key === 'ArrowRight' ? 16 : event.key === 'ArrowLeft' ? -16 : 0;
        node.y += event.key === 'ArrowDown' ? 16 : event.key === 'ArrowUp' ? -16 : 0;
        positions.set(node.localId, { x: node.x, y: node.y - node.offsetY }); card.style.left = node.x + 'px'; card.style.top = node.y + 'px'; positionNodeAdd(node); drawEdges();
      } else {
        const index = graphNodes.findIndex(item => item.id === node.id), delta = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
        const next = graphNodes[(index + delta + graphNodes.length) % graphNodes.length]; activateFlow(next.flowKey, next.localId); const target = nodeLayer.querySelector('[data-node-id=\"' + next.localId + '\"]'); (target?.querySelector('.task-condition-header') || target)?.focus();
      }
    });
  }
  function renderSteps() {
    steps.replaceChildren();
    for (const node of graphNodes) {
      const item = make('li'); item.dataset.activeFlow = String(node.active); const choose = button('', () => activateFlow(node.flowKey, node.localId));
      choose.append(make('strong', canvasFlows().find(flow => flow.key === node.flowKey).draft.name + ' / ' + node.title), make('span', node.rule ? branchLabel(node.rule) + ' · ' + node.text : node.text));
      choose.setAttribute('aria-pressed', String(node.id === selectedNode)); choose.disabled = busy; item.append(choose); steps.append(item);
    }
  }
  function setView(value) {
    finishPan(); closeNodeMenu(false);
    view = value; viewport.hidden = view !== 'flow'; steps.hidden = view !== 'steps';
    flowToggle.setAttribute('aria-pressed', String(view === 'flow')); stepsToggle.setAttribute('aria-pressed', String(view === 'steps'));
    if (view === 'flow') requestAnimationFrame(() => fit());
  }
  function syncGrid() {
    viewport.style.backgroundPosition = (camera.x - viewport.scrollLeft) + 'px ' + (camera.y - viewport.scrollTop) + 'px';
  }
  function applyCamera() {
    world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${zoom})`;
    syncGrid();
  }
  function applyZoom() {
    applyCamera();
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    world.style.setProperty('--task-control-scale', String(1 / zoom));
    world.style.setProperty('--task-row-control-scale', String(Math.min(1 / zoom, 1.5)));
  }
  function setZoom(value, manual = true) {
    if (manual) cameraAdjusted = true;
    zoom = Math.max(manual ? Math.min(.02, zoom) : Number.EPSILON, Math.min(1.6, value)); applyZoom();
  }
  function zoomAt(value, clientX, clientY) {
    const before = world.getBoundingClientRect();
    const anchorX = (clientX - before.left) / zoom, anchorY = (clientY - before.top) / zoom;
    setZoom(value);
    // Keep the same graph point under the pointer while changing scale.
    const after = world.getBoundingClientRect();
    camera.x += clientX - (after.left + anchorX * zoom);
    camera.y += clientY - (after.top + anchorY * zoom);
    applyCamera();
  }
  // Wheel/trackpad scrolling pans; Chromium exposes pinch as Ctrl+wheel.
  // https://developer.mozilla.org/en-US/docs/Web/API/Element/wheel_event
  viewport.addEventListener('wheel', event => {
    if (view !== 'flow' || !dialog.open) return;
    event.preventDefault(); event.stopPropagation();
    if (busy || pan || wireDrag || !Number.isFinite(event.deltaY)) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    if (!event.ctrlKey) {
      cameraAdjusted = true; closeNodeMenu(false);
      camera.x -= (event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX) * unit;
      camera.y -= (event.shiftKey && !event.deltaX ? 0 : event.deltaY) * unit;
      applyCamera(); return;
    }
    const delta = Math.max(-200, Math.min(200, event.deltaY * unit));
    zoomAt(zoom * Math.exp(-delta * .01), event.clientX, event.clientY);
  }, { passive: false, capture: true });
  function resetCamera() {
    finishPan(); camera.x = 0; camera.y = 0; cameraAdjusted = false;
    viewport.scrollLeft = 0; viewport.scrollTop = 0;
  }
  function fit(force = false) {
    if (!dialog.open || view !== 'flow' || !viewport.clientWidth || !force && (cameraAdjusted || pan)) return;
    resetCamera();
    const bounds = window.sorloCanvasGeometry.contentBounds([...graphNodes, ...flowLanes.map(lane => ({ x: 0, y: lane.top + 14, width: 240, height: 32 }))]);
    const fitted = window.sorloCanvasGeometry.fitCamera(bounds, viewport.clientWidth, viewport.clientHeight);
    setZoom(fitted.zoom, false); camera.x = fitted.x; camera.y = fitted.y; applyCamera();
  }
  let pan = null;
  function finishPan(event) {
    if (event && pan?.pointerId !== event.pointerId) return;
    const active = pan; pan = null; viewport.classList.remove('panning');
    if (active && viewport.hasPointerCapture(active.pointerId)) viewport.releasePointerCapture(active.pointerId);
    if (event?.type === 'pointerup' && active?.button === 0 && !active.moved) selectNode(null);
  }
  viewport.addEventListener('pointerdown', event => {
    if (pan || wireDrag || ![0, 1].includes(event.button)) return;
    // Capture before node handlers only when this gesture belongs to the camera.
    // Left-drag keeps node and row controls intact; middle-drag can pan anywhere.
    if (event.button === 0 && event.target.closest('.task-node, .task-node-add, button, input, select, textarea, a, [role="button"]')) return;
    event.preventDefault(); event.stopPropagation(); closeBranchPicker(false); closeNodeMenu(false);
    viewport.focus({ preventScroll: true });
    pan = { pointerId: event.pointerId, button: event.button, x: event.clientX, y: event.clientY, cameraX: camera.x, cameraY: camera.y, moved: false };
    viewport.setPointerCapture(event.pointerId); viewport.classList.add('panning');
  }, { capture: true });
  viewport.addEventListener('pointermove', event => {
    if (!pan || event.pointerId !== pan.pointerId) return;
    const dx = event.clientX - pan.x, dy = event.clientY - pan.y;
    if (!pan.moved && Math.hypot(dx, dy) < 3) return;
    event.preventDefault(); pan.moved = true; cameraAdjusted = true;
    camera.x = pan.cameraX + dx; camera.y = pan.cameraY + dy;
    applyCamera();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) viewport.addEventListener(type, finishPan);
  viewport.addEventListener('auxclick', event => { if (event.button === 1) event.preventDefault(); });
  viewport.addEventListener('scroll', () => { syncGrid(); closeNodeMenu(false); }, { passive: true });
  viewport.addEventListener('keydown', event => {
    if (event.target !== viewport || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Home') { event.preventDefault(); event.stopPropagation(); fit(true); return; }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation(); closeBranchPicker(false); closeNodeMenu(false);
    const distance = event.shiftKey ? 240 : 60; cameraAdjusted = true;
    camera.x += event.key === 'ArrowLeft' ? distance : event.key === 'ArrowRight' ? -distance : 0;
    camera.y += event.key === 'ArrowUp' ? distance : event.key === 'ArrowDown' ? -distance : 0;
    applyCamera();
  });
  window.addEventListener('blur', () => { finishPan(); closeNodeMenu(false); });
  window.addEventListener('resize', () => closeNodeMenu(false));

  function deleteNode(flowKey, nodeId) {
    if (busy) return;
    closeNodeMenu(false); closeBranchPicker(false); finishPan();
    if (flowKey !== activeFlowKey) activateFlow(flowKey, nodeId);
    const node = nodeDescription(nodeId); if (!node) return;
    ensureExplicitNodes(); draft.nodes = draft.nodes.filter(id => id !== nodeId);
    if (node.data) {
      draft.dataNodes = draft.dataNodes.filter(item => item.id !== node.data.id);
      for (const rule of draft.rules) if (rule.filenameInput?.nodeId === node.data.id) rule.filenameInput.nodeId = null;
    }
    if (node.logic) draft.logicNodes = draft.logicNodes.filter(item => item.id !== node.logic.id);
    if (nodeId === 'trigger') draft.trigger = null;
    if (nodeId === 'route') { delete draft.conditions; selectedConditionId = null; }
    if (node.rule && !draft.nodes.includes('action:' + node.rule.id) && !draft.nodes.includes('destination:' + node.rule.id)) draft.rules = draft.rules.filter(rule => rule.id !== node.rule.id);
    positions.delete(nodeId); selectedNode = null; selectedConditionId = null;
    pruneConnections(); edited(); renderGraph(); renderInspector();
    status(node.title + ' deleted from this flow. Save flow to keep the change.'); viewport.focus({ preventScroll: true });
  }
  function deleteCondition(flowKey, conditionId) {
    if (busy) return;
    closeNodeMenu(false); closeBranchPicker(false);
    if (flowKey !== activeFlowKey) activateFlow(flowKey, 'route');
    if (!draft.conditions?.some(condition => condition.id === conditionId)) return;
    draft.conditions = draft.conditions.filter(condition => condition.id !== conditionId); selectedNode = 'route'; selectedConditionId = null;
    pruneConnections(); positions.delete('route'); edited(); renderGraph(); renderInspector();
    status('Condition deleted. Its connected nodes remain in the flow.');
    nodeLayer.querySelector('[data-node-id="route"] .task-condition-header')?.focus();
  }
  function closeNodeMenu(restoreFocus = true) {
    const context = nodeMenuContext; nodeMenuContext = null; nodeMenu.hidden = true;
    if (!context) return;
    const card = [...nodeLayer.querySelectorAll('.task-node')].find(node => node.dataset.flowKey === context.flowKey && node.dataset.nodeId === context.nodeId);
    const target = context.conditionId ? [...(card?.querySelectorAll('.task-condition-row') || [])].find(row => row.dataset.conditionId === context.conditionId) : card?.querySelector('.task-condition-header') || card;
    target?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) target?.focus({ preventScroll: true });
  }
  function openNodeMenu(node, conditionId, x, y) {
    if (busy) return;
    closeNodeMenu(false); closeBranchPicker(false); finishPan();
    activateFlow(node.flowKey, node.localId);
    const condition = conditionId && draft.conditions?.find(item => item.id === conditionId);
    nodeMenuContext = { flowKey: activeFlowKey, nodeId: node.localId, conditionId: condition?.id };
    const context = nodeMenuContext;
    nodeMenu.replaceChildren(make('div', condition?.logicPort ? outputName : condition ? conditionLabel(condition) : node.title, 'task-node-menu-title'));
    function item(label, glyph, action, className = '') {
      const control = button('', () => { closeNodeMenu(false); action(); }, 'task-node-menu-item ' + className);
      control.setAttribute('role', 'menuitem'); control.append(icon(glyph), make('span', label)); nodeMenu.append(control); return control;
    }
    item(condition ? 'Edit condition' : 'Edit node', 'rename', () => {
      if (condition) selectCondition(context.flowKey, condition.id);
      else { selectNode(context.nodeId); [...inspector.querySelectorAll('input:not([readonly]):not(:disabled), select:not(:disabled), button:not(:disabled)')].find(control => control.getClientRects().length)?.focus(); }
    });
    if (node.localId === 'route' && !condition) item('Add condition', 'condition', () => addCondition(context.flowKey));
    const separator = make('div', '', 'task-node-menu-separator'); separator.setAttribute('role', 'separator'); nodeMenu.append(separator);
    item(condition ? 'Delete condition' : 'Delete node', 'trash', () => condition ? deleteCondition(context.flowKey, condition.id) : deleteNode(context.flowKey, context.nodeId), 'task-menu-delete');
    const card = nodeLayer.querySelector('[data-node-id="' + context.nodeId + '"]');
    const target = condition ? [...(card?.querySelectorAll('.task-condition-row') || [])].find(row => row.dataset.conditionId === condition.id) : card?.querySelector('.task-condition-header') || card;
    target?.setAttribute('aria-expanded', 'true');
    nodeMenu.hidden = false;
    const bounds = dialog.getBoundingClientRect();
    nodeMenu.style.left = Math.max(bounds.left + 6, Math.min(x, bounds.right - nodeMenu.offsetWidth - 6)) + 'px';
    nodeMenu.style.top = Math.max(bounds.top + 6, Math.min(y, bounds.bottom - nodeMenu.offsetHeight - 6)) + 'px';
    nodeMenu.querySelector('[role=menuitem]')?.focus();
  }
  nodeMenu.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeNodeMenu(); return; }
    if (event.key === 'Tab') { closeNodeMenu(false); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const items = [...nodeMenu.querySelectorAll('[role=menuitem]')]; const index = items.indexOf(document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  });
  nodeMenu.addEventListener('focusout', () => setTimeout(() => { if (nodeMenuContext && !nodeMenu.contains(document.activeElement)) closeNodeMenu(false); }, 0));
  nodeMenu.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation(); });

  function field(label, value, id, onInput) {
    const wrapper = make('label', '', 'task-field'); const input = make('input'); input.value = value; input.id = id; input.spellcheck = false;
    input.addEventListener('input', () => { onInput(input.value); edited(); renderGraph(); }); wrapper.append(make('span', label), input); return { wrapper, input };
  }
  function renderInspector() {
    inspectorContent.replaceChildren(); const node = nodeDescription(selectedNode);
    const visibilityChanged = inspector.hidden !== !node; inspector.hidden = !node;
    if (visibilityChanged) requestAnimationFrame(() => fit());
    if (!node) return;
    const heading = make('div', '', 'task-inspector-heading');
    const badge = make('span', '', 'task-inspector-badge task-node-' + node.type); badge.append(icon(node.icon || node.type));
    const remove = button('', () => deleteNode(activeFlowKey, node.localId), 'task-remove-node task-inspector-delete'); remove.append(icon('trash')); remove.title = 'Delete node'; remove.setAttribute('aria-label', 'Delete ' + node.title + ' node');
    heading.append(badge, make('h2', node.title), remove); inspectorContent.append(heading);
    if (node.id === 'trigger') renderTriggerSettings();
    if (node.data) renderDataInspector(node.data);
    if (node.logic) renderLogicInspector(node.logic);
    const rule = node.rule;
    if (rule) {
      const card = make('div', '', 'task-rule'); card.dataset.ruleId = rule.id;
      const extensions = field('File extensions', rule.extensions.join(', '), 'task-extensions', value => { rule.extensions = value.split(',').map(part => part.trim().replace(/^\./, '').toLowerCase()).filter(Boolean); });
      extensions.input.placeholder = 'pdf, docx  or  *';
      if (draft.conditions) {
        extensions.wrapper.hidden = true;
        const edge = draft.edges.find(edge => edge.from === 'route' && ['action:' + rule.id, 'destination:' + rule.id].includes(edge.to));
        const condition = draft.conditions.find(item => item.id === edge?.conditionId);
        card.append(make('p', condition ? 'From: ' + conditionLabel(condition) : 'No condition connected', 'task-help'));
        if (condition) card.append(button('Edit condition', () => selectCondition(activeFlowKey, condition.id), 'task-text-action'));
      } else if (!draft.nodes.includes('route')) {
        extensions.wrapper.hidden = true;
        card.append(make('p', 'This action receives every file from the starting event. Add Conditions if you want to filter by file type.', 'task-help'));
      }
      card.append(extensions.wrapper);
      if (rule.action === 'ai-categorize') {
        renderAICategorizeSettings(card, rule);
      } else if (rule.action === 'ai-action') {
        renderAIActionSettings(card, rule);
      } else if (rule.action === 'delete') {
        card.append(make('p', 'Input: File or folder. This action ends the branch.', 'task-help'), make('p', 'Move the connected file or folder (including its contents) to the system Trash or Recycle Bin after review and confirmation. Execution is not connected yet; saving this draft deletes nothing.', 'task-help'));
      } else if (rule.action === 'unzip') {
        card.append(make('p', 'Input: ZIP archive file. Output: Extracted folder.', 'task-help'), make('p', 'Extract into a new folder named after the archive beside the ZIP, keeping the original archive. Extraction is not connected yet; this node currently saves the flow only.', 'task-help'));
      } else if (rule.action === 'rename') {
        renderRenameInput(card, rule);
      } else if (rule.action === 'move' && draft.edges?.some(edge => edge.to === 'action:' + rule.id && edge.input === 'destination')) {
        const edge = draft.edges.find(edge => edge.to === 'action:' + rule.id && edge.input === 'destination');
        const source = nodeDescription(edge.from);
        card.append(make('p', 'Destination folder from: ' + (source?.title || edge.from) + (edge.port ? ' · ' + portLabel(edge.port) : ''), 'task-help'), button('Disconnect folder input', () => { draft.edges = draft.edges.filter(item => item !== edge); edited(); renderGraph(); renderInspector(); }, 'task-text-action'), make('p', 'The connected folder is where the file will go. Folder input resolution is not connected to previews yet.', 'task-help'));
      } else {
        const destination = field('Destination folder', rule.destination, 'task-destination', value => { rule.destination = value; }); destination.wrapper.classList.add('task-field-wide');
        const row = make('div', '', 'task-path-row'); row.append(destination.input, button('…', () => perform('Choose a destination folder…', async valid => {
          const chosen = await api.pickFolder(); if (valid() && chosen) { rule.destination = chosen; destination.input.value = chosen; edited(); renderGraph(); }
          else if (valid()) status('Folder selection cancelled.');
        }))); row.lastChild.setAttribute('aria-label', 'Choose destination folder'); destination.wrapper.replaceChildren(make('span', 'Destination folder'), row); card.append(destination.wrapper);
      }
      const index = draft.rules.indexOf(rule); const controls = make('div', '', 'task-rule-controls');
      for (const [label, delta] of (draft.conditions ? [] : [['Earlier', -1], ['Later', 1]])) {
        const reorder = button(label, () => { const next = index + delta; [draft.rules[index], draft.rules[next]] = [draft.rules[next], draft.rules[index]]; positions.clear(); edited(); renderGraph(); renderInspector(); });
        reorder.disabled = Boolean(draft.conditions) || index + delta < 0 || index + delta >= draft.rules.length || isFallbackRule(rule) || isFallbackRule(draft.rules[index + delta]); reorder.setAttribute('aria-label', 'Evaluate branch ' + label.toLowerCase()); controls.append(reorder);
      }
      if (controls.childElementCount) card.append(controls);
      inspectorContent.append(card);
    } else if (node.id === 'route') {
      renderConditionInspector();
    }
  }
  function renderSamples() {
    sampleList.replaceChildren();
    if (!samples.length) sampleList.append(make('p', 'Choose up to 100 direct files. File contents are not read.', 'task-empty'));
    for (const location of samples) {
      const chip = make('div', '', 'task-sample'); chip.title = location; chip.append(make('span', basename(location)));
      const remove = button('×', () => { samples = samples.filter(item => item !== location); preview.hidden = true; renderSamples(); status('Samples updated. Run preview again.'); });
      remove.setAttribute('aria-label', 'Remove sample ' + basename(location)); chip.append(remove); sampleList.append(chip);
    }
  }
  async function chooseSamples() {
    if (!draft.scope.trim()) return status('Choose the task folder before selecting samples.', true);
    await perform('Choose sample files…', async valid => {
      const chosen = await api.pickSamples(draft.scope) || [];
      if (valid()) { if (chosen.length) { samples = [...new Set(chosen)]; renderSamples(); preview.hidden = true; } status(chosen.length ? samples.length + ' samples selected. Ready to preview.' : 'Sample selection cancelled.'); }
    });
  }
  async function saveDraft() {
    await perform('Saving paused draft…', async valid => {
      const stored = await api.save(payload()); if (!valid()) return;
      draft = clone(stored); baseline = signature(); name.value = draft.name; scope.value = draft.scope;
      rememberFlow(); renderGraph(); renderInspector(); savedDrafts = [stored, ...savedDrafts.filter(item => item.id !== stored.id)]; renderLibrary();
      status('Saved this flow · revision ' + stored.revision + (dirty() ? ' · other flows have unsaved changes' : ' · paused')); 
    });
    if (dialog.open && !busy) save.focus();
  }
  async function runPreview() {
    if (!samples.length) { library.hidden = false; libraryToggle.setAttribute('aria-expanded', 'true'); previewSetup.open = true; sampleHead.querySelector('button')?.focus(); return status('Choose at least one sample file before running a preview.', true); }
    await perform('Checking metadata and proposed paths…', async valid => {
      const result = await api.preview(payload(), samples.slice()); if (!valid()) return;
      renderPreview(result); status('Preview complete. No files were changed.');
    });
  }
  function renderPreview(result) {
    preview.replaceChildren(); preview.hidden = false;
    const top = make('div', '', 'task-preview-head');
    top.append(make('h3', 'Run preview · ' + draft.name), make('span', Object.entries(result.summary).map(([key, count]) => count + ' ' + key).join(' · ')), button('×', () => { preview.hidden = true; fit(); }));
    top.lastChild.setAttribute('aria-label', 'Close run preview');
    const items = make('ol', '', 'task-result-list');
    for (const item of result.results) {
      const row = make('li', '', 'task-result'); row.append(make('span', item.status, 'task-result-status task-result-' + item.status));
      const source = make('p', item.source, 'task-result-path'); source.prepend(make('strong', 'Source  ')); row.append(source);
      if (item.destination) { const target = make('p', item.destination, 'task-result-path'); target.prepend(make('strong', 'Proposed ' + (item.action || 'destination') + '  ')); row.append(target); }
      row.append(make('p', item.reason, 'task-result-reason')); items.append(row);
    }
    preview.append(top, items);
  }
  new ResizeObserver(() => { if (dialog.open && view === 'flow') applyZoom(); }).observe(viewport);
  function connectionsFor(value) {
    if (value.edges) return clone(value.edges);
    const nodes = new Set(value.nodes || flowNodes(value).nodes.map(node => node.id));
    const edges = [];
    const add = (from, to) => { if (nodes.has(from) && nodes.has(to)) edges.push({ from, to }); };
    if (nodes.has('route')) add('trigger', 'route');
    if (value.conditions) return edges;
    for (const rule of value.rules) {
      const source = nodes.has('route') ? 'route' : 'trigger';
      if (nodes.has('destination:' + rule.id)) { add(source, 'destination:' + rule.id); add('destination:' + rule.id, 'action:' + rule.id); }
      else add(source, 'action:' + rule.id);
    }
    if (nodes.has('route')) add('route', 'skip'); return edges;
  }
  function pruneConnections() {
    if (draft.edges) draft.edges = draft.edges.filter(edge => draft.nodes.includes(edge.from) && draft.nodes.includes(edge.to) && (!edge.conditionId || draft.conditions?.some(condition => condition.id === edge.conditionId)));
  }
  function canConnect(from, to, edges, output) {
    if (from === to || (from.startsWith('data:') && !folderVariable(from)) || to.startsWith('data:') || from === 'skip' || to === 'trigger' || edges.some(edge => edge.from === from && edge.to === to && (!output || edge.port === output.port && edge.conditionId === output.conditionId && (edge.input || 'flow') === output.input))) return false;
    if (output?.input === 'destination' && edges.some(edge => edge.to === to && edge.input === 'destination')) return false;
    const pending = [to], seen = new Set();
    while (pending.length) {
      const id = pending.pop(); if (id === from) return false;
      if (seen.has(id)) continue; seen.add(id);
      pending.push(...edges.filter(edge => edge.from === id).map(edge => edge.to));
    }
    return true;
  }
  function portLabel(port, sourceId, value = draft) {
    if (port === 'done' && value.logicNodes?.some(node => 'logic:' + node.id === sourceId && node.type === 'for-each-file')) return 'After loop · Folder';
    if (port?.startsWith('category:')) return value.rules.filter(rule => !sourceId || 'action:' + rule.id === sourceId).flatMap(rule => rule.categories || []).find(category => 'category:' + category.id === port)?.label || 'Category';
    return { file: 'File', folder: 'Folder', body: 'Loop body', done: 'After loop', original: 'Original file', copied: 'Copied file' }[port] || port; }
  function actualOutputPort(sourceId, port) { return port || (sourceId === 'trigger' ? portTypes.eventOutputs(draft.trigger)[0].port : undefined); }
  function newNodeTypeIssue(kind, sourceId, port) {
    const accepts = kind === 'for-each-file' ? ['folder'] : ['repeat', 'ai-action', 'skip', 'move', 'delete'].includes(kind) ? ['file', 'folder'] : ['file'];
    const sends = portTypes.outputTypes(draft, sourceId, actualOutputPort(sourceId, port), connectionsFor(draft));
    return sends.length && (kind !== 'move' || sends.length === 1) && sends.every(type => accepts.includes(type)) ? null : 'This node accepts ' + accepts.join(' or ') + ' input; this output provides ' + sends.join(' or ') + '.';
  }
  function outputOffset(node, conditionId, port) {
    if (node.rule?.action === 'ai-categorize' && node.actionOutputs) return 64 + Math.max(0, node.actionOutputs.findIndex(output => output.port === port)) * 32;
    if (node.logic || node.eventOutputs?.length > 1 || node.actionOutputs?.length > 1) return ['done', 'folder', 'copied'].includes(port) ? 96 : 64;
    if (node.type === 'route' && conditionId) return 64 + Math.max(0, node.conditions.findIndex(item => item.id === conditionId)) * 32;
    return node.height / 2;
  }
  function positionNodeAdd(node) {
    for (const add of nodeLayer.querySelectorAll('.task-node-add')) if (add.dataset.sourceId === node.localId && add.dataset.flowKey === node.flowKey) {
      add.style.left = (node.x + node.width) + 'px'; add.style.top = (node.y + outputOffset(node, add.dataset.conditionId, add.dataset.logicPort)) + 'px';
    }
  }
  function closeBranchPicker(restoreFocus = true) {
    if (!branchContext) return;
    const context = branchContext; branchContext = null; branchPicker.hidden = true;
    renderToolbox();
    if (restoreFocus) [...nodeLayer.querySelectorAll('.task-node-add')].find(item => item.dataset.flowKey === context.flowKey && item.dataset.sourceId === context.sourceId && item.dataset.conditionId === context.conditionId && item.dataset.logicPort === context.port)?.focus();
  }
  function branchError(message) { status(message, true); }
  function pickerOutcome(sourceId) {
    if (sourceId !== 'route') return null;
    const condition = draft.conditions?.find(item => item.id === branchContext?.conditionId);
    if (condition?.type === 'match' && (!condition.extensions.length || condition.extensions.length > 30 || condition.extensions.some(ext => !/^(?:\*|[a-z0-9_-]{1,24})$/.test(ext)))) { branchError('Edit this condition to use valid extensions such as pdf, jpg, or *.'); return false; }
    if (!condition) { branchError('Choose a condition row first.'); return false; }
    return { type: condition.type, extensions: condition.type === 'otherwise' ? ['*'] : [...condition.extensions], conditionId: condition.id };
  }
  function inferredInput(from, to, port) {
    const rule = draft.rules.find(rule => 'action:' + rule.id === to);
    const types = portTypes.outputTypes(draft, from, actualOutputPort(from, port), connectionsFor(draft));
    return rule?.action === 'move' && types.length === 1 && types[0] === 'folder' ? 'destination' : 'flow';
  }
  function connectBranch(from, to, branch, port, input) {
    port = actualOutputPort(from, port); input ||= inferredInput(from, to, port);
    if (input === 'destination') draft.rules.find(rule => 'action:' + rule.id === to).destination = '';
    draft.edges.push({ from, to, ...(input === 'destination' ? { input } : {}), ...(branch ? { branch: branch.type, conditionId: branch.conditionId } : {}), ...(port ? { port } : {}) });
  }
  function isFallbackRule(rule) {
    return draft.edges?.some(edge => edge.from === 'route' && edge.branch === 'otherwise' && [ 'action:' + rule.id, 'destination:' + rule.id ].includes(edge.to));
  }
  function openBranchPicker(node, anchor, conditionId, port) {
    if (busy) return;
    closeNodeMenu(false);
    if (node.localId === 'route' && !conditionId) return addCondition(node.flowKey);
    if (branchContext?.flowKey === node.flowKey && branchContext.sourceId === node.localId && branchContext.conditionId === conditionId && branchContext.port === port) return closeBranchPicker();
    if (!node.active) activateFlow(node.flowKey, node.localId);
    closeBranchPicker(false);
    branchContext = { flowKey: activeFlowKey, sourceId: node.localId, conditionId, port };
    if (conditionId) { selectedConditionId = conditionId; selectedNode = 'route'; renderInspector(); }
    toolbox.hidden = false; addRule.setAttribute('aria-expanded', 'true');
    toolboxSearch.value = ''; lastToolboxQuery = ''; activeToolboxCategory = 'actions'; toolboxCategoryBeforeSearch = 'actions';
    setToolboxSearchOpen(false);
    renderToolbox();
    status('Choose an action from the highlighted toolbox to connect this branch.');
    toolboxTabControls.get('actions')?.focus({ preventScroll: true });
    requestAnimationFrame(() => fit());
  }
  function branchAllows(category, kind) {
    if (!branchContext) return true;
    if (branchContext.sourceId.startsWith('data:') && !folderVariable(branchContext.sourceId)) return kind === 'rename';
    if (!['conditions', 'actions', 'logic'].includes(category)) return false;
    if (branchContext.sourceId === 'route') {
      if (category === 'conditions' && kind === 'route') return false;
      if (kind === 'skip' && draft.conditions?.find(item => item.id === branchContext.conditionId)?.type !== 'otherwise') return false;
    }
    return !newNodeTypeIssue(kind, branchContext.sourceId, branchContext.port);
  }
  function chooseToolboxNode(entry, category) {
    if (!branchContext) return insertNode(entry.kind);
    if (!branchAllows(category, entry.kind)) return;
    const context = branchContext;
    const branch = pickerOutcome(context.sourceId); if (branch === false) return;
    insertNode(entry.kind, context.sourceId, branch, context.port);
  }
  function renderBranchConnections() {
    branchPicker.replaceChildren(); branchPicker.hidden = !branchContext;
    if (!branchContext) return;
    const context = branchContext, sourceId = context.sourceId;
    const source = nodeDescription(sourceId);
    const edges = connectionsFor(draft);
    const targets = source?.data ? graphNodes.filter(node => node.active && node.rule?.action === 'rename' && node.localId === 'action:' + node.rule.id) : graphNodes.filter(node => node.active && !node.data && !wireIssue(source, node, inferredInput(sourceId, node.localId, context.port), context.conditionId, context.port) && !edges.some(edge => edge.to === node.localId && (edge.input || 'flow') === inferredInput(sourceId, node.localId, context.port)) && (sourceId !== 'route' || node.rule || node.logic || node.localId === 'skip' && draft.conditions?.find(item => item.id === context.conditionId)?.type === 'otherwise'));
    if (!targets.length) { branchPicker.hidden = true; return; }
    branchPicker.append(make('span', source?.data ? 'Or use an existing Rename:' : 'Or connect an unconnected node:', 'task-help'));
    for (const target of targets) {
      const item = button(target.title, () => {
        if (source?.data) { closeBranchPicker(false); return bindFilename(target.rule, source.data.id); }
        const branch = pickerOutcome(sourceId); if (branch === false) return;
        ensureExplicitNodes(); draft.edges ||= connectionsFor(draft);
        if (target.rule && branch) target.rule.extensions = branch.extensions;
        connectBranch(sourceId, target.localId, branch, context.port);
        closeBranchPicker(false); edited(); renderGraph(); renderInspector();
      }, 'task-toolbox-connect'); item.dataset.connectNode = target.localId; branchPicker.append(item);
    }
  }
  toolbox.addEventListener('keydown', event => {
    if (event.key === 'Escape' && branchContext) { event.preventDefault(); event.stopPropagation(); closeBranchPicker(); }
  });
  document.addEventListener('pointerdown', event => {
    if (nodeMenuContext && !nodeMenu.contains(event.target)) closeNodeMenu(false);
    if (branchContext && !toolbox.contains(event.target) && !event.target.closest('.task-node-add, .task-condition-row, .task-logic-output')) closeBranchPicker(false);
  });
  function ensureExplicitNodes() {
    if (!draft.nodes) draft.nodes = graphNodes.filter(node => node.active).map(node => node.localId);
  }
  function insertNode(kind, sourceId = null, branch = null, port = null) {
    if (busy) return;
    if (sourceId && (!sourceId.startsWith('data:') || folderVariable(sourceId))) { const issue = newNodeTypeIssue(kind, sourceId, port); if (issue) return status(issue, true); }
    if (kind === 'ai-response') return insertAIResponse();
    if (kind.startsWith('var-')) return insertVariable(kind.slice(4));
    if (['for-each-file', 'repeat'].includes(kind)) return insertLogic(kind, sourceId, branch, port);
    const dataSource = sourceId?.startsWith('data:') && !folderVariable(sourceId) ? sourceId.slice(5) : null;
    if (dataSource && kind !== 'rename') return status('Use this text output with a Rename filename input.', true);
    ensureExplicitNodes();
    if (sourceId && !draft.edges) draft.edges = connectionsFor(draft);
    if (Object.hasOwn(eventNames, kind)) {
      if (draft.nodes.includes('trigger')) return selectNode('trigger');
      draft.trigger = kind === 'daily' ? { type: kind, time: '12:00', timeZone: 'America/Chicago' }
        : kind === 'interval' ? { type: kind, minutes: 30 } : { type: kind };
      selectedNode = 'trigger';
    } else if (['copy', 'move', 'rename', 'unzip', 'delete', 'ai-action', 'ai-categorize'].includes(kind)) {
      if (draft.rules.length >= 20) return status('A task can contain at most 20 actions.', true);
      if (draft.nodes.includes('trigger') && !draft.nodes.includes('route') && !draft.edges) draft.edges = connectionsFor(draft);
      const rule = newRule(branch?.extensions || (draft.nodes.includes('route') ? (kind === 'unzip' ? ['zip'] : ['*']) : ['*'])); rule.action = kind;
      if (['ai-action', 'ai-categorize'].includes(kind)) { rule.prompt = ''; rule.permissions = { read: false, write: false }; }
      if (kind === 'ai-categorize') { rule.categories = []; rule.maxAttempts = window.sorloSettings.get().aiMaxAttempts; }
      if (dataSource) rule.filenameInput = filenameBinding(dataSource);
      const fallbackIndex = draft.rules.findIndex(item => isFallbackRule(item));
      if (branch?.type !== 'otherwise' && fallbackIndex >= 0) draft.rules.splice(fallbackIndex, 0, rule); else draft.rules.push(rule);
      selectedNode = 'action:' + rule.id;
    } else selectedNode = kind;
    if (!draft.nodes.includes(selectedNode)) draft.nodes.push(selectedNode);
    if (!sourceId && !dataSource && selectedNode.startsWith('action:') && draft.nodes.includes('trigger') && !draft.nodes.includes('route')) {
      draft.edges ||= connectionsFor(draft);
      const accepted = portTypes.inputTypes(draft, selectedNode);
      const output = portTypes.eventOutputs(draft.trigger).find(item => accepted.includes(item.type));
      if (output) connectBranch('trigger', selectedNode, null, output.port);
    }
    if (kind === 'route' && !draft.conditions) { draft.conditions = []; draft.edges ||= connectionsFor(draft); }
    if (sourceId && !dataSource && canConnect(sourceId, selectedNode, draft.edges)) connectBranch(sourceId, selectedNode, branch, port);
    closeBranchPicker(false);
    edited(); renderGraph(); renderInspector(); fit();
    if (sourceId) nodeLayer.querySelector('[data-node-id=\"' + selectedNode + '\"]')?.focus();
  }
  function selectToolboxCategory(id, focus = false) {
    activeToolboxCategory = id;
    if (toolboxSearch.value.trim()) toolboxCategoryBeforeSearch = id;
    renderToolbox();
    if (focus) toolboxTabControls.get(id)?.focus();
  }
  function initializeToolboxTabs() {
    if (toolboxTabControls.size) return;
    for (const category of toolboxCatalog) {
      const tab = button('', () => selectToolboxCategory(category.id), 'task-toolbox-tab');
      tab.id = 'task-toolbox-tab-' + category.id; tab.dataset.category = category.id;
      tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', 'task-toolbox-panel-' + category.id);
      const glyph = make('span', '', 'task-toolbox-tab-icon'); glyph.append(icon(category.icon));
      tab.append(glyph, make('span', category.label), make('span', '', 'task-toolbox-category-count'));
      tab.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        const index = toolboxCatalog.indexOf(category);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? toolboxCatalog.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + toolboxCatalog.length) % toolboxCatalog.length;
        selectToolboxCategory(toolboxCatalog[next].id, true);
      });
      toolboxTabs.append(tab); toolboxTabControls.set(category.id, tab);
      const panel = make('section', '', 'task-toolbox-category'); panel.id = 'task-toolbox-panel-' + category.id;
      panel.dataset.category = category.id; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id);
      toolboxList.append(panel); toolboxPanels.set(category.id, panel);
    }
  }
  const toolboxDragType = 'application/x-sorlo-task-node';
  const toolboxDropGhost = make('div', '', 'task-toolbox-drop-ghost'); toolboxDropGhost.hidden = true; world.append(toolboxDropGhost);
  function finishToolboxDrag() {
    toolboxDrag = null; toolboxDropGhost.hidden = true; viewport.classList.remove('task-toolbox-drop-active');
    toolbox.querySelectorAll('.task-toolbox-item-dragging').forEach(item => item.classList.remove('task-toolbox-item-dragging'));
  }
  function toolboxDropTarget(event) {
    if (!toolboxDrag || busy || view !== 'flow' || !dialog.open || toolboxDrag.generation !== generation) return null;
    const bounds = world.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / zoom, y = (event.clientY - bounds.top) / zoom;
    const lane = flowLanes.find(item => item.key === toolboxDrag.flowKey);
    if (!lane) return null;
    const { entry, category, branch } = toolboxDrag;
    if (branch && lane.key !== toolboxDrag.flowKey) return null;
    const nodeIds = lane.draft.nodes || flowNodes(lane.draft).nodes.map(node => node.id);
    if (Object.hasOwn(eventNames, entry.kind) ? nodeIds.includes('trigger') : nodeIds.includes(entry.kind)) return null;
    if (branch && !branchAllows(category, entry.kind)) return null;
    return { lane, x, y, bounds };
  }
  toolbox.addEventListener('dragstart', event => {
    const item = event.target.closest('.task-toolbox-item');
    if (!item || item.disabled || busy || view !== 'flow' || !event.dataTransfer) { event.preventDefault(); return; }
    const category = toolboxCatalog.find(group => group.id === item.dataset.toolboxCategory);
    const entry = category?.items.find(candidate => candidate.kind === item.dataset.toolboxNode);
    if (!entry) { event.preventDefault(); return; }
    finishPan(); cancelWireDrag(); closeNodeMenu(false);
    toolboxDrag = { entry, category: category.id, flowKey: activeFlowKey, generation, token: crypto.randomUUID(), branch: branchContext && { ...branchContext } };
    event.dataTransfer.effectAllowed = 'copy'; event.dataTransfer.setData(toolboxDragType, toolboxDrag.token);
    item.classList.add('task-toolbox-item-dragging'); event.stopPropagation();
  });
  viewport.addEventListener('dragover', event => {
    if (!toolboxDrag) return;
    event.preventDefault(); event.stopPropagation();
    const target = toolboxDropTarget(event);
    event.dataTransfer.dropEffect = target ? 'copy' : 'none';
    toolboxDropGhost.hidden = !target; viewport.classList.toggle('task-toolbox-drop-active', Boolean(target));
    if (target) {
      toolboxDropGhost.textContent = toolboxDrag.entry.label;
      toolboxDropGhost.style.left = (target.x - 110) + 'px'; toolboxDropGhost.style.top = (target.y - 55) + 'px';
    }
  });
  viewport.addEventListener('dragleave', event => {
    if (toolboxDrag && !viewport.contains(event.relatedTarget)) { toolboxDropGhost.hidden = true; viewport.classList.remove('task-toolbox-drop-active'); }
  });
  viewport.addEventListener('drop', event => {
    if (!toolboxDrag) return;
    event.preventDefault(); event.stopPropagation();
    const drag = toolboxDrag;
    const target = toolboxDropTarget(event);
    const trusted = event.dataTransfer?.getData(toolboxDragType) === drag.token;
    finishToolboxDrag(); suppressToolboxClick = true; setTimeout(() => { suppressToolboxClick = false; }, 0);
    if (!target || !trusted) return;
    // Pin existing arrangements and the camera before adding a node. A drop
    // must not trigger automatic fitting or rearrange the user's other nodes.
    cameraAdjusted = true;
    if (target.lane.key !== activeFlowKey) activateFlow(target.lane.key);
    for (const node of graphNodes.filter(node => node.active)) positions.set(node.localId, { x: node.x, y: node.y - node.offsetY });
    const before = new Set(draft.nodes || graphNodes.filter(node => node.active).map(node => node.localId));
    if (drag.branch) {
      const branch = pickerOutcome(drag.branch.sourceId); if (branch === false) return;
      insertNode(drag.entry.kind, drag.branch.sourceId, branch, drag.branch.port);
    } else insertNode(drag.entry.kind);
    const added = nodeDescription(selectedNode);
    if (!added || before.has(added.localId)) return;
    const lane = flowLanes.find(item => item.key === activeFlowKey);
    positions.set(added.localId, { x: target.x - added.width / 2, y: target.y - lane.offsetY - added.height / 2 });
    renderGraph(); renderInspector();
    // Opening settings can resize the viewport; preserve the drop position.
    const after = world.getBoundingClientRect(); camera.x += target.bounds.left - after.left; camera.y += target.bounds.top - after.top; applyCamera();
    const card = nodeLayer.querySelector('[data-node-id="' + added.localId + '"]'); (card?.querySelector('.task-condition-header') || card)?.focus({ preventScroll: true });
  });
  document.addEventListener('dragend', () => {
    if (!toolboxDrag) return;
    finishToolboxDrag(); suppressToolboxClick = true; setTimeout(() => { suppressToolboxClick = false; }, 0);
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && toolboxDrag) { event.preventDefault(); event.stopPropagation(); finishToolboxDrag(); } }, { capture: true });
  window.addEventListener('blur', () => finishToolboxDrag());
  function setToolboxSearchOpen(open, restoreFocus = false) {
    toolbox.classList.toggle('task-toolbox-search-open', open);
    toolboxSearchLabel.hidden = !open; toolboxTabs.hidden = open; toolboxSearchToggle.hidden = open;
    toolboxSearchToggle.setAttribute('aria-expanded', String(open));
    renderToolbox();
    if (open) toolboxSearch.focus(); else if (restoreFocus) toolboxSearchToggle.focus();
  }
  function renderToolbox() {
    if (toolboxDrag) finishToolboxDrag();
    initializeToolboxTabs();
    const query = toolboxSearch.value.trim().toLowerCase();
    const searchOpen = toolbox.classList.contains('task-toolbox-search-open');
    toolboxSearchToggle.title = query ? 'Search nodes · ' + toolboxSearch.value : 'Search nodes'; toolboxSearchToggle.dataset.filtered = String(Boolean(query));
    const queryChanged = query !== lastToolboxQuery;
    if (query && !lastToolboxQuery) toolboxCategoryBeforeSearch = activeToolboxCategory;
    if (!query && lastToolboxQuery) activeToolboxCategory = toolboxCategoryBeforeSearch;
    const matchesByCategory = toolboxCatalog.map(category => ({ category, matches: category.items.filter(item => !query || [item.label, item.description, category.label, ...(item.keywords || [])].join(' ').toLowerCase().includes(query)) }));
    if (queryChanged && query && !matchesByCategory.find(item => item.category.id === activeToolboxCategory).matches.length) {
      const firstMatch = matchesByCategory.find(item => item.matches.length); if (firstMatch) activeToolboxCategory = firstMatch.category.id;
    }
    lastToolboxQuery = query;
    toolboxSearch.disabled = busy;
    const source = branchContext && nodeDescription(branchContext.sourceId);
    const condition = branchContext && draft.conditions?.find(item => item.id === branchContext.conditionId);
    const branchLabelText = condition ? conditionLabel(condition) : branchContext?.port ? (portLabel(branchContext.port, branchContext.sourceId)) : '';
    const targetText = branchContext ? 'Choose action for: ' + (source?.title || 'node') + (branchLabelText ? ' · ' + branchLabelText : '') : 'Adding to: ' + draft.name;
    toolboxTarget.textContent = targetText; toolboxTarget.title = targetText;
    toolbox.classList.toggle('task-toolbox-branching', Boolean(branchContext)); cancelBranch.hidden = !branchContext; toolboxHead.hidden = !branchContext;
    for (const add of nodeLayer.querySelectorAll('.task-node-add')) {
      const active = Boolean(branchContext && add.dataset.flowKey === branchContext.flowKey && add.dataset.sourceId === branchContext.sourceId && add.dataset.conditionId === branchContext.conditionId && add.dataset.logicPort === branchContext.port);
      add.setAttribute('aria-pressed', String(active));
    }
    const totalMatches = matchesByCategory.reduce((total, group) => total + group.matches.length, 0);
    let matchCount = 0;
    for (const { category, matches } of matchesByCategory) {
      matchCount += matches.length;
      const tab = toolboxTabControls.get(category.id);
      const active = category.id === activeToolboxCategory;
      tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1; tab.disabled = busy;
      tab.querySelector('.task-toolbox-category-count').textContent = String(matches.length);
      const panel = toolboxPanels.get(category.id);
      const scrollTop = queryChanged ? 0 : panel.scrollTop;
      panel.hidden = searchOpen && query && totalMatches ? !matches.length : !active; panel.replaceChildren();
      if (searchOpen && query && matches.length) panel.append(make('h4', category.label, 'task-toolbox-result-type'));
      for (const entry of matches) {
        const exists = Object.hasOwn(eventNames, entry.kind) ? Boolean(nodeDescription('trigger')) : Boolean(nodeDescription(entry.kind));
        const allowed = branchAllows(category.id, entry.kind);
        const item = button('', () => { if (!suppressToolboxClick) chooseToolboxNode(entry, category.id); }, 'task-toolbox-item'); item.dataset.toolboxNode = entry.kind;
        const glyph = make('span', '', 'task-toolbox-item-icon'); glyph.append(icon(entry.icon || category.icon));
        const label = make('span', '', 'task-toolbox-item-label'); label.append(make('strong', entry.label), make('small', entry.description));
        if (['actions', 'conditions', 'logic'].includes(category.id)) { const types = entry.kind === 'for-each-file' ? 'Folder' : entry.kind === 'move' ? 'File + destination Folder' : ['repeat', 'ai-action', 'skip', 'delete'].includes(entry.kind) ? 'File / Folder' : 'File'; label.append(make('span', types + ' input', 'task-toolbox-input-type')); }
        const selected = category.id === 'events' ? draft.trigger?.type === entry.kind : exists;
        const add = make('span', selected ? '✓' : exists ? '–' : '+', 'task-toolbox-item-add'); add.setAttribute('aria-hidden', 'true');
        item.append(glyph, label, add);
        item.title = entry.description + (exists ? (category.id === 'events' ? ' This flow already has a starting event; select it to change its event.' : ' This node is already in the selected flow.') : ' Click to add to ' + draft.name + '.');
        item.setAttribute('aria-label', entry.label + (selected ? ' · Already added' : exists ? ' · Starting event already set' : ' · Add node'));
        if (!allowed) { item.title = newNodeTypeIssue(entry.kind, branchContext.sourceId, branchContext.port) || 'This node type cannot connect to the selected output. Cancel branch to add it independently.'; item.setAttribute('aria-label', entry.label + ' · Unavailable for this output'); }
        item.disabled = busy || exists || !allowed; item.draggable = !item.disabled; item.dataset.toolboxCategory = category.id;
        if (!item.disabled) item.title += ' Drag onto the grid to place it.'; panel.append(item);
      }
      if (!matches.length) panel.append(make('p', 'No matching ' + category.label.toLowerCase() + '. Try “time”, “file”, or “copy”.', 'task-toolbox-empty'));
      panel.scrollTop = scrollTop;
    }
    renderBranchConnections();
    const feedback = branchContext ? targetText + '. Choose a toolbox node or cancel branch.' : query ? matchCount + ' matching toolbox nodes across node types' : '';
    if (toolboxFeedback.textContent !== feedback) toolboxFeedback.textContent = feedback;
  }
  function sameFolder(a, b) {
    const normalize = value => value.replace(/[\\/]+$/, '').replace(/\\/g, '/');
    return normalize(a) === normalize(b);
  }
  const eventNames = {
    'folder-added': 'Folder added', 'file-added': 'File added', 'file-changed': 'File changed',
    'computer-startup': 'Computer starts up', daily: 'At a scheduled time', interval: 'Repeating interval', manual: 'Manual run'
  };
  const variableCatalog = [
    { key: 'file-count', label: 'File count', icon: 'count', short: 'Files in this folder', description: 'The number of direct regular files in the task folder. Subfolders and linked files are excluded.' },
    { key: 'folder-name', label: 'Folder name', icon: 'destination', short: 'Task folder name', description: 'The task folder’s name, without its parent path.' },
    { key: 'file-name', label: 'File name', icon: 'trigger', short: 'Current filename', description: 'The current file’s name including its extension. Use File stem for a name without its extension.' },
    { key: 'file-stem', label: 'File stem', icon: 'rename', short: 'Name without extension', description: 'The current file’s name without its final extension.' },
    { key: 'file-extension', label: 'File extension', icon: 'trigger', short: 'Current extension', description: 'The current file’s final extension without the dot.' },
    { key: 'folder-path', label: 'Folder path', icon: 'destination', short: 'Task folder · Folder output', description: 'The task folder as a folder output. Connect it to a folder input; filename inputs use its path as text.' },
    { key: 'file-path', label: 'File path', icon: 'trigger', short: 'Full current file path', description: 'The current file’s complete path.' }
  ];
  const toolboxCatalog = [
    { id: 'events', label: 'Starting events', icon: 'event', items: [
      { kind: 'folder-added', icon: 'folderAdd', label: 'Folder added', description: 'When a folder appears inside this folder.', keywords: ['new directory', 'arrival'] },
      { kind: 'file-added', icon: 'fileAdd', label: 'File added', description: 'When a new file arrives in this folder.', keywords: ['download', 'arrival'] },
      { kind: 'file-changed', icon: 'rename', label: 'File changed', description: 'When a file in this folder changes.', keywords: ['modified', 'updated'] },
      { kind: 'computer-startup', icon: 'power', label: 'Computer starts up', description: 'When this computer boots.', keywords: ['pc', 'boot', 'login'] },
      { kind: 'daily', icon: 'clock', label: 'Scheduled time', description: 'At a daily time in your chosen time zone.', keywords: ['schedule', 'clock', 'noon', '12pm'] },
      { kind: 'interval', icon: 'interval', label: 'Repeating interval', description: 'Repeat every number of minutes.', keywords: ['schedule', 'time', '30 mins', 'timer'] },
      { kind: 'manual', icon: 'play', label: 'Manual run', description: 'When you choose to run the flow.', keywords: ['start', 'click'] }
    ] },
    { id: 'conditions', label: 'Conditions', icon: 'condition', items: [
      { kind: 'route', label: 'Match file type', description: 'Route files through the first matching extension rule.', keywords: ['filter', 'extension', 'branch', 'pdf'] },
      { kind: 'ai-categorize', label: 'AI Conditions', description: 'Classify a file into your prompt’s configured categories.', icon: 'aiResponse', keywords: ['classify', 'receipt', 'company', 'condition', 'AI'] }
    ] },
    { id: 'actions', label: 'Actions', icon: 'actionType', items: [
      { kind: 'copy', icon: 'action', label: 'Copy file', description: 'Propose a copy to a destination folder.' },
      { kind: 'delete', icon: 'trash', label: 'Delete', description: 'Move a file or folder to Trash / Recycle Bin. Draft only.', keywords: ['remove', 'trash', 'recycle', 'directory'] },
      { kind: 'unzip', icon: 'destination', label: 'Unzip', description: 'ZIP archive in, extracted folder out. Draft only.', keywords: ['extract', 'archive', 'zip', 'folder'] },
      { kind: 'move', label: 'Move file', description: 'Propose moving a file to a destination folder.', icon: 'destination' },
      { kind: 'ai-action', label: 'AI Action', description: 'Custom AI instructions with Read and Write permissions.', icon: 'aiResponse', keywords: ['ask sorlo', 'prompt', 'ai'] },
      { kind: 'rename', label: 'Rename file', description: 'Set a filename prefix or use a data input.', icon: 'rename' },
      { kind: 'skip', label: 'Keep in place', description: 'Keep unmatched files in their current location.', icon: 'skip', keywords: ['otherwise', 'fallback', 'skip'] }
    ] },
    { id: 'logic', label: 'Logic', icon: 'logic', items: [
      { kind: 'for-each-file', label: 'For each file', icon: 'logic', description: 'Loop over files in this folder.', keywords: ['loop', 'iterate', 'foreach'] },
      { kind: 'repeat', label: 'Repeat', icon: 'interval', description: 'Repeat a body a set number of times.', keywords: ['loop', 'count', 'iteration'] }
    ] },
    { id: 'variables', label: 'Variables', icon: 'variable', items: variableCatalog.map(item => ({ kind: 'var-' + item.key, label: item.label, icon: item.icon, description: item.short, keywords: ['variable', 'input', item.key] })) },
    { id: 'data', label: 'Data', icon: 'data', items: [
      { kind: 'ai-response', label: 'AI Response', icon: 'aiResponse', description: 'Custom prompt with a text output.', keywords: ['variable', 'input', 'filename', 'Ask Sorlo', 'AI prompt'] }
    ] }
  ];
  function triggerTitle(trigger = draft.trigger) { return eventNames[trigger.type] || 'Starting event'; }
  function triggerDetail(trigger = draft.trigger, folder = draft.scope) {
    if (trigger.type === 'daily') return trigger.time + ' · ' + trigger.timeZone;
    if (trigger.type === 'interval') return 'Every ' + trigger.minutes + ' minutes';
    if (trigger.type === 'computer-startup') return 'When this computer boots';
    if (trigger.type === 'manual') return 'When you run this flow';
    return 'Inside ' + basename(folder);
  }
  function renderTriggerSettings() {
    const label = make('label', '', 'task-field');
    const select = make('select'); select.id = 'task-trigger';
    for (const [value, text] of Object.entries(eventNames)) { const option = make('option', text); option.value = value; select.append(option); }
    select.value = draft.trigger.type;
    select.addEventListener('change', () => {
      const nextTrigger = select.value === 'daily' ? { type: 'daily', time: '12:00', timeZone: 'America/Chicago' }
        : select.value === 'interval' ? { type: 'interval', minutes: 30 } : { type: select.value };
      const available = portTypes.eventOutputs(nextTrigger).map(output => output.port);
      const issue = (draft.edges || []).some(edge => edge.from === 'trigger' && edge.port && !available.includes(edge.port)) || portTypes.graphIssue({ ...draft, trigger: nextTrigger });
      if (issue) { select.value = draft.trigger.type; return status(typeof issue === 'string' ? issue : 'Existing branches use an output unavailable on this event. Remove those branches before changing the event.', true); }
      draft.trigger = nextTrigger; closeBranchPicker(false);
      edited(); renderGraph(); renderInspector(); document.getElementById('task-trigger').focus();
    });
    label.append(make('span', 'Start this flow when'), select); inspectorContent.append(label);
    const trigger = draft.trigger;
    if (trigger.type === 'daily') {
      const time = field('Time of day', trigger.time, 'task-trigger-time', value => { trigger.time = value; });
      time.input.type = 'time';
      const zone = field('Time zone (IANA)', trigger.timeZone, 'task-trigger-zone', value => { trigger.timeZone = value; });
      zone.input.placeholder = 'America/Chicago';
      inspectorContent.append(time.wrapper, zone.wrapper, make('p', 'America/Chicago follows Central Time, including daylight saving changes.', 'task-help'));
    } else if (trigger.type === 'interval') {
      const interval = field('Repeat every (minutes)', trigger.minutes, 'task-trigger-minutes', value => { trigger.minutes = Number(value); });
      interval.input.type = 'number'; interval.input.min = '1'; interval.input.max = '525600'; interval.input.step = '1';
      inspectorContent.append(interval.wrapper);
    } else if (trigger.type === 'folder-added') {
      inspectorContent.append(make('p', 'A new direct child folder appears inside the task folder. Folder-event execution and folder actions are not available yet; sample previews evaluate files only.', 'task-help'));
    } else if (trigger.type === 'computer-startup') {
      inspectorContent.append(make('p', 'Boot detection will require platform integration. Saving this event does not register Sorlo to launch at login.', 'task-help'));
    }
    inspectorContent.append(make('p', 'Paused draft · Test the downstream file rules with Run preview. This does not fire or simulate the starting event.', 'task-help'));
  }
  // Keep Explorer shortcuts isolated while allowing the sidebar and assistant to remain usable.
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); requestClose(); }
  });
  window.sorloTasks = {
    closeForNavigation(action) {
      if (!dialog.open) return false;
      discardThen(() => { dialog.close(); action(); });
      return true;
    },
    async open({ scope: folder = '', samples: selected = [] } = {}) {
      const openFolder = async () => {
        previousFocus = document.activeElement;
        resetCamera(); flowSessions.clear(); activeFlowKey = crypto.randomUUID(); loadDraft(fresh(folder));
        if (!dialog.open) dialog.show();
        coverExplorer();
        requestAnimationFrame(() => fit());
        await perform('Loading this folder’s saved flows…', async valid => {
          const stored = await api.list(); if (!valid()) return;
          savedDrafts = stored;
          const existing = savedDrafts.filter(item => sameFolder(item.scope, folder))
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          // Loading a saved flow changes the request generation; no async work follows it.
          if (existing.length) {
            for (const item of savedDrafts.filter(item => sameFolder(item.scope, folder))) flowSessions.set(item.id, { draft: upgradeConditions(clone(item)), baseline: JSON.stringify(item), dirty: false, positions: new Map(), samples: [], selectedNode: null });
            activeFlowKey = existing[0].id; loadDraft(existing[0]); rememberFlow();
          } else rememberFlow();
          library.hidden = existing.length === 0; libraryToggle.setAttribute('aria-expanded', String(!library.hidden));
          samples = selected.slice(0, 100); renderSamples(); renderLibrary(); renderGraph();
          status(existing.length ? 'Saved folder flow · paused' : 'New folder flow · choose a starting event');
          pageTitle.focus();
        });
      };
      if (dialog.open) return discardThen(openFolder);
      return openFolder();
    }
  };
})();
