'use strict';

// End-to-end pane checks use disposable directories and the same renderer in
// both panes. Run with `node scripts/smoke-panes.js`.
const { _electron } = require('playwright-core');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const root = path.resolve(__dirname, '..');
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'morrow-panes-'));
  const child = path.join(fixture, 'Child');
  fs.mkdirSync(child);
  fs.writeFileSync(path.join(fixture, 'Alpha.txt'), 'alpha');
  fs.writeFileSync(path.join(fixture, 'Beta.txt'), 'beta');
  let electron;
  try {
    const childEnv = { ...process.env }; delete childEnv.ELECTRON_RUN_AS_NODE;
    electron = await _electron.launch({ executablePath: require('electron'), args: [root], cwd: root, env: childEnv });
    const page = await electron.firstWindow();
    await page.evaluate(() => {
      if (document.getElementById('sorlo-setup').open) document.getElementById('setup-skip').click();
    });
    await page.locator('#path-display .edit-path').click();
    await page.locator('#path-input').fill(fixture);
    await page.locator('#path-form button').click();
    await page.waitForFunction(() => document.querySelector('#item-count')?.textContent.trim() === '3 items');

    await page.locator('#toggle-split').click();
    const pane = page.frameLocator('.pane-frame').first();
    await pane.locator('#file-viewport').waitFor();
    await pane.locator('.file-row').filter({ hasText: 'Alpha.txt' }).waitFor();
    assert.equal(await page.locator('#details').isVisible(), true, 'assistant remains visible in split view');
    await page.locator('#toggle-sidebar').click();
    assert.equal(await page.locator('.app-shell').evaluate(el => el.classList.contains('sidebar-collapsed')), true);
    assert.equal(await page.locator('.place').first().isVisible(), true, 'collapsed sidebar retains location icons');
    const driveBadges = page.locator('.storage-place .drive-badge');
    if (await driveBadges.count()) assert.equal(await driveBadges.first().isVisible(), true, 'collapsed drives have visible letter badges');
    await page.locator('#toggle-sidebar').click();
    await page.locator('#collapse-assistant').click();
    assert.equal(await page.locator('#details').isVisible(), false);
    assert.equal(await page.locator('#pane-resizer').isVisible(), true, 'folder divider remains available when assistant is collapsed');
    assert.equal(await page.locator('#collapse-assistant').isVisible(), true, 'assistant arrow remains available when collapsed');
    await page.locator('#collapse-assistant').click();
    assert.equal(await page.locator('#details').isVisible(), true);
    await page.evaluate(() => { document.querySelector('#primary-browser').style.flex = '0 0 300px'; document.querySelector('#secondary-browser').style.flex = '0 0 300px'; });
    const workspaceRight = (await page.locator('.app-shell').boundingBox()).x + (await page.locator('.app-shell').boundingBox()).width;
    const filledAssistant = await page.locator('#details').boundingBox();
    assert.ok(Math.abs(filledAssistant.x + filledAssistant.width - workspaceRight) < 2, 'assistant fills remaining workspace width');
    assert.ok((await page.locator('.main').boundingBox()).x + (await page.locator('.main').boundingBox()).width <= filledAssistant.x, 'assistant sits outside folder workspace');
    await page.evaluate(() => { document.querySelector('#primary-browser').style.flex = ''; document.querySelector('#secondary-browser').style.flex = ''; });
    const assistant = page.locator('#details');
    const beforeResize = (await assistant.boundingBox()).width;
    await page.locator('#assistant-resizer').focus();
    await page.keyboard.press('ArrowLeft');
    assert.ok((await assistant.boundingBox()).width > beforeResize, 'assistant divider resizes via keyboard');

    // Check filtering and selection belong to the added pane, not its neighbor.
    await pane.locator('#filter-input').fill('Alpha');
    await pane.locator('.file-row').filter({ hasText: 'Alpha.txt' }).waitFor();
    assert.equal(await pane.locator('.file-row').count(), 1);
    assert.equal(await page.locator('.file-row').count(), 3);
    await pane.locator('.file-row').first().click();
    assert.equal(await pane.locator('.file-row.selected').count(), 1);
    assert.equal(await page.locator('.file-row.selected').count(), 0);
    await page.locator('#assistant-selection').filter({ hasText: 'Alpha.txt' }).waitFor();
    assert.equal(await pane.locator('#details').isVisible(), false, 'assistant remains shared rather than duplicated inside panes');
    if (process.env.MORROW_PANE_LAYOUT_ONLY === '1') { console.log('Assistant layout and shared selection smoke passed.'); return; }
    await pane.locator('.file-row').first().click({ button: 'right' });
    await pane.locator('#file-context-menu').waitFor();
    await pane.locator('#context-menu-search').fill('copy path');
    assert.equal(await pane.locator('[data-menu-action="copy-path"]').isVisible(), true);
    await pane.locator('#context-menu-search').press('Escape');
    await pane.locator('#filter-input').fill('');
    await pane.locator('.file-row').filter({ hasText: 'Alpha.txt' }).click();
    await pane.locator('.file-row').filter({ hasText: 'Beta.txt' }).click({ modifiers: ['Shift'] });
    assert.equal(await pane.locator('.file-row.selected').count(), 2, 'range selection works in an added pane');
    await pane.locator('#command-layout').click();
    await pane.locator('[data-layout-action="large-icons"]').click();
    assert.equal(await pane.locator('.file-row').first().evaluate(el => el.classList.contains('icon-layout')), true, 'added pane supports icon layout');
    assert.equal(await page.locator('.file-row').first().evaluate(el => el.classList.contains('icon-layout')), false, 'layout change remains local to the pane');
    await pane.locator('#command-layout').click();
    await pane.locator('[data-layout-action="comfortable-list"]').click();

    // Exercise a real write through the added pane's dialog/backend, including
    // collision handling. No destination is overwritten.
    await pane.locator('#new-folder').click();
    await pane.locator('#rename-input').fill('Created in pane');
    await pane.locator('#rename-confirm').click();
    await pane.locator('.file-row').filter({ hasText: 'Created in pane' }).waitFor();
    assert.equal(fs.statSync(path.join(fixture, 'Created in pane')).isDirectory(), true);
    await pane.locator('#new-folder').click();
    await pane.locator('#rename-input').fill('Created in pane');
    await pane.locator('#rename-confirm').click();
    await pane.locator('#rename-error').waitFor();
    await pane.locator('#rename-cancel').click();

    await pane.locator('.file-row').filter({ hasText: 'Child' }).dblclick();
    await pane.locator('#folder-title').filter({ hasText: /^Child$/ }).waitFor();
    assert.notEqual(await page.locator('#folder-title').textContent(), 'Child', 'pane navigation is independent');
    await page.locator('.file-row').filter({ hasText: 'Alpha.txt' }).click();
    await page.locator('#command-copy').click();
    await pane.locator('#command-paste').click();
    await pane.locator('.file-row').filter({ hasText: 'Alpha.txt' }).waitFor();
    assert.equal(fs.readFileSync(path.join(child, 'Alpha.txt'), 'utf8'), 'alpha', 'cross-pane copy preserves content');
    assert.equal(fs.readFileSync(path.join(fixture, 'Alpha.txt'), 'utf8'), 'alpha', 'cross-pane copy preserves source');
    await pane.locator('#back').click();
    await pane.locator('.file-row').filter({ hasText: 'Alpha.txt' }).waitFor();

    // Transfer an existing tab using the actual pointer across the frame
    // boundary. The source loses the tab and the destination opens it.
    await page.locator('.file-row').filter({ hasText: 'Child' }).click({ button: 'right' });
    await page.locator('[data-menu-action="new-tab"]').click();
    const source = page.locator('#tabs .tab').filter({ hasText: 'Child' });
    await source.waitFor();
    const sourceBox = await source.boundingBox();
    const targetBox = await pane.locator('#tabs').boundingBox();
    assert.ok(sourceBox && targetBox, 'tab transfer endpoints should be visible');
    await page.mouse.move(sourceBox.x + 30, sourceBox.y + sourceBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(sourceBox.x + 45, sourceBox.y + sourceBox.height / 2, { steps: 3 });
    await page.mouse.move(targetBox.x + 40, targetBox.y + targetBox.height / 2, { steps: 18 });
    await page.mouse.up();
    await pane.locator('#tabs .tab').filter({ hasText: 'Child' }).waitFor();
    assert.equal(await page.locator('#tabs .tab').filter({ hasText: 'Child' }).count(), 0, 'source tab moves rather than duplicates');

    // Narrow panes retain access to all commands through responsive controls.
    const frameElement = page.locator('.pane-frame').first();
    await frameElement.evaluate(el => { el.style.width = '320px'; el.style.flex = '0 0 320px'; });
    assert.equal(await pane.locator('#new-folder').isVisible(), true);
    assert.equal(await pane.locator('#command-sort').isVisible(), true);
    assert.equal(await pane.locator('#command-layout').isVisible(), true);

    const dragTab = async (from, to) => {
      const start = await from.boundingBox(); const end = await to.boundingBox();
      assert.ok(start && end, 'tab drag endpoints should be visible');
      await page.mouse.move(start.x + 25, start.y + start.height / 2); await page.mouse.down();
      await page.mouse.move(start.x + 40, start.y + start.height / 2, { steps: 3 });
      await page.mouse.move(end.x + 40, end.y + end.height / 2, { steps: 18 }); await page.mouse.up();
    };
    await dragTab(pane.locator('#tabs .tab').filter({ hasText: 'Child' }), page.locator('#tabs'));
    await page.locator('#tabs .tab').filter({ hasText: 'Child' }).waitFor();
    assert.equal(await pane.locator('#tabs .tab').filter({ hasText: 'Child' }).count(), 0, 'tab moves back to original pane');
    assert.equal(await page.locator('#pane-dock-overlay').evaluate(el => el.classList.contains('visible')), false, 'dock targets disappear after a secondary tab moves into the primary tab bar');
    await dragTab(pane.locator('#tabs .tab').first(), page.locator('#tabs'));
    await page.waitForFunction(() => { const frame = document.querySelector('.pane-frame'); return !frame || !frame.closest('.browser') || frame.closest('.browser').hidden; });

    assert.equal(await page.locator('#pane-dock-overlay').evaluate(el => el.classList.contains('visible')), false, 'dock targets disappear when the source pane closes after its final tab moves');

    const childTab = page.locator('#tabs .tab').filter({ hasText: 'Child' });
    await childTab.click({ button: 'right' });
    await page.locator('[data-tab-action="move-pane"]').click();
    const movedFrame = page.frameLocator('.pane-frame:visible').last();
    await movedFrame.locator('#folder-title').filter({ hasText: /^Child$/ }).waitFor();
    assert.equal(await page.locator('#tabs .tab').filter({ hasText: 'Child' }).count(), 0, 'context menu moves the tab out of its source');
    const dockDivider = page.locator('.dynamic-pane-resizer:not(.horizontal-pane-resizer)').last();
    const dividerBox = await dockDivider.boundingBox();
    const primaryBeforeResize = await page.locator('#primary-browser').boundingBox();
    const frameBeforeResize = await page.locator('.docked-browser .pane-frame').last().boundingBox();
    assert.ok(dividerBox && primaryBeforeResize && frameBeforeResize);
    assert.equal(await page.locator('#pane-resizer').isVisible(), false, 'no duplicate divider when the original secondary pane is absent');
    await page.mouse.move(dividerBox.x + dividerBox.width / 2, dividerBox.y + 80);
    await page.mouse.down(); await page.mouse.move(dividerBox.x + dividerBox.width / 2 + 60, dividerBox.y + 80, { steps: 8 }); await page.mouse.up();
    const primaryAfterResize = await page.locator('#primary-browser').boundingBox();
    const frameAfterResize = await page.locator('.docked-browser .pane-frame').last().boundingBox();
    assert.ok(primaryAfterResize.width > primaryBeforeResize.width + 20, 'dragging divider grows the left pane');
    assert.ok(frameAfterResize.width < frameBeforeResize.width - 20, 'dragging divider shrinks the adjacent pane');
    const resizedDivider = await dockDivider.boundingBox();
    await page.mouse.move(resizedDivider.x + resizedDivider.width / 2, resizedDivider.y + 80);
    await page.mouse.down(); await page.mouse.move(resizedDivider.x + resizedDivider.width / 2 - 60, resizedDivider.y + 80, { steps: 8 }); await page.mouse.up();

    await page.locator('body').evaluate(body => body.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, metaKey: true, shiftKey: true, bubbles: true, cancelable: true })));
    const dockedCount = await page.locator('.docked-browser .pane-frame').count();
    const toDock = page.locator('#tabs .tab').last();
    const sourceRect = await toDock.boundingBox();
    await page.mouse.move(sourceRect.x + 25, sourceRect.y + sourceRect.height / 2);
    await page.mouse.down();
    await page.mouse.move(sourceRect.x + 40, sourceRect.y + sourceRect.height / 2, { steps: 3 });
    const bottomTarget = page.locator('[data-dock="bottom"]');
    await bottomTarget.waitFor();
    const targetRect = await bottomTarget.boundingBox();
    await page.mouse.move(targetRect.x + targetRect.width / 2, targetRect.y + targetRect.height / 2, { steps: 18 });
    await page.mouse.up();
    await page.waitForFunction(count => document.querySelectorAll('.docked-browser .pane-frame').length > count, dockedCount);
    const newPane = page.locator('.dock-stack > .docked-browser .pane-frame').last();
    await newPane.waitFor();
    const primaryRect = await page.locator('#primary-browser').boundingBox();
    const newRect = await newPane.boundingBox();
    assert.ok(newRect.y >= primaryRect.y + primaryRect.height - 10, 'bottom docking creates a pane below the primary pane');

    // Closing the last tab of an added pane removes its pane and divider.
    const bottomPane = page.frameLocator('.dock-stack > .docked-browser .pane-frame').last();
    while (await bottomPane.locator('#tabs .tab').count() > 1) await bottomPane.locator('#tabs .tab-close').last().click();
    await bottomPane.locator('#tabs .tab-close').first().click();
    await page.waitForFunction(() => !document.querySelector('.dock-stack > .docked-browser .pane-frame'));

    // The original pane can also close its final tab when another pane exists.
    while (await page.locator('#tabs .tab').count() > 1) await page.locator('#tabs .tab-close').last().click();
    assert.equal(await page.locator('#tabs .tab-close').first().isEnabled(), true);
    await page.locator('#tabs .tab-close').first().click();
    await page.locator('#primary-browser').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.pane-frame:visible').count() > 0, true, 'another pane remains open');

    // Close the remaining panes and repeat with a drag of the original pane's last tab.
    while (await page.locator('.pane-frame:visible').count()) {
      const remaining = page.frameLocator('.pane-frame:visible').first();
      while (await remaining.locator('#tabs .tab').count() > 1) await remaining.locator('#tabs .tab-close').last().click();
      await remaining.locator('#tabs .tab-close').first().click();
      await page.waitForTimeout(100);
    }
    await page.locator('#primary-browser').waitFor({ state: 'visible' });
    await page.locator('#toggle-split').click();
    const destination = page.frameLocator('.pane-frame:visible').first();
    await destination.locator('#tabs .tab').first().waitFor();
    await dragTab(page.locator('#tabs .tab').first(), destination.locator('#tabs'));
    await page.locator('#primary-browser').waitFor({ state: 'hidden' });
    assert.equal(await destination.locator('#tabs .tab').count(), 2, 'the destination retains the transferred tab');

    console.log('Pane smoke passed: independent navigation, search, selection, context menu, safe creation/collision, tab transfer, and narrow commands.');
  } finally {
    if (electron) await electron.close();
    // Electron filesystem watchers may release asynchronously on Windows.
    try { await fs.promises.rm(fixture, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
    catch (error) { console.warn(`Could not remove disposable fixture ${fixture}: ${error.message}`); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
