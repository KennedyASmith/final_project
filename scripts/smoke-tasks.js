'use strict';

const assert = require('node:assert/strict');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

async function waitFor(check, message) {
  for (let attempt = 0; attempt < 150; attempt++) {
    const result = await check();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(message);
}

async function smoke() {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sorlo-tasks-smoke-'));
  const profile = path.join(root, 'profile');
  const scope = path.join(root, 'Incoming');
  const destination = path.join(root, 'Documents');
  await Promise.all([profile, scope, destination].map(folder => fs.mkdir(folder)));
  app.setPath('userData', profile);
  const originals = { 'report.pdf': 'metadata only: not a real PDF', 'Résumé.pdf': 'Unicode sample', 'notes.txt': 'Unmatched file' };
  for (const [name, text] of Object.entries(originals)) await fs.writeFile(path.join(scope, name), text);
  await fs.writeFile(path.join(destination, 'report.pdf'), 'Existing destination stays intact');
  const errors = [];
  try {
    require('../app/main');
    await app.whenReady();
    const win = await waitFor(() => BrowserWindow.getAllWindows()[0], 'Sorlo did not start.');
    win.webContents.setBackgroundThrottling(false);
    win.webContents.on('console-message', details => { if (details.level === 'error') errors.push(details.message); });
    await win.loadFile(path.resolve(__dirname, '../app/index.html'), { query: { path: scope } });
    const run = code => win.webContents.executeJavaScript(code);
    const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const addNode = async kind => {
      await run(`(() => { const row = document.querySelector('[data-toolbox-node="' + ${JSON.stringify(kind)} + '"]'); const panel = row.closest('[role=tabpanel]'); const tab = document.querySelector('[role=tab][aria-controls=\"' + panel.id + '\"]'); if (tab.getAttribute('aria-selected') !== 'true') tab.click(); })()`);
      await click('[data-toolbox-node="' + kind + '"]');
    };
    const fill = (selector, value) => run(`(() => { const field = document.querySelector(${JSON.stringify(selector)}); field.value = ${JSON.stringify(value)}; field.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const createCondition = async (extensions = 'pdf', otherwise = false) => {
      await click('.task-add-condition[data-active-flow="true"]');
      if (otherwise) await run("(() => { const field = document.querySelector('#task-condition-type'); field.value = 'otherwise'; field.dispatchEvent(new Event('change', { bubbles: true })); })()");
      else await fill('#task-condition-extensions', extensions);
      return run("document.querySelector('.task-condition-row[aria-current=true]').dataset.conditionId");
    };
    const branchCondition = id => click('.task-node[data-active-flow="true"] .task-condition-row[data-condition-id="' + id + '"]');
    const connectCondition = async (extensions, targetId, otherwise = false) => {
      const id = await createCondition(extensions, otherwise); await branchCondition(id); await click('[data-connect-node="' + targetId + '"]'); return id;
    };
    const idle = () => waitFor(() => run("document.querySelector('#folder-tasks-dialog')?.getAttribute('aria-busy') === 'false'"), 'Task editor remained busy.');
    await waitFor(() => run("Boolean(window.sorloTasks && window.folderTasks) && document.querySelector('#folder-title')?.textContent === 'Incoming'"), 'Task integration did not load.');
    await click('#folder-tasks');
    await idle();
    assert.equal(await run("document.querySelector('#folder-tasks-dialog').open"), true);
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 0);
    assert.equal(await run("document.querySelectorAll('.task-edge[data-active-flow=true]').length"), 0);
    assert.equal(await run("document.querySelector('.task-toolbox').parentElement.className"), 'task-shell');
    assert.equal(await run("document.querySelector('.task-inspector .task-toolbox') === null"), true);
    assert.equal(await run("document.querySelectorAll('.task-toolbox-tabs [role=tab]').length"), 6);
    assert.equal(await run("[...document.querySelectorAll('.task-toolbox-tabs [role=tab]')].every(tab => tab.querySelector('svg') && tab.textContent.trim())"), true);
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    assert.equal(await run("document.querySelector('.task-toolbox').getBoundingClientRect().top >= document.querySelector('.task-body').getBoundingClientRect().bottom"), true);
    await fs.writeFile(path.join(os.tmpdir(), 'sorlo-empty-task-canvas.png'), (await win.webContents.capturePage()).toPNG());
    // The categorized toolbox filters across groups without stealing search focus.
    assert.equal(await run("document.querySelectorAll('.task-toolbox-category').length"), 6);
    await click('#task-toolbox-search-toggle');
    await fill('#task-toolbox-search', 'clock');
    assert.equal(await run("document.activeElement.id"), 'task-toolbox-search');
    assert.equal(await run("document.querySelectorAll('[data-toolbox-node]').length"), 1);
    assert.equal(await run("document.querySelector('[data-toolbox-node]').dataset.toolboxNode"), 'daily');
    await fill('#task-toolbox-search', 'nothing-matches-xyz');
    assert.equal(await run("document.querySelectorAll('[data-toolbox-node]').length"), 0);
    assert.ok(await run("Boolean(document.querySelector('.task-toolbox-empty'))"));
    await fill('#task-toolbox-search', '');
    await click('.task-toolbox-search-back');
    await click('#task-toolbox-tab-actions');
    assert.equal(await run("document.querySelector('#task-toolbox-tab-actions').getAttribute('aria-selected') === 'true'"), true);
    await click('#task-toolbox-search-toggle');
    await fill('#task-toolbox-search', 'copy');
    assert.equal(await run("document.querySelectorAll('[data-toolbox-node]').length"), 1);
    await fill('#task-toolbox-search', '');
    assert.equal(await run("document.querySelector('#task-toolbox-tab-actions').getAttribute('aria-selected') === 'true'"), true);
    await click('.task-toolbox-search-back');
    await run("document.querySelector('#task-toolbox-tab-actions').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }))");
    assert.equal(await run("document.activeElement.id"), 'task-toolbox-tab-events');
    assert.equal(await run("document.querySelector('#task-toolbox-panel-events').hidden"), false);
    await run("document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))");
    assert.equal(await run("document.activeElement.id"), 'task-toolbox-tab-conditions');
    assert.equal(await run("document.querySelector('#task-toolbox-panel-events').hidden"), true);
    await click('#task-toolbox-tab-events');
    assert.equal(await run("document.querySelectorAll('.task-node').length"), 0);
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await fs.writeFile(path.join(os.tmpdir(), 'sorlo-toolbox.png'), (await win.webContents.capturePage()).toPNG());
    // The dock stays beneath the pane and inside the task frame in a narrower window.
    const originalBounds = win.getBounds();
    win.setSize(1100, 760);
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    assert.equal(await run("(() => { const frame = document.querySelector('.task-editor').getBoundingClientRect(); const dock = document.querySelector('.task-toolbox').getBoundingClientRect(); return dock.left >= frame.left && dock.right <= frame.right + 1 && dock.bottom <= frame.bottom && dock.top >= document.querySelector('.task-body').getBoundingClientRect().bottom; })()"), true);
    await fs.writeFile(path.join(os.tmpdir(), 'sorlo-toolbox-narrow.png'), (await win.webContents.capturePage()).toPNG());
    win.setSize(originalBounds.width, originalBounds.height);
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const dockedCanvasHeight = await run("document.querySelector('.task-canvas-viewport').clientHeight");
    await click('#task-toolbox-toggle');
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    assert.equal(await run("document.querySelector('.task-toolbox').hidden"), true);
    assert.ok(await run("document.querySelector('.task-canvas-viewport').clientHeight") > dockedCanvasHeight);
    await click('#task-toolbox-toggle');


    await run("document.querySelector('#folder-tasks-dialog').dispatchEvent(new Event('cancel', { cancelable: true }))");
    await waitFor(() => run("!document.querySelector('#folder-tasks-dialog').open"), 'Escape did not close a clean draft.');

    // The item entry point supplies its containing folder and the file as a sample.
    await waitFor(() => run("document.querySelectorAll('.file-row').length === 3"), 'Fixture rows did not load.');
    await run(`(() => { const row = [...document.querySelectorAll('.file-row')].find(item => item.dataset.path === ${JSON.stringify(path.join(scope, 'notes.txt'))}); row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 400, clientY: 350 })); })()`);
    await click('[data-menu-action="add-task"]');
    await idle();
    assert.equal(await run("document.querySelector('#task-scope').value"), scope);
    assert.equal(await run("document.querySelectorAll('.task-sample').length"), 1);
    await run("document.querySelector('#folder-tasks-dialog').dispatchEvent(new Event('cancel', { cancelable: true }))");

    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(scope)}, samples: ${JSON.stringify(Object.keys(originals).map(name => path.join(scope, name)))} })`);
    await idle();
    await fill('#task-name', 'Route PDFs');
    await addNode('folder-added');
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 1);
    await addNode('route');
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 2);
    await addNode('copy');
    await addNode('skip');
    const initialActionId = await run("document.querySelector('.task-node[data-active-flow=true][data-node-id^=\"action:\"]').dataset.nodeId");
    await connectCondition('pdf', initialActionId);
    await connectCondition('', 'skip', true);
    await click('[data-node-id^="action:"]');
    await fill('#task-destination', destination);
    await click('#task-run-preview');
    await idle();
    assert.equal(await run("document.querySelectorAll('.task-result-proposed').length"), 1);
    assert.equal(await run("document.querySelectorAll('.task-result-conflict').length"), 1);
    assert.equal(await run("document.querySelectorAll('.task-result-skipped').length"), 1);
    assert.match(await run("document.querySelector('.task-preview-results').innerText"), /Résumé\.pdf/);
    await click('#task-save');
    await idle();
    assert.equal((await run('window.folderTasks.list()')).length, 1);
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await fs.writeFile(path.join(root, 'editor.png'), (await win.webContents.capturePage()).toPNG());
    await fs.copyFile(path.join(root, 'editor.png'), path.join(os.tmpdir(), 'sorlo-task-editor.png'));

    // Editing invalidates old results; draft revisions persist and reopening uses the saved rules.
    await run("(() => { const field = document.querySelector('.task-rule select'); field.value = 'rename'; field.dispatchEvent(new Event('change')); })()");
    await fill('#task-prefix', 'Reviewed-');
    assert.equal(await run("document.querySelector('.task-preview-results').hidden"), true);
    await click('#task-run-preview');
    await idle();
    assert.equal(await run("document.querySelectorAll('.task-result-proposed').length"), 2);
    await click('#task-save');
    await idle();
    const saved = await run('window.folderTasks.list()');
    assert.equal(saved[0].revision, 2);
    assert.equal(saved[0].mode, 'shadow');
    assert.equal(saved[0].state, 'paused');
    await run("document.querySelector('#folder-tasks-dialog').dispatchEvent(new Event('cancel', { cancelable: true }))");
    await click('#folder-tasks');
    await idle();
    await click('.task-library-entry');
    await click('[data-node-id^="action:"]');
    assert.equal(await run("document.querySelector('#task-name').value"), 'Route PDFs');
    assert.equal(await run("document.querySelector('.task-rule select').value"), 'rename');

    // The canvas and its accessible step view describe the same stored routing rules.
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 4);
    const nodeX = await run("parseFloat(document.querySelector('[data-node-id=\"route\"]').style.left)");
    await run("document.querySelector('[data-node-id=\"route\"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true }))");
    assert.equal(await run("parseFloat(document.querySelector('[data-node-id=\"route\"]').style.left)"), nodeX + 16);
    const pointer = await run("(() => { const bounds = document.querySelector('[data-node-id=\"route\"] .task-condition-header').getBoundingClientRect(); return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) }; })()");
    win.webContents.sendInputEvent({ type: 'mouseDown', ...pointer, button: 'left', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseMove', x: pointer.x + 25, y: pointer.y + 15, movementX: 25, movementY: 15 });
    win.webContents.sendInputEvent({ type: 'mouseUp', x: pointer.x + 25, y: pointer.y + 15, button: 'left', clickCount: 1 });
    await waitFor(() => run("parseFloat(document.querySelector('[data-node-id=\"route\"]').style.left) > " + (nodeX + 16)), 'Pointer dragging did not move the flow node.');
    await run('new Promise(resolve => setTimeout(resolve, 30))');
    await click('[data-node-id="route"]');
    assert.match(await run("document.querySelector('.task-inspector').innerText"), /Deterministic routing/);
    await run("[...document.querySelectorAll('.task-view-toggle button')].find(button => button.textContent === 'Steps').click()");
    assert.equal(await run("document.querySelector('.task-steps').hidden"), false);
    assert.equal(await run("document.querySelectorAll('.task-steps li[data-active-flow=true]').length"), 4);
    await run("[...document.querySelectorAll('.task-view-toggle button')].find(button => button.textContent === 'Flow').click()");

    // Dialog keys must not reach Explorer's global close-tab shortcut.
    const tabs = await run("document.querySelectorAll('#tabs .tab').length");
    await run("document.querySelector('#task-name').dispatchEvent(new KeyboardEvent('keydown', { key: 'w', metaKey: true, ctrlKey: true, bubbles: true, cancelable: true }))");
    assert.equal(await run("document.querySelectorAll('#tabs .tab').length"), tabs);
    await fill('#task-name', 'Unsaved change');
    await run("document.querySelector('#folder-tasks-dialog').dispatchEvent(new Event('cancel', { cancelable: true }))");
    assert.equal(await run("document.querySelector('.task-discard').hidden"), false);
    assert.equal(await run("document.querySelector('#folder-tasks-dialog').open"), true);

    // Capture a representative two-route canvas, not just the results drawer.
    await run("document.querySelector('.task-discard button:last-child').click()");
    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(scope)} })`);
    await idle();
    await run("[...document.querySelectorAll('.task-header button')].find(button => button.textContent === '+ New Flow').click()");
    assert.equal(await run("document.querySelectorAll('.task-flow-label').length"), 2);
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=false]').length"), 4);
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 0);
    await addNode('folder-added');
    await addNode('route');
    await addNode('copy');
    await addNode('skip');
    const secondInitialActionId = await run("document.querySelector('.task-node[data-active-flow=true][data-node-id^=\"action:\"]').dataset.nodeId");
    await connectCondition('pdf', secondInitialActionId);
    await connectCondition('', 'skip', true);
    await click('[data-node-id^="action:"]');
    await fill('#task-destination', destination);
    await addNode('copy');
    const imageActionId = await run("document.querySelector('.task-node[data-selected=true]').dataset.nodeId");
    await connectCondition('jpg, png', imageActionId);
    await click('[data-node-id="' + imageActionId + '"]');
    await fill('#task-destination', destination);
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 5);
    assert.equal(await run("document.querySelectorAll('.task-edge[data-active-flow=true]').length"), 4);
    assert.equal(await run("document.querySelectorAll('.task-node').length"), 9);
    assert.equal(await run("document.querySelectorAll('.task-flow-label').length"), 2);
    await fill('#task-name', 'Images and documents');
    const secondFlowKey = await run("document.querySelector('.task-flow-label[aria-pressed=true]').dataset.flowKey");
    // Switching by an inactive canvas node preserves the unfinished second flow without a discard prompt.
    await click('.task-node[data-active-flow=false]');
    assert.equal(await run("document.querySelector('#task-name').value"), 'Route PDFs');
    assert.equal(await run("document.querySelector('.task-discard').hidden"), true);
    assert.equal(await run("document.querySelector('#task-trigger').value"), 'folder-added');
    await click('[data-node-id^="action:"]');
    assert.equal(await run("document.querySelector('#task-filename-input') !== null"), true);
    await click('.task-flow-label[data-flow-key="' + secondFlowKey + '"]');
    assert.equal(await run("document.querySelector('#task-name').value"), 'Images and documents');
    assert.equal(await run("document.querySelector('#task-extensions').value"), 'jpg, png');
    assert.equal(await run("document.querySelector('#task-destination').value"), destination);
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 5);
    const flowKeys = await run("[...document.querySelectorAll('.task-flow-label')].map(item => item.dataset.flowKey)");
    for (const key of flowKeys) {
      assert.ok(await run(`document.querySelectorAll('.task-edge[data-flow-key="${key}"]').length > 0`));
    }
    await click('#task-fit');
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await fs.writeFile(path.join(os.tmpdir(), 'sorlo-task-graph.png'), (await win.webContents.capturePage()).toPNG());

    // Starting events persist, scoped folders reopen their own flows, and the editor is in-frame.
    await click('[data-node-id="trigger"]');
    const change = (selector, value) => run(`(() => { const field = document.querySelector(${JSON.stringify(selector)}); field.value = ${JSON.stringify(value)}; field.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await change('#task-trigger', 'daily');
    assert.equal(await run("document.querySelector('#task-trigger-time').value"), '12:00');
    assert.equal(await run("document.querySelector('#task-trigger-zone').value"), 'America/Chicago');
    await click('#task-save'); await idle();
    await run("document.querySelector('#folder-tasks-dialog').dispatchEvent(new Event('cancel', { cancelable: true }))");
    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(scope)} })`); await idle();
    assert.equal(await run("document.querySelector('#task-trigger').value"), 'daily');
    assert.equal(await run("document.querySelectorAll('.task-node').length"), 9);
    assert.equal(await run("document.querySelectorAll('.task-flow-label').length"), 2);
    assert.equal((await run('window.folderTasks.list()')).find(item => item.name === 'Route PDFs').rules[0].action, 'rename');
    assert.equal(await run("document.querySelector('#folder-tasks-dialog').matches(':modal')"), false);
    assert.equal(await run("document.querySelector('#folder-tasks-dialog').parentElement.classList.contains('main')"), true);
    await change('#task-trigger', 'interval');
    await fill('#task-trigger-minutes', '45');
    await click('#task-save'); await idle();
    assert.deepEqual((await run('window.folderTasks.list()')).find(item => item.trigger.type === 'interval').trigger, { type: 'interval', minutes: 45 });
    // An unsaved inactive flow is protected even after saving the active one.
    const intervalFlowKey = await run("document.querySelector('.task-flow-label[aria-pressed=true]').dataset.flowKey");
    await click('.task-node[data-active-flow=false]');
    await fill('#task-name', 'Unsaved other flow');
    await click('.task-flow-label[data-flow-key="' + intervalFlowKey + '"]');
    await click('#task-save'); await idle();
    assert.equal((await run('window.folderTasks.list()')).some(item => item.name === 'Unsaved other flow'), false);
    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(destination)} })`);
    assert.equal(await run("document.querySelector('.task-discard').hidden"), false);
    assert.equal(await run("document.querySelector('#task-scope').value"), scope);
    await click('.task-discard button:first-of-type');
    assert.equal(await run("document.querySelectorAll('.task-flow-label').length"), 2);
    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(destination)} })`);
    await click('.task-discard button:last-child'); await idle();
    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(destination)} })`); await idle();
    assert.equal(await run("document.querySelector('#task-scope').value"), destination);
    assert.equal(await run("document.querySelectorAll('.task-library-entry').length"), 1);
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 0);
    assert.equal(await run("document.querySelector('#task-name').value"), 'Documents folder tasks');
    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(scope)} })`); await idle();
    await click('.task-node[data-active-flow=true][data-node-id=trigger]');
    assert.equal(await run("document.querySelector('#task-trigger').value"), 'interval');
    await fill('#task-name', 'Protect unsaved folder flow');
    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(destination)} })`);
    assert.equal(await run("document.querySelector('.task-discard').hidden"), false);
    assert.equal(await run("document.querySelector('#task-scope').value"), scope);
    await run("document.querySelector('.task-discard button:last-child').click()"); await idle();
    assert.equal(await run("document.querySelector('#task-scope').value"), destination);

    await addNode('manual');
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 1);
    await click('.task-remove-node');
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 0);
    await click('#task-save'); await idle();
    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(destination)} })`); await idle();
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 0);
    assert.equal(await run("document.querySelectorAll('.task-edge[data-active-flow=true]').length"), 0);

    // Build directly from output-edge plus controls, without using the toolbox for downstream nodes.
    await fill('#task-name', 'Branch builder');
    await addNode('file-added');
    const plus = async sourceId => {
      if (sourceId === 'route') { const id = await createCondition(); return branchCondition(id); }
      return click('.task-node-add[data-active-flow="true"][data-source-id="' + sourceId + '"]');
    };
    const checkEdgeButtons = async () => {
      assert.equal(await run(`(() => {
        return [...document.querySelectorAll('.task-node-add')].every(button => {
          const node = [...document.querySelectorAll('.task-node')].find(card => card.dataset.flowKey === button.dataset.flowKey && (card.dataset.nodeId === button.dataset.sourceId || card.dataset.nodeId.endsWith('/' + button.dataset.sourceId)));
          const edge = node.getBoundingClientRect(), bounds = button.getBoundingClientRect();
          const rowY = node.classList.contains('task-node-trigger') && node.querySelector('.task-logic-output') ? (button.dataset.logicPort === 'folder' ? 96 : 64) / 124 : .5;
          return bounds.width <= 14.5 && Math.abs(bounds.x + bounds.width / 2 - edge.right) < 1 && Math.abs(bounds.y + bounds.height / 2 - (edge.y + edge.height * rowY)) < 1;
        });
      })()`), true);
    };
    await checkEdgeButtons();
    await run("document.querySelector('[aria-label=\"Zoom out\"]').click()");
    await checkEdgeButtons();
    const addPoint = await run("(() => { const bounds = document.querySelector('.task-node-add[data-active-flow=true][data-source-id=trigger]').getBoundingClientRect(); return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) }; })()");
    win.webContents.sendInputEvent({ type: 'mouseDown', ...addPoint, button: 'left', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseUp', ...addPoint, button: 'left', clickCount: 1 });
    await waitFor(() => run("document.querySelector('.task-toolbox').classList.contains('task-toolbox-branching')"), 'Pointer clicking the output plus did not highlight the toolbox.');
    assert.equal(await run("document.querySelector('.task-toolbox').classList.contains('task-toolbox-branching')"), true);
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 1);
    await run("document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
    assert.equal(await run("document.querySelector('.task-toolbox').classList.contains('task-toolbox-branching')"), false);
    assert.equal(await run("document.activeElement.classList.contains('task-node-add')"), true);
    assert.equal(await run("document.querySelector('#folder-tasks-dialog').open"), true);
    await plus('trigger'); await addNode('route');
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 2);
    assert.equal(await run("document.querySelectorAll('.task-edge[data-active-flow=true]').length"), 1);
    await plus('route'); await addNode('copy');
    await fill('#task-destination', scope);
    assert.equal(await run("document.querySelectorAll('.task-edge[data-active-flow=true]').length"), 2);
    await addNode('copy'); await fill('#task-destination', scope);
    const unconnectedId = await run("document.querySelector('.task-node[data-selected=true]').dataset.nodeId");
    assert.equal(await run("document.querySelectorAll('.task-edge[data-active-flow=true]').length"), 2);
    await plus('route'); await click('[data-connect-node="' + unconnectedId + '"]');
    assert.equal(await run("document.querySelectorAll('.task-edge[data-active-flow=true]').length"), 3);
    await click('#task-save'); await idle();
    let connected = (await run('window.folderTasks.list()')).find(item => item.scope === destination);
    assert.equal(connected.edges.length, 3);
    assert.equal(connected.rules.length, 2);
    // Action nodes can branch too. Their custom chain persists, and unsupported previews are explicit.
    const parentId = 'action:' + connected.rules[0].id;
    await plus(parentId); await addNode('rename');
    await fill('#task-prefix', 'Reviewed-');
    const childId = await run("document.querySelector('.task-node[data-selected=true]').dataset.nodeId");
    assert.equal(await run("document.querySelectorAll('.task-edge[data-active-flow=true]').length"), 4);
    await click('#task-save'); await idle();
    connected = (await run('window.folderTasks.list()')).find(item => item.scope === destination);
    assert.ok(connected.edges.some(edge => edge.from === parentId && edge.to === childId));
    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(destination)} })`); await idle();
    assert.equal(await run("document.querySelectorAll('.task-edge[data-active-flow=true]').length"), 4);
    const blocked = await run(`window.folderTasks.preview(${JSON.stringify(connected)}, ${JSON.stringify([path.join(destination, 'report.pdf')])}).then(() => '', error => error.message)`);
    assert.match(blocked, /custom branch layout/);
    await click('[data-node-id="' + childId + '"]');
    await click('.task-inspector-delete');
    await click('#task-save'); await idle();
    connected = (await run('window.folderTasks.list()')).find(item => item.scope === destination);
    assert.equal(connected.edges.length, 3);
    assert.ok(connected.edges.every(edge => edge.from !== childId && edge.to !== childId));
    // Invoking plus on an inactive flow routes the insertion to its owner.
    await run("[...document.querySelectorAll('.task-header button')].find(button => button.textContent === '+ New Flow').click()");
    await addNode('manual');
    await click('.task-node-add[data-active-flow="false"][data-source-id="route"]');
    assert.equal(await run("document.querySelector('#task-name').value"), 'Branch builder');
    await addNode('move'); await fill('#task-destination', scope);
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=false]').length"), 1);
    await click('#task-save'); await idle();
    await plus('route');
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await fs.writeFile(path.join(os.tmpdir(), 'sorlo-node-branch-picker.png'), (await win.webContents.capturePage()).toPNG());
    await click('.task-cancel-branch');

    // Conditions are first-class rows inside the node, before any action is added.
    await run("[...document.querySelectorAll('.task-header button')].find(button => button.textContent === '+ New Flow').click()");
    await fill('#task-name', 'Conditional outcomes');
    await addNode('file-added'); await plus('trigger'); await addNode('route');
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true] .task-condition-row').length"), 0);
    const matchId = await createCondition('../');
    await run("document.querySelector('.task-condition-row[aria-current=true]').scrollIntoView({ block: 'center', inline: 'nearest' })");
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const rowPoint = await run("(() => { const bounds = document.querySelector('.task-condition-row[aria-current=true]').getBoundingClientRect(); return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) }; })()");
    assert.equal(await run(`document.elementFromPoint(${rowPoint.x}, ${rowPoint.y})?.closest('.task-condition-row')?.dataset.conditionId`), matchId);
    win.webContents.sendInputEvent({ type: 'mouseDown', ...rowPoint, button: 'left', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseUp', ...rowPoint, button: 'left', clickCount: 1 });
    await waitFor(() => run("document.querySelector('.task-toolbox').classList.contains('task-toolbox-branching')"), 'Clicking a condition row did not target the toolbox.');
    await addNode('copy');
    assert.equal(await run("document.querySelector('#task-branch-error').hidden"), false);
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true]').length"), 2);
    await click('.task-edit-branch-condition');
    await fill('#task-condition-extensions', 'pdf, docx');
    await branchCondition(matchId); await addNode('copy');
    await fill('#task-destination', scope);
    const otherwiseId = await createCondition('', true);
    await branchCondition(otherwiseId); await addNode('rename'); await fill('#task-prefix', 'Other-');
    const extraId = await createCondition('jpg, png');
    await click('.task-inspector .task-rule-controls button:first-child');
    assert.equal(await run("document.querySelector('.task-node[data-active-flow=true] .task-condition-row').dataset.conditionId"), extraId);
    await click('.task-inspector .task-rule-controls button:last-child');
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true] .task-condition-row').length"), 2);
    assert.equal(await run("document.querySelectorAll('.task-edge[data-active-flow=true]').length"), 3);
    const rowEdgesAligned = await run(`(() => {
      return [...document.querySelectorAll('.task-edge[data-active-flow=true][data-condition-id]')].every(path => {
        const row = document.querySelector('.task-node[data-active-flow=true] .task-condition-row[data-condition-id="' + path.dataset.conditionId + '"]');
        const point = path.getPointAtLength(0).matrixTransform(path.getScreenCTM()); const bounds = row.getBoundingClientRect();
        return Math.abs(point.y - (bounds.y + bounds.height / 2)) < 1;
      });
    })()`);
    assert.equal(rowEdgesAligned, true);
    await click('#task-save'); await idle();
    let outcomes = (await run('window.folderTasks.list()')).find(item => item.name === 'Conditional outcomes');
    assert.deepEqual(outcomes.conditions.map(item => item.id), [matchId, otherwiseId]);
    assert.deepEqual(outcomes.conditions[0].extensions, ['pdf', 'docx']);
    assert.equal(outcomes.edges.find(edge => edge.conditionId === matchId).to, 'action:' + outcomes.rules[0].id);
    assert.equal(outcomes.edges.find(edge => edge.conditionId === otherwiseId).to, 'action:' + outcomes.rules[1].id);
    await run(`window.sorloTasks.open({ scope: ${JSON.stringify(destination)} })`);
    if (await run("!document.querySelector('.task-discard').hidden")) await click('.task-discard button:last-child');
    await idle();
    await waitFor(() => run("document.querySelectorAll('.task-library-entry').length === 2 && document.querySelector('#task-name').value === 'Conditional outcomes'"), 'Reopening did not restore the two saved flows.');
    assert.equal(await run("document.querySelectorAll('.task-node[data-active-flow=true] .task-condition-row').length"), 2);
    await branchCondition(otherwiseId);
    assert.match(await run("document.querySelector('.task-branch-condition-label').textContent"), /Otherwise/);
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await fs.writeFile(path.join(os.tmpdir(), 'sorlo-conditional-outcomes.png'), (await win.webContents.capturePage()).toPNG());
    await click('.task-cancel-branch');

    for (const [name, text] of Object.entries(originals)) assert.equal(await fs.readFile(path.join(scope, name), 'utf8'), text);
    assert.deepEqual((await fs.readdir(destination)).sort(), ['report.pdf']);
    assert.equal(await fs.readFile(path.join(destination, 'report.pdf'), 'utf8'), 'Existing destination stays intact');
    assert.deepEqual((await fs.readdir(scope)).sort(), Object.keys(originals).sort());
    // A real folder context menu resolves the folder itself and reopens its saved flow.
    await win.loadFile(path.resolve(__dirname, '../app/index.html'), { query: { path: root } });
    await waitFor(() => run(`Boolean([...document.querySelectorAll('.file-row')].find(item => item.dataset.path === ${JSON.stringify(scope)}))`), 'Parent folder rows did not load.');
    await run(`(() => { const row = [...document.querySelectorAll('.file-row')].find(item => item.dataset.path === ${JSON.stringify(scope)}); row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 400, clientY: 350 })); })()`);
    await click('[data-menu-action="add-task"]'); await idle();
    assert.equal(await run("document.querySelector('#task-scope').value"), scope);
    await click('.task-node[data-active-flow=true][data-node-id=trigger]');
    assert.equal(await run("document.querySelector('#task-trigger').value"), 'interval');
    assert.equal(await run("document.querySelectorAll('.task-library-entry').length"), 2);
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await fs.writeFile(path.join(os.tmpdir(), 'sorlo-task-events.png'), (await win.webContents.capturePage()).toPNG());
    assert.equal(errors.length, 0, errors.join('\n'));
    console.log('Folder Tasks Electron smoke passed on ' + process.platform + '. Graph screenshot: ' + path.join(os.tmpdir(), 'sorlo-task-graph.png'));
  } finally {
    for (const window of BrowserWindow.getAllWindows()) window.destroy();
    await fs.rm(root, { recursive: true, force: true });
  }
}

smoke().then(() => app.exit(0), error => { console.error(error); app.exit(1); });
