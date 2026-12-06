'use strict';

const { _electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

(async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sorlo-tab-transfer-'));
  let electron;
  try {
    const profile = path.join(root, 'profile'); await fs.mkdir(profile);
    const bootstrap = path.join(root, 'bootstrap.js');
    await fs.writeFile(bootstrap, `require('electron').app.setPath('userData', ${JSON.stringify(profile)}); require(${JSON.stringify(path.resolve(__dirname, '../app/main.js'))});`);
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    electron = await _electron.launch({ executablePath: require('electron'), args: [bootstrap], env });
    const page = await electron.firstWindow(); page.setDefaultTimeout(10000);
    await page.locator('#tabs .tab').first().waitFor();
    await page.locator('#toggle-split').click();
    const secondary = page.frameLocator('#secondary-browser .pane-frame');
    await secondary.locator('#tabs .tab').first().waitFor();
    await secondary.locator('body').evaluate(body => body.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, metaKey: true, shiftKey: true, bubbles: true, cancelable: true })));
    const clean = async () => {
      await page.waitForFunction(() => !document.querySelector('#pane-dock-overlay.visible, #pane-dock-overlay .active'), null, { timeout: 5000 });
      for (const frame of page.frames()) {
        assert.equal(await frame.locator('.tab-dragging, .tab-reorder-marker, #pane-dock-overlay.visible').count(), 0);
      }
    };
    const drag = async (from, to) => {
      const a = await from.boundingBox(); const b = await to.boundingBox();
      assert.ok(a && b);
      await page.mouse.move(a.x + 25, a.y + a.height / 2); await page.mouse.down();
      await page.mouse.move(a.x + 40, a.y + a.height / 2, { steps: 3 });
      await page.locator('#pane-dock-overlay.visible').waitFor();
      await page.mouse.move(b.x + 40, b.y + b.height / 2, { steps: 18 }); await page.mouse.up();
    };
    const initial = await page.locator('#tabs .tab').count();
    await drag(secondary.locator('#tabs .tab').last(), page.locator('#tabs'));
    await page.waitForFunction(count => document.querySelectorAll('#tabs .tab').length === count, initial + 1);
    await clean();
    assert.equal(await secondary.locator('#tabs .tab').count(), 1);

    // Transfer completion must work even when the source never emits dragend.
    const payload = await secondary.locator('#tabs .tab').first().evaluate(tab => {
      const transfer = new DataTransfer();
      tab.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: transfer }));
      return transfer.getData('application/x-morrow-pane-tab');
    });
    await page.locator('#pane-dock-overlay.visible').waitFor();
    await page.locator('#tabs').evaluate((tabs, payload) => {
      const transfer = new DataTransfer(); transfer.setData('application/x-morrow-pane-tab', payload);
      tabs.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }, payload);
    await page.locator('#secondary-browser .pane-frame').waitFor({ state: 'detached' });
    assert.equal(await page.locator('#tabs .tab').count(), initial + 2);
    await clean();

    // Exercise transfer from one added pane to another, closing the source.
    await page.locator('#tabs .tab').last().click({ button: 'right' });
    await page.locator('[data-tab-action="move-pane"]').click();
    const docked = page.frameLocator('.docked-browser .pane-frame').last();
    await docked.locator('#tabs .tab').first().waitFor();
    if (await page.locator('#toggle-split').getAttribute('aria-pressed') === 'true') await page.locator('#toggle-split').click();
    await page.locator('#toggle-split').click();
    await secondary.locator('#tabs .tab').first().waitFor();
    const before = await secondary.locator('#tabs .tab').count();
    await drag(docked.locator('#tabs .tab').first(), secondary.locator('#tabs'));
    await page.locator('.docked-browser .pane-frame').waitFor({ state: 'detached' });
    assert.equal(await secondary.locator('#tabs .tab').count(), before + 1);
    await clean();
    console.log('Tab transfer smoke passed: secondary to primary, missing dragend, final-tab closure, and sibling panes; no stale dock targets or drag markers.');
  } finally {
    if (electron) await electron.close();
    await fs.rm(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
