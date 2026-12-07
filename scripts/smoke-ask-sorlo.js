'use strict';

const assert = require('node:assert/strict');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

async function waitFor(check, message) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = await check();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(message);
}

async function smoke() {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sorlo-ask-smoke-'));
  const profile = path.join(root, 'profile');
  const fixture = path.join(root, 'files');
  await fs.mkdir(profile);
  await fs.mkdir(fixture);
  app.setPath('userData', profile);
  delete process.env.SORLO_LOCAL_MODEL;
  delete process.env.SORLO_HOSTED_MODEL;
  try {
    await fs.writeFile(path.join(fixture, 'stats_lecture.md'), '# Hypothesis testing\nUse the p-value and significance level.');
    await fs.writeFile(path.join(fixture, 'homework.txt'), 'Reject the null hypothesis at the 5% significance level.');
    await fs.writeFile(path.join(fixture, 'other.unsupported'), 'Unavailable for search.');
    require('../app/main');
    await app.whenReady();
    const win = await waitFor(() => BrowserWindow.getAllWindows()[0], 'Sorlo did not start.');
    await win.loadFile(path.resolve(__dirname, '../app/index.html'), { query: { path: fixture } });
    const run = code => win.webContents.executeJavaScript(code);
    await waitFor(() => run("document.getElementById('folder-title')?.textContent === 'files' && Boolean(window.askSorlo)"), 'The file manager did not load the fixture.');
    const appearance = await run(`(() => {
      const $ = id => document.getElementById(id);
      if (!$('sorlo-setup').open) throw Error('The first-run setup did not open.');
      $('setup-name').value = 'Taylor';
      $('setup-next').click();
      const select = $('setup-display-controls').querySelector('select');
      select.value = 'cloud';
      select.dispatchEvent(new Event('change'));
      $('setup-next').click();
      document.querySelector('[name=setup-use][value=school]').click();
      if (!$('setup-workflow-list').textContent.includes('Review course downloads')) throw Error('The school workflow was not suggested.');
      $('setup-next').click();
      if ($('setup-local').checked || $('setup-hosted').checked) throw Error('Chat should start off.');
      $('setup-local').click();
      $('setup-next').click();
      return { theme: document.documentElement.dataset.theme, saved: localStorage.getItem('sorlo.theme') };
    })()`);
    assert.deepEqual(appearance, { theme: 'cloud', saved: 'cloud' });
    await win.reload();
    await waitFor(() => run("document.getElementById('folder-title')?.textContent === 'files' && Boolean(window.sorloSetup)"), 'The explorer did not reload.');
    assert.equal(await run("document.getElementById('sorlo-setup').open"), false);
    const setup = await run("window.sorloSetup.preferences()");
    assert.deepEqual(setup, { name: 'Taylor', uses: ['school'], local: true, hosted: false, folder: '' });

    if (process.platform === 'darwin') {
      const helper = path.resolve(__dirname, '../build/ask-sorlo-apple-text');
      try { await fs.access(helper); }
      catch { throw new Error('Build the macOS text helper before running the AskSorlo smoke test.'); }
      const renderFixture = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
      try {
        await renderFixture.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<h1>Hypothesis testing</h1><p>Compare the p-value with the significance level.</p>'));
        await fs.writeFile(path.join(fixture, 'slides.pdf'), await renderFixture.webContents.printToPDF({}));
        const png = await renderFixture.webContents.executeJavaScript("(() => { const canvas = document.createElement('canvas'); canvas.width = 1000; canvas.height = 170; const ctx = canvas.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 1000, 170); ctx.fillStyle = 'black'; ctx.font = 'bold 68px Arial'; ctx.fillText('Hypothesis testing', 45, 110); return canvas.toDataURL(); })()");
        await fs.writeFile(path.join(fixture, 'screenshot.png'), Buffer.from(png.split(',')[1], 'base64'));
        await renderFixture.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<img width="650" src="' + png + '">'));
        await fs.writeFile(path.join(fixture, 'scanned.pdf'), await renderFixture.webContents.printToPDF({}));
      } finally { renderFixture.destroy(); }
    }

    await run("document.getElementById('ask-folder').click(); document.getElementById('ask-question').value = 'Find files about “hypothesis testing”'; document.getElementById('ask-form').requestSubmit()");
    await waitFor(() => run("document.querySelector('#ask-log .ask-summary button')?.textContent === 'Review files'"), 'Chat did not return a local search result.');
    await run("document.querySelector('#ask-log .ask-summary button').click()");
    const review = await run("({ text: document.getElementById('ask-review-list').innerText, marks: [...document.querySelectorAll('#ask-review mark')].map(mark => mark.innerText), selected: [...document.querySelectorAll('#ask-review input:checked')].length })");
    assert(review.text.indexOf('homework.txt') < review.text.indexOf('stats_lecture.md'));
    assert(review.text.includes('Unchecked Files'));
    assert(review.marks.some(mark => mark.toLowerCase() === 'hypothesis testing'));
    assert(review.selected >= 1);
    if (process.platform === 'darwin') {
      for (const name of ['slides.pdf', 'screenshot.png', 'scanned.pdf']) {
        assert(review.text.split('Unchecked Files')[0].includes(name), name + ' was not recognized');
      }
      assert(review.text.includes('Page 1 · OCR'));
    }
    await run("document.getElementById('ask-use-reviewed').click(); document.getElementById('ask-question').value = 'Explain hypothesis testing'; document.getElementById('ask-form').requestSubmit()");
    await waitFor(() => run("document.querySelectorAll('#ask-log .ask-answer').length === 2"), 'The follow-up did not answer.');
    assert.match(await run("document.querySelector('#ask-log .ask-citation').textContent"), /hypothesis testing/i);
    assert.equal(await run("document.documentElement.dataset.theme"), 'cloud');
    await run("document.getElementById('ask-save').click(); document.getElementById('ask-new').click()");
    assert.match(await run("document.getElementById('ask-history').textContent"), /Saved/);
    assert.equal(await run("window.askSorlo.settings().then(settings => settings.permission)"), null);
    await fs.unlink(path.join(fixture, 'stats_lecture.md'));
    await run("const history = document.getElementById('ask-history'); history.selectedIndex = 1; history.dispatchEvent(new Event('change'))");
    await waitFor(() => run("Boolean(document.querySelector('#ask-log [title=\"The source file no longer exists.\"]'))"), 'The saved answer did not mark a missing source.');
    assert.match(await run("document.getElementById('ask-log').innerText"), /hypothesis testing/i);
    assert.equal(await fs.readFile(path.join(fixture, 'homework.txt'), 'utf8'), 'Reject the null hypothesis at the 5% significance level.');
    const nested = path.join(fixture, 'Nested');
    await fs.mkdir(nested);
    await fs.writeFile(path.join(nested, 'example.txt'), 'Example');
    await run("document.getElementById('refresh').click()");
    await waitFor(() => run("[...document.querySelectorAll('.file-row')].some(row => row.querySelector('.file-name-text')?.textContent === 'Nested')"), 'The explorer did not show the new folder.');
    await run("[...document.querySelectorAll('.file-row')].find(row => row.querySelector('.file-name-text')?.textContent === 'Nested').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))");
    await waitFor(() => run("document.getElementById('folder-title')?.textContent === 'Nested' && [...document.querySelectorAll('.file-name-text')].some(name => name.textContent === 'example.txt')"), 'The explorer did not open the nested folder.');
    await run("document.getElementById('back').click()");
    await waitFor(() => run("document.getElementById('folder-title')?.textContent === 'files'"), 'Back did not return to the original folder.');
    console.log('AskSorlo smoke passed on ' + process.platform + '.');
  } finally {
    for (const window of BrowserWindow.getAllWindows()) window.destroy();
    await fs.rm(root, { recursive: true, force: true });
  }
}

smoke().then(() => app.exit(0), error => { console.error(error); app.exit(1); });
