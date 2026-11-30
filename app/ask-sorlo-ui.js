'use strict';

window.mountAskSorlo = function mountAskSorlo(explorer) {
  const api = window.askSorlo;
  const $ = id => document.getElementById('ask-' + id);
  const log = $('log');
  const review = $('review');
  const prefix = 'sorlo.ask.chat.';
  const ttl = 30 * 24 * 60 * 60 * 1000;
  const names = path => path.split(/[\\/]/).filter(Boolean).at(-1) || path;
  const excerptLocation = excerpt => excerpt.heading ? 'Heading · ' + excerpt.location : excerpt.location;
  const make = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (label, action) => {
    const node = make('button', label);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  };
  let conversation;
  let session;
  let currentSelection = [];
  let folder = '';
  let attachments = [];
  let considering = null;
  let task = null;
  let reviewing = null;

  function readHistory() {
    const found = [];
    try {
      for (const key of Object.keys(localStorage).filter(key => key.startsWith(prefix))) {
        const item = JSON.parse(localStorage.getItem(key));
        if (!item?.saved && Date.now() - (item?.updated || 0) >= ttl) {
          localStorage.removeItem(key);
          continue;
        }
        if (item?.id && Array.isArray(item.turns)) found.push(item);
      }
    } catch { $('status').textContent = 'Some local chat history could not be read.'; }
    return found.sort((a, b) => b.updated - a.updated);
  }

  function historyMenu() {
    const items = readHistory();
    const select = $('history');
    select.replaceChildren(make('option', 'Current chat'));
    select.options[0].value = conversation.id;
    for (const item of items.filter(item => item.id !== conversation.id)) {
      const option = make('option', (item.saved ? 'Saved · ' : '') + (item.turns[0]?.question || 'Untitled chat').slice(0, 60));
      option.value = item.id;
      select.append(option);
    }
    $('save').disabled = !conversation.turns.length;
    $('save').textContent = conversation.saved ? 'Unsave' : 'Save';
    $('delete').disabled = !conversation.turns.length;
  }

  function persist() {
    if (!conversation.turns.length) return;
    conversation.updated = Date.now();
    try { localStorage.setItem(prefix + conversation.id, JSON.stringify(conversation)); }
    catch { $('status').textContent = 'Chat history could not be saved on this device.'; }
    historyMenu();
  }

  function newConversation(existing) {
    task = null;
    if (review.open) review.close();
    conversation = existing || { id: crypto.randomUUID(), turns: [], updated: Date.now(), saved: false };
    const lastResult = conversation.turns.findLast(turn => turn.result?.matches.length);
    const lastSources = lastResult?.answer?.sources?.length ? lastResult.answer.sources : lastResult?.result.matches;
    session = api.session(conversation.id, lastSources && {
      topic: lastResult.result.topic ?? lastResult.question,
      paths: lastSources.map(source => source.path)
    });
    void session.catch(() => { $('status').textContent = 'This chat could not be started.'; });
    attachments = [];
    folder = '';
    considering = conversation.considering || null;
    $('question').value = '';
    $('status').textContent = '';
    syncScope();
    syncBusy();
    render();
    historyMenu();
  }

  function syncBusy() {
    $('send').disabled = Boolean(task);
    $('stop').hidden = !task;
  }

  function syncScope() {
    const scope = $('scope');
    scope.replaceChildren();
    if (folder) {
      const chip = button(names(folder) + ' ×', () => { folder = ''; syncScope(); });
      chip.title = 'Remove folder ' + folder;
      scope.append(chip);
    }
    for (const file of attachments) {
      const chip = button(names(file) + ' ×', () => { attachments = attachments.filter(path => path !== file); syncScope(); });
      chip.title = 'Remove attachment ' + file;
      scope.append(chip);
    }
    if (!folder && !attachments.length) scope.textContent = considering
      ? 'Follow-up scope · ' + considering.length + ' files'
      : 'Choose a folder or attach files to search.';
  }

  function sourceButton(source, label = source.name) {
    const link = button(label, () => {
      if (review.open) review.close();
      explorer.reveal(source.path);
    });
    link.className = 'ask-source';
    link.title = source.path;
    return link;
  }

  async function checkSources(links) {
    for (let index = 0; index < links.length; index += 150) {
      const batch = links.slice(index, index + 150);
      try {
        const results = await api.sourceStatus(batch.map(({ source }) => source.path));
        for (const [i, { link }] of batch.entries()) {
          if (!results[i] || results[i] === 'available' || !link.isConnected) continue;
          const unavailable = make('span', 'Source unavailable', 'ask-unavailable');
          unavailable.tabIndex = 0;
          unavailable.setAttribute('aria-label', results[i] === 'missing' ? 'Source unavailable. The source file no longer exists.' : 'Source unavailable. Sorlo cannot access the source file.');
          unavailable.title = results[i] === 'missing' ? 'The source file no longer exists.' : 'Sorlo cannot access the source file.';
          link.insertAdjacentElement('afterend', unavailable);
          link.disabled = true;
        }
      } catch { /* Source availability will be checked on the next view. */ }
    }
  }

  function render(scroll = false) {
    const links = [];
    log.replaceChildren();
    if (!conversation.turns.length) {
      log.append(make('p', 'Local chat preview. Try saying hello, or choose files to search.', 'ask-welcome'));
    }
    for (const turn of conversation.turns) {
      log.append(make('p', turn.question, 'ask-message ask-user'));
      for (const answer of [turn.answer, turn.hosted].filter(Boolean)) {
        const block = make('article', '', 'ask-message ask-answer');
        block.append(make('h3', answer.label), make('p', answer.text));
        for (const source of answer.sources || []) {
          const line = make('div', '', 'ask-citation');
          const link = sourceButton(source, '[' + source.id + '] ' + source.name);
          line.append(link);
          const excerpt = source.excerpts[0];
          if (excerpt) line.append(make('span', excerptLocation(excerpt)), highlight(excerpt));
          links.push({ link, source });
          block.append(line);
        }
        if (answer.omitted) block.append(make('small', answer.omitted + ' additional matching files were outside this answer’s excerpt limit.'));
        log.append(block);
      }
      if (turn.error) log.append(make('p', turn.error, 'ask-message'));
      if (turn.result) {
        const actions = make('div', '', 'ask-message ask-actions ask-summary');
        const { matches, checked, unchecked, limited } = turn.result;
        actions.append(make('p', matches.length + ' matched · ' + checked.length + ' checked' +
          (unchecked.length ? ' · ' + unchecked.length + ' unchecked or partial' : '') +
          (limited ? ' · search limit reached' : '')));
        actions.append(button('Review files', () => openReview(turn)));
        log.append(actions);
      }
    }
    if (scroll) log.scrollTop = log.scrollHeight;
    void checkSources(links);
  }

  function highlight(excerpt) {
    const p = make('p', '', 'ask-excerpt');
    const index = excerpt.key ? excerpt.text.toLowerCase().indexOf(excerpt.key.toLowerCase()) : -1;
    if (index < 0) p.textContent = excerpt.text;
    else p.append(excerpt.text.slice(0, index), make('mark', excerpt.text.slice(index, index + excerpt.key.length)), excerpt.text.slice(index + excerpt.key.length));
    return p;
  }

  function openReview(turn) {
    const body = $('review-list');
    body.replaceChildren();
    const { matches, checked, unchecked, limited } = turn.result;
    const matched = new Set(matches.map(item => item.path));
    const selection = new Set(turn.selected || matches.filter(item => item.confidence).map(item => item.path));
    reviewing = { turn, selection };
    const links = [];
    const update = () => {
      $('review-count').textContent = selection.size + ' selected';
      $('use-reviewed').disabled = !selection.size;
    };
    if (limited) body.append(make('p', 'This search reached a limit. Narrow the scope to check more of a specific folder.'));
    for (const match of matches) {
      const row = make('div', '', 'ask-review-row');
      const header = make('div', '', 'ask-actions');
      const check = make('input');
      check.type = 'checkbox';
      check.checked = selection.has(match.path);
      check.setAttribute('aria-label', 'Select ' + match.name);
      check.addEventListener('change', () => { if (check.checked) selection.add(match.path); else selection.delete(match.path); update(); });
      const cue = make('span', match.confidence ? '●' : '◇', match.confidence ? 'ask-strong' : 'ask-uncertain');
      cue.title = match.confidence ? 'Stronger match' : 'Review suggested';
      cue.setAttribute('role', 'img');
      cue.setAttribute('aria-label', cue.title);
      const link = sourceButton(match);
      links.push({ link, source: match });
      header.append(check, cue, link);
      row.append(header);
      for (const excerpt of match.excerpts) row.append(make('small', excerptLocation(excerpt)), highlight(excerpt));
      body.append(row);
    }
    const other = checked.filter(item => !matched.has(item.path));
    if (other.length) {
      const details = make('details', '', 'ask-review-row');
      details.append(make('summary', 'Other checked files · ' + other.length));
      for (const item of other) {
        const line = make('div', '', 'ask-actions');
        const link = sourceButton(item);
        links.push({ link, source: item });
        line.append(link);
        details.append(line);
      }
      body.append(details);
    }
    if (unchecked.length) {
      body.append(make('h3', 'Unchecked Files'));
      for (const item of unchecked) {
        const row = make('div', '', 'ask-review-row');
        row.append(make('strong', item.name), make('small', item.reason));
        body.append(row);
      }
    }
    if (!body.childElementCount) body.append(make('p', 'No files fit the scope and filters.'));
    update();
    review.showModal();
    void checkSources(links);
  }

  async function run(question, input) {
    if (task) return;
    const turn = { question, input };
    const id = crypto.randomUUID();
    const activity = { id, turn };
    const current = conversation;
    conversation.turns.push(turn);
    persist();
    task = activity;
    syncBusy();
    render(true);
    $('status').textContent = 'Working locally…';
    try {
      await session;
      if (task !== activity) return;
      const response = await api.run({ conversation: current.id, id, question, ...input });
      if (task !== activity) return;
      turn.answer = response.answer;
      if (response.result) {
        turn.result = response.result;
        if (response.result.find || input.newScope || considering === null) {
          considering = response.result.matches.map(item => item.path);
          conversation.considering = considering;
        }
        if (input.scope.folder) conversation.lastFolder = input.scope;
        folder = '';
        attachments = [];
        syncScope();
      }
      persist();
      $('status').textContent = '';
    } catch {
      if (task !== activity) return;
      turn.error = 'AskSorlo couldn’t complete this request.';
      persist();
      $('status').textContent = 'Try again with a smaller scope.';
    } finally {
      if (task === activity) {
        task = null;
        syncBusy();
        render(true);
      }
    }
  }

  $('form').addEventListener('submit', event => {
    event.preventDefault();
    if (task) return;
    const question = $('question').value.trim();
    if (!question) return;
    const broaden = /\b(?:search|check|look through)\s+(?:all(?:\s+the)?\s+files|every\s+file)(?:\s+again)?\b/i.test(question) && /\bagain\b/i.test(question);
    const scope = folder || attachments.length
      ? { folder, files: attachments, recursive: $('recursive').checked }
      : broaden && conversation.lastFolder ? conversation.lastFolder : { files: considering || [] };
    const filters = { mode: $('mode').value, from: $('from').value, to: $('to').value, types: $('types').value };
    if (filters.from && filters.to && filters.from > filters.to) { $('status').textContent = 'Choose an end date on or after the start date.'; return; }
    $('question').value = '';
    void run(question, { scope, filters, newScope: Boolean(folder || attachments.length || (broaden && conversation.lastFolder)) });
  });
  $('question').addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); $('form').requestSubmit(); }
  });
  $('folder').addEventListener('click', () => {
    folder = explorer.folder() || '';
    if (!folder) $('status').textContent = 'Open a folder in Sorlo first.';
    syncScope();
  });
  $('attach').addEventListener('click', () => {
    const merged = [...new Set([...attachments, ...currentSelection])];
    attachments = merged.slice(0, 300);
    if (merged.length > attachments.length) $('status').textContent = 'Up to 300 files can be attached per search.';
    syncScope();
  });
  $('use-reviewed').addEventListener('click', () => {
    if (!reviewing) return;
    reviewing.turn.selected = [...reviewing.selection];
    considering = reviewing.turn.selected;
    conversation.considering = considering;
    attachments = []; folder = '';
    persist();
    syncScope();
    review.close();
  });
  $('new').addEventListener('click', () => { newConversation(); $('question').focus(); });
  $('history').addEventListener('change', event => {
    const item = readHistory().find(chat => chat.id === event.target.value);
    if (item) newConversation(item);
  });
  $('save').addEventListener('click', () => { conversation.saved = !conversation.saved; persist(); });
  $('delete').addEventListener('click', () => {
    if (!window.confirm('Delete this AskSorlo conversation from this device?')) return;
    localStorage.removeItem(prefix + conversation.id);
    newConversation();
  });
  $('stop').addEventListener('click', () => {
    if (!task) return;
    const activity = task;
    task = null;
    void api.stop(activity.id).catch(() => {});
    if (!activity.turn.result) { activity.turn.error = 'Stopped.'; persist(); }
    $('status').textContent = 'Stopped.';
    syncBusy();
    render();
  });
  api.onProgress(({ id, count }) => {
    if (task?.id !== id) return;
    if (count % 5 === 0) $('status').textContent = 'Checking files locally… ' + count;
  });
  window.addEventListener('storage', event => { if (event.key?.startsWith(prefix)) historyMenu(); });
  window.addEventListener('focus', historyMenu);
  setInterval(historyMenu, 60_000);
  newConversation();
  return {
    selection(entries) {
      currentSelection = entries.filter(entry => !entry.isDirectory && !entry.isSymlink).map(entry => entry.path);
      $('attach').disabled = !currentSelection.length;
      $('attach').textContent = currentSelection.length ? 'Attach selection (' + currentSelection.length + ')' : 'Attach selection';
    }
  };
};
