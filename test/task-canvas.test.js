'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { contentBounds, fitCamera } = require('../app/tasks/canvas-geometry');

test('Fit includes distant nodes in all four quadrants without a minimum zoom cutoff', () => {
  const nodes = [
    { x: -20000, y: -15000, width: 220, height: 110 },
    { x: 40000, y: 30000, width: 260, height: 300 },
    { x: -50000, y: 25000, width: 220, height: 110 },
    { x: 30000, y: -40000, width: 220, height: 110 }
  ];
  const bounds = contentBounds(nodes);
  const fitted = fitCamera(bounds, 800, 500);
  assert.ok(fitted.zoom < .02);
  for (const node of nodes) {
    assert.ok(node.x * fitted.zoom + fitted.x >= 31.99);
    assert.ok(node.y * fitted.zoom + fitted.y >= 31.99);
    assert.ok((node.x + node.width) * fitted.zoom + fitted.x <= 768.01);
    assert.ok((node.y + node.height) * fitted.zoom + fitted.y <= 468.01);
  }
  assert.ok(Number.isFinite(fitCamera(contentBounds([]), 1, 1).zoom));
});

test('Pointer and keyboard node placement cross old canvas and lane bounds, including while panning', () => {
  // Exercise the actual DOM handlers with event stubs; no application windows.
  const source = fs.readFileSync(path.join(__dirname, '../app/task-editor.js'), 'utf8');
  const handlers = new Map();
  const card = { style: {}, addEventListener: (type, handler) => handlers.set(type, handler), setPointerCapture() {} };
  const node = { id: 'action:test', localId: 'action:test', x: 50, y: 100, offsetY: 65, width: 220, height: 110 };
  const positions = new Map();
  const origin = { left: 0, top: 0 };
  const context = vm.createContext({ busy: false, dragged: false, cameraAdjusted: false, zoom: .5, positions,
    world: { getBoundingClientRect: () => origin }, positionNodeAdd() {}, drawEdges() {}, setTimeout: callback => callback() });
  vm.runInContext(source.slice(source.indexOf('  function attachNodeDrag('), source.indexOf('  function renderSteps()')), context);
  context.attachNodeDrag(card, node);
  handlers.get('pointerdown')({ button: 0, pointerId: 1, clientX: 30, clientY: 60 });
  handlers.get('pointermove')({ clientX: -500, clientY: -600 });
  assert.equal(node.x, -1010); assert.equal(node.y, -1220);
  // Pan the world during a captured drag; the grab point must stay on the pointer.
  origin.left = -300; origin.top = 200;
  handlers.get('pointermove')({ clientX: 1200, clientY: 1600 });
  assert.equal(node.x, 2990); assert.equal(node.y, 2780);
  handlers.get('pointerup')({});
  for (const key of ['ArrowLeft', 'ArrowUp']) handlers.get('keydown')({ target: card, key, altKey: true, preventDefault() {} });
  assert.equal(node.x, 2974); assert.equal(node.y, 2764);
  assert.equal(positions.get(node.localId).y, node.y - node.offsetY);
  assert.equal(card.style.left, '2974px');
  assert.equal(context.cameraAdjusted, true);
});

test('Toolbox drops stay in the selected flow even above or left of every lane', () => {
  const source = fs.readFileSync(path.join(__dirname, '../app/task-editor.js'), 'utf8');
  const selected = { key: 'selected', top: 800, height: 400, draft: { nodes: [] } };
  const context = vm.createContext({ toolboxDrag: { generation: 1, flowKey: 'selected', entry: { kind: 'delete' }, category: 'actions' },
    busy: false, view: 'flow', dialog: { open: true }, generation: 1, zoom: .5,
    world: { getBoundingClientRect: () => ({ left: 100, top: 200 }) },
    flowLanes: [{ key: 'first', top: 0, height: 800, draft: { nodes: [] } }, selected], eventNames: {} });
  vm.runInContext(source.slice(source.indexOf('  function toolboxDropTarget('), source.indexOf("  toolbox.addEventListener('dragstart'")), context);
  const target = context.toolboxDropTarget({ clientX: 50, clientY: 75 });
  assert.equal(target.lane, selected);
  assert.equal(target.x, -100); assert.equal(target.y, -250);
});
