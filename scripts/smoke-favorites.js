'use strict';

const { _electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

(async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sorlo-favorites-ui-'));
  const profile = path.join(root, 'profile');
  const targets = ['Résumé 🗂.txt', 'Folder', 'missing.txt'].map(name => path.join(root, name));
  let electron;
  try {
    await fs.mkdir(profile);
    await fs.writeFile(targets[0], 'unchanged'); await fs.mkdir(targets[1]);
    const saved = path.join(profile, 'favorites.json');
    await fs.writeFile(saved, JSON.stringify({ version: 1, favorites: targets.map(target => ({ path: target })) }));
    const bootstrap = path.join(root, 'bootstrap.js');
    await fs.writeFile(bootstrap, `require('electron').app.setPath('userData', ${JSON.stringify(profile)}); require(${JSON.stringify(path.resolve(__dirname, '../app/main.js'))});`);
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    electron = await _electron.launch({ executablePath: require('electron'), args: [bootstrap], env });
    const page = await electron.firstWindow();
    const rows = page.locator('.favorite-place');
    const expectOrder = async order => {
      await page.waitForFunction(expected => JSON.stringify([...document.querySelectorAll('.favorite-place')].map(item => item.dataset.path)) === JSON.stringify(expected), order);
      assert.deepEqual(JSON.parse(await fs.readFile(saved, 'utf8')).favorites.map(item => item.path), order);
    };
    await expectOrder(targets);
    assert.equal(await page.locator('.sorlo-favorites-heading').textContent(), 'Favorites');
    // Real Chromium pointer drag: move the final reference before the first.
    await rows.nth(2).dragTo(rows.nth(0), { targetPosition: { x: 30, y: 2 } });
    await expectOrder([targets[2], targets[0], targets[1]]);
    // Move down with the keyboard, retaining focus through metadata refresh.
    await rows.nth(0).focus(); await page.keyboard.press('Alt+ArrowDown');
    await expectOrder([targets[0], targets[2], targets[1]]);
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.path), targets[2]);
    // Drag below a folder reference; the folder remains untouched.
    await rows.nth(0).dragTo(rows.nth(2), { targetPosition: { x: 30, y: 25 } });
    await expectOrder([targets[2], targets[1], targets[0]]);
    await page.reload(); await expectOrder([targets[2], targets[1], targets[0]]);
    // A cancelled drag ends without a drop and clears its insertion marker.
    await page.evaluate(() => {
      const rows = document.querySelectorAll('.favorite-place');
      const transfer = new DataTransfer();
      rows[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: transfer }));
      const rect = rows[2].getBoundingClientRect();
      rows[2].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer, clientY: rect.top + 2 }));
      if (!rows[2].classList.contains('favorite-drop-before')) throw new Error('Missing insertion marker');
      rows[0].dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: transfer }));
      if (document.querySelector('.favorite-drop-before, .favorite-drop-after')) throw new Error('Stale insertion marker');
    });
    await expectOrder([targets[2], targets[1], targets[0]]);
    assert.equal(await fs.readFile(targets[0], 'utf8'), 'unchanged');
    assert.deepEqual(await fs.readdir(targets[1]), []);
    console.log('Favorites smoke passed: pointer reorder, keyboard reorder/focus, persistence, cancelled drag, unchanged targets.');
  } finally {
    if (electron) await electron.close();
    await fs.rm(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
