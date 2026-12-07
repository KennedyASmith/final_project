'use strict';

window.mountAskSorlo = function mountAskSorlo(explorer) {
  const api = window.askSorlo;
  const $ = id => document.getElementById('ask-' + id);
  const log = $('log');
  const review = $('review');
  const prefix = 'sorlo.ask.chat.';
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
  let attachments = [];
  let allowedPaths = new Set();
  let task = null;
  let reviewing = null;
  let unlockPromptOpen = false;
  const pendingTurnReferences = new Map();
  let activeUndoIds = new Set();

  function isPathAllowed(item) {
    if (allowedPaths.has(item.path)) return true;
    return [...allowedPaths].some(root => item.path.startsWith(root.replace(/[\\/]+$/, '') + (root.includes('\\') ? '\\' : '/')));
  }

  function askUnlock(items) {
    const dialog = $('unlock-dialog');
    const list = $('unlock-list');
    list.replaceChildren(...items.map(item => make('li', (item.isDirectory ? 'Folder · ' : 'File · ') + item.path)));
    return new Promise(resolve => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue || 'cancel'), { once: true });
      $('unlock-temporary').onclick = () => dialog.close('temporary');
      $('unlock-permanent').onclick = () => dialog.close('permanent');
      $('unlock-cancel').onclick = () => dialog.close('cancel');
      dialog.returnValue = '';
      dialog.showModal();
      $('unlock-temporary').focus();
    });
  }

  function resolveToolRequest(request, decision) {
    $('tool-dialog').close();
    void api.toolDecision(request, decision).catch(error => { $('status').textContent = error.message || 'The file change request could not be approved.'; });
  }

  api.onToolRequest(payload => {
    const dialog = $('tool-dialog'), preview = payload?.preview;
    if (!payload?.id || !preview) return;
    $('tool-title').textContent = preview.action + '?';
    $('tool-description').textContent = payload.sessionAllowed
      ? 'Sorlo has permission to request this type of change in this chat. Review and approve this individual change.'
      : 'Sorlo wants to make this change. Review it before allowing it.';
    $('tool-path').textContent = preview.destination ? preview.path + ' → ' + preview.destination : preview.path;
    const diff = $('tool-diff'); diff.replaceChildren(); diff.hidden = false;
    const addPreview = (label, text, kind) => {
      diff.append(make('h3', label));
      const pre = make('pre', text, 'ask-tool-code' + (kind ? ' ' + kind : '')); diff.append(pre);
    };
    if (preview.oldText !== undefined) addPreview('Before', preview.oldText, 'ask-tool-before');
    if (preview.newText !== undefined) addPreview('Proposed content', preview.newText, 'ask-tool-after');
    if (preview.action === 'Move to Trash') diff.append(make('p', 'This moves one file to the system Trash. Sorlo cannot permanently delete files.'));
    if (preview.action === 'Move file') diff.append(make('p', 'Only this one file will be moved. Existing items will not be replaced.'));
    $('tool-once').hidden = Boolean(payload.sessionAllowed);
    $('tool-session').hidden = Boolean(payload.sessionAllowed);
    $('tool-apply').hidden = !payload.sessionAllowed;
    $('tool-session-note').textContent = payload.sessionAllowed
      ? 'Session permission is limited to this chat. You must still approve every file change.'
      : 'Allow for session remembers this tool permission for this chat only. You will still review and approve every change.';
    $('tool-once').onclick = () => resolveToolRequest(payload.id, 'once');
    $('tool-session').onclick = () => resolveToolRequest(payload.id, 'session');
    $('tool-apply').onclick = () => resolveToolRequest(payload.id, 'apply');
    $('tool-deny').onclick = () => resolveToolRequest(payload.id, 'deny');
    dialog.oncancel = event => { event.preventDefault(); resolveToolRequest(payload.id, 'deny'); };
    if (!dialog.open) dialog.showModal();
    (payload.sessionAllowed ? $('tool-apply') : $('tool-once')).focus();
  });

  function readHistory() {
    const found = [];
    try {
      for (const key of Object.keys(localStorage).filter(key => key.startsWith(prefix))) {
        const item = JSON.parse(localStorage.getItem(key));
        if (item?.id && Array.isArray(item.turns)) found.push(item);
      }
    } catch { $('status').textContent = 'Some local chat history could not be read.'; }
    return found.sort((a, b) => b.updated - a.updated);
  }

  const titleFor = item => (item.turns[0]?.question || 'New chat').replace(/\s+/g, ' ').slice(0, 52);

  function historyMenu() {
    const items = readHistory();
    const list = $('history-list');
    list.replaceChildren();
    for (const item of items) {
      const open = button(titleFor(item), () => newConversation(item));
      open.className = 'ask-history-item';
      open.setAttribute('role', 'listitem');
      if (item.id === conversation.id) open.setAttribute('aria-current', 'page');
      const time = make('small', new Date(item.updated).toLocaleString());
      open.append(time);
      list.append(open);
    }
    if (!items.length) list.append(make('p', 'Your auto-saved chats will appear here.', 'ask-history-empty'));
    $('title').textContent = $('history-view').hidden ? titleFor(conversation) : 'Your chats';
    $('title').title = $('history-view').hidden ? (conversation.turns[0]?.question || 'New chat') : 'Your chats';
    $('delete').disabled = !conversation.turns.length;
  }

  function persist() {
    if (!conversation.turns.length || !window.sorloSettings.get().saveChatHistory) return;
    conversation.updated = Date.now();
    try { localStorage.setItem(prefix + conversation.id, JSON.stringify(conversation)); }
    catch { $('status').textContent = 'Chat history could not be saved on this device.'; }
    historyMenu();
  }

  function newConversation(existing) {
    stopTask();
    if (review.open) review.close();
    conversation = existing || { id: crypto.randomUUID(), turns: [], updated: Date.now() };
    const history = conversation.turns.filter(turn => turn.answer).flatMap(turn => [
      { role: 'user', content: turn.question.slice(0, 6000) },
      { role: 'assistant', content: turn.answer.text.slice(0, 6000) }
    ]).slice(-12);
    const selectedConversation = conversation;
    activeUndoIds = new Set();
    session = api.session(conversation.id, { history }).then(ids => {
      if (conversation !== selectedConversation) return ids;
      activeUndoIds = new Set(ids || []);
      for (const turn of conversation.turns) for (const change of turn.changes || []) change.undoAvailable = activeUndoIds.has(change.id);
      render();
      return ids;
    });
    void session.catch(() => { $('status').textContent = 'This chat could not be started.'; });
    attachments = Array.isArray(conversation.attachments) ? conversation.attachments : [];
    $('question').value = '';
    $('status').textContent = '';
    syncScope();
    syncBusy();
    render();
    $('history-view').hidden = true;
    $('thread').hidden = false;
    historyMenu();
  }

  function syncBusy() {
    const send = $('send');
    const busy = Boolean(task);
    send.dataset.state = busy ? 'stop' : 'send';
    send.setAttribute('aria-label', busy ? 'Stop response' : 'Send message');
    send.title = busy ? 'Stop response' : 'Send message';
  }

  function syncScope() {
    conversation.attachments = attachments;
    persist();
    const scope = $('scope');
    scope.replaceChildren();
    scope.hidden = !attachments.length;
    if (attachments.length) {
      const unlock = button('Unlock all', () => { void setPathAccess(attachments.map(item => item.path), true); }); unlock.className = 'ask-access-batch'; scope.append(unlock);
      const lock = button('Lock all', () => { void setPathAccess(attachments.map(item => item.path), false); }); lock.className = 'ask-access-batch'; scope.append(lock);
    }
    for (const item of attachments) {
      const wrap = make('span', '', 'ask-attachment' + (isPathAllowed(item) ? ' is-unlocked' : ''));
      const access = button('', () => { void setPathAccess([item.path], !isPathAllowed(item)); });
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true');
      const shackle = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      shackle.setAttribute('d', isPathAllowed(item) ? 'M5 7V5a3 3 0 0 1 5.8-1' : 'M5 7V5a3 3 0 0 1 6 0v2');
      shackle.setAttribute('fill', 'none'); shackle.setAttribute('stroke', 'currentColor'); shackle.setAttribute('stroke-width', '1.7'); shackle.setAttribute('stroke-linecap', 'round');
      const body = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      body.setAttribute('x', '2.5'); body.setAttribute('y', '7'); body.setAttribute('width', '11'); body.setAttribute('height', '7.5'); body.setAttribute('rx', '1.6'); body.setAttribute('fill', 'currentColor');
      const keyhole = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      keyhole.setAttribute('cx', '8'); keyhole.setAttribute('cy', '10.5'); keyhole.setAttribute('r', '0.8'); keyhole.setAttribute('fill', 'var(--pane)');
      svg.append(shackle, body, keyhole); access.append(svg);
      access.className = 'ask-access-toggle';
      access.title = (isPathAllowed(item) ? 'Lock ' : 'Unlock ') + (item.isDirectory ? 'folder ' : 'file ') + item.path;
      access.setAttribute('aria-label', access.title); access.setAttribute('aria-pressed', String(isPathAllowed(item)));
      const label = make('span', (item.isDirectory ? 'Folder · ' : '') + names(item.path), 'ask-attachment-label');
      label.title = item.path;
      const remove = button('×', () => { attachments = attachments.filter(entry => entry.path !== item.path); syncScope(); });
      remove.className = 'ask-attachment-remove'; remove.setAttribute('aria-label', 'Remove ' + (item.isDirectory ? 'folder ' : 'file ') + item.path);
      wrap.append(access, label, remove); scope.append(wrap);
    }
  }

  async function setPathAccess(paths, allowed) {
    try {
      allowedPaths = new Set(await api.setAccess(paths, allowed)); syncScope();
      window.dispatchEvent(new CustomEvent('sorlo-access-change', { detail: { allowedPaths: [...allowedPaths] } }));
      return true;
    }
    catch (error) { $('status').textContent = error.message || 'Ask Sorlo access could not be updated.'; return false; }
  }
  window.addEventListener('sorlo-access-change', event => {
    allowedPaths = new Set(event.detail?.allowedPaths || []);
    syncScope();
  });

  function sourceButton(source, label = source.name) {
    const link = button(label, () => {
      if (review.open) review.close();
      if (source.isFolder) void explorer.openFolder(source.path).catch(error => { $('status').textContent = error.message; });
      else explorer.reveal(source.path);
    });
    link.className = 'ask-source';
    link.title = source.path;
    return link;
  }

  async function checkSources(links) {
    if (!window.sorloSettings.get().aiReadEnabled) return;
    for (let index = 0; index < links.length; index += 150) {
      if (!window.sorloSettings.get().aiReadEnabled) return;
      const batch = links.slice(index, index + 150);
      try {
        const results = await api.sourceStatus(batch.map(({ source }) => ({ path: source.path, isFolder: Boolean(source.isFolder) })));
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

  function searchedLocation(turn) {
    if (!turn.result) return '';
    const scope = turn.searchedScope || turn.input?.scope || {};
    const parts = [];
    if (scope.folder) parts.push(scope.folder + (scope.recursive ? ' and its subfolders' : ''));
    if (scope.folders?.length) parts.push(scope.folders.map(names).join(', ') + (scope.recursive ? ' and subfolders' : ' (direct contents)'));
    if (scope.files?.length) {
      const fileNames = scope.files.map(names);
      parts.push(fileNames.length <= 3 ? fileNames.join(', ') : fileNames.length + ' selected files');
    }
    return parts.length ? 'Context from ' + parts.join(' plus ') : '';
  }

  function cleanAnswer(value) {
    let text = String(value || '');
    if (/<(?:!doctype|html|head|body|div|p|span|h[1-6]|table|ul|ol|li)\b/i.test(text)) {
      const parsed = new DOMParser().parseFromString(text, 'text/html');
      text = parsed.body.textContent || parsed.documentElement.textContent || text;
    }
    return text.replace(/^\s*Context from [^\n]*\(direct contents\)\s*/i, '').trim();
  }

  async function copyAnswer(text, buttonNode) {
    try {
      await navigator.clipboard.writeText(text);
      buttonNode.textContent = 'Copied';
      setTimeout(() => { if (buttonNode.isConnected) buttonNode.textContent = 'Copy'; }, 1200);
    } catch {
      $('status').textContent = 'Clipboard access was blocked. Select the answer text and copy it with your keyboard.';
    }
  }

  function tableCells(line) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').replace(/\\\|/g, '|').split('|').map(cell => cell.trim());
  }

  function isTableSeparator(line) {
    const cells = tableCells(line);
    return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell));
  }

  function inlineMarkdown(node, value, sources = []) {
    const pattern = /\[([^\]]+)\]\(([^)]+)\)|(\[(\d+)\])|`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*\n]+)\*|_([^_\n]+)_/g;
    let cursor = 0, match;
    while ((match = pattern.exec(String(value || '')))) {
      node.append(document.createTextNode(String(value).slice(cursor, match.index)));
      if (match[3] !== undefined) {
        const source = sources.find(item => String(item.id) === match[4]);
        if (source) { const citation = sourceButton(source, match[3]); citation.classList.add('ask-inline-citation'); node.append(citation); }
        else node.append(document.createTextNode(match[3]));
      }
      else if (match[5] !== undefined) node.append(make('code', match[5]));
      else if (match[6] !== undefined || match[7] !== undefined) node.append(make('strong', match[6] ?? match[7]));
      else if (match[8] !== undefined) node.append(make('del', match[8]));
      else if (match[9] !== undefined || match[10] !== undefined) node.append(make('em', match[9] ?? match[10]));
      else {
        const link = make('a', match[1]);
        try {
          const url = new URL(match[2], window.location.href);
          if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) throw new Error('Unsupported link protocol');
          link.href = url.href; link.rel = 'noopener noreferrer';
          link.addEventListener('click', event => { event.preventDefault(); void api.openLink(url.href).catch(error => { $('status').textContent = error.message || 'This link could not be opened.'; }); });
        } catch { node.append(document.createTextNode(match[0])); cursor = pattern.lastIndex; continue; }
        node.append(link);
      }
      cursor = pattern.lastIndex;
    }
    node.append(document.createTextNode(String(value || '').slice(cursor)));
    return node;
  }

  function renderAnswer(text, sources = []) {
    const fragment = document.createDocumentFragment();
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    let index = 0;
    const tableStart = at => at + 1 < lines.length && lines[at].includes('|') && isTableSeparator(lines[at + 1]);
    const blockStart = at => /^\s*(#{1,6}\s|```|~~~|>\s?|([-*_])\2{2,}\s*$|[-+*]\s+|\d+[.)]\s+)/.test(lines[at]) || tableStart(at);
    while (index < lines.length) {
      if (!lines[index].trim()) { index++; continue; }
      if (/^\s*(```|~~~)/.test(lines[index])) {
        const fence = lines[index].trim().slice(0, 3), language = lines[index].trim().slice(3).trim();
        const pre = make('pre', '', 'ask-answer-code'); const code = document.createElement('code');
        if (/^[\w+-]{1,30}$/.test(language)) code.className = 'language-' + language;
        index++;
        const content = [];
        while (index < lines.length && !lines[index].trim().startsWith(fence)) content.push(lines[index++]);
        if (index < lines.length) index++;
        code.textContent = content.join('\n'); pre.append(code); fragment.append(pre); continue;
      }
      if (tableStart(index)) {
        const headers = tableCells(lines[index]);
        const alignments = tableCells(lines[index + 1]).map(cell => cell.startsWith(':') && cell.endsWith(':') ? 'center' : cell.endsWith(':') ? 'right' : 'left');
        const rows = [];
        index += 2;
        while (index < lines.length && lines[index].trim() && lines[index].includes('|')) rows.push(tableCells(lines[index++]));
        const wrap = make('div', '', 'ask-answer-table-wrap');
        const table = make('table', '', 'ask-answer-table');
        const thead = document.createElement('thead');
        const headerRow = document.createElement('tr');
        headers.forEach((value, column) => {
          const cell = inlineMarkdown(make('th'), value, sources); cell.scope = 'col'; cell.style.textAlign = alignments[column] || 'left'; headerRow.append(cell);
        });
        thead.append(headerRow); table.append(thead);
        const tbody = document.createElement('tbody');
        for (const values of rows) {
          const row = document.createElement('tr');
          headers.forEach((_, column) => {
            const cell = inlineMarkdown(make('td'), values[column] || '', sources); cell.style.textAlign = alignments[column] || 'left'; row.append(cell);
          });
          tbody.append(row);
        }
        table.append(tbody); wrap.append(table); fragment.append(wrap);
        continue;
      }
      const heading = lines[index].match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) { fragment.append(inlineMarkdown(make('h' + heading[1].length, '', 'ask-answer-heading'), heading[2], sources)); index++; continue; }
      if (/^\s*([-*_])\1{2,}\s*$/.test(lines[index])) { fragment.append(make('hr', '', 'ask-answer-rule')); index++; continue; }
      if (/^\s*>/.test(lines[index])) {
        const quote = [];
        while (index < lines.length && /^\s*>/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ''));
        const blockquote = make('blockquote', '', 'ask-answer-quote'); blockquote.append(renderAnswer(quote.join('\n'), sources)); fragment.append(blockquote); continue;
      }
      const listMatch = lines[index].match(/^\s*(?:([-+*])|(\d+)[.)])\s+(.+)$/);
      if (listMatch) {
        const ordered = Boolean(listMatch[2]); const list = document.createElement(ordered ? 'ol' : 'ul');
        if (ordered && Number(listMatch[2]) > 1) list.start = Number(listMatch[2]);
        while (index < lines.length) {
          const item = lines[index].match(/^\s*(?:([-+*])|(\d+)[.)])\s+(.+)$/);
          if (!item || Boolean(item[2]) !== ordered) break;
          list.append(inlineMarkdown(make('li'), item[3], sources)); index++;
        }
        fragment.append(list); continue;
      }
      const paragraph = [];
      while (index < lines.length && lines[index].trim() && (paragraph.length === 0 || !blockStart(index))) paragraph.push(lines[index++]);
      if (paragraph.length) fragment.append(inlineMarkdown(make('p'), paragraph.join('\n'), sources));
    }
    return fragment;
  }

  function renderChanges(turn) {
    const list = $('changes-list');
    list.replaceChildren();
    for (const change of turn.changes || []) {
      const card = make('section', '', 'ask-change-entry');
      card.append(make('h3', change.preview?.action || 'File change'), make('p', change.preview?.path || change.summary, 'ask-tool-path'));
      if (change.preview?.destination) card.append(make('p', 'Destination: ' + change.preview.destination, 'ask-tool-path'));
      if (change.preview?.oldText !== undefined || change.preview?.newText !== undefined) {
        const details = make('details', '', 'ask-change-detail');
        details.append(make('summary', 'View before and after'));
        const diff = make('div', '', 'ask-tool-diff');
        if (change.preview.oldText !== undefined) {
          const before = make('div', '', 'ask-change-side'); before.append(make('h4', 'Before'), make('pre', change.preview.oldText, 'ask-tool-code ask-tool-before')); diff.append(before);
        }
        if (change.preview.newText !== undefined) {
          const after = make('div', '', 'ask-change-side'); after.append(make('h4', change.preview.oldText !== undefined ? 'After' : 'Created content'), make('pre', change.preview.newText, 'ask-tool-code ask-tool-after')); diff.append(after);
        }
        details.append(diff); card.append(details);
      }
      if (change.undone) card.append(make('p', change.undoSummary || 'Change undone.', 'ask-change-status'));
      else if (change.undoAvailable && activeUndoIds.has(change.id)) {
        const undo = button('Undo change', async () => {
          undo.disabled = true;
          try {
            const result = await api.undoChange(change.id);
            activeUndoIds.delete(change.id); change.undoAvailable = false; change.undone = true; change.undoSummary = result.summary;
            renderChanges(turn); render();
          } catch (error) { change.undoError = error.message || 'This change could not be undone.'; renderChanges(turn); }
        });
        undo.className = 'ask-change-undo ask-primary'; card.append(undo);
      } else if (change.restoreHint) card.append(make('p', change.restoreHint, 'ask-change-status'));
      else if (change.undoable) card.append(make('p', 'Undo is available only while this app session is open.', 'ask-change-status'));
      list.append(card);
    }
    if (!list.childElementCount) list.append(make('p', 'No file changes were recorded for this message.'));
    const error = (turn.changes || []).find(change => change.undoError)?.undoError;
    if (error) list.append(make('p', error, 'ask-change-error'));
  }

  function showChanges(turn) {
    renderChanges(turn);
    $('changes-dialog').showModal();
  }

  function render(scroll = false) {
    const links = [];
    log.replaceChildren();
    if (!conversation.turns.length) {
      log.append(make('p', 'Attach selected files and folders with +, then ask Sorlo to explain, summarize, or compare them.', 'ask-welcome'));
    }
    for (const turn of conversation.turns) {
      log.append(make('p', turn.question, 'ask-message ask-user'));
      for (const answer of [turn.answer, turn.hosted].filter(Boolean)) {
        const block = make('article', '', 'ask-message ask-answer');
        const text = cleanAnswer(answer.text);
        const head = make('div', '', 'ask-answer-head');
        head.append(make('h3', answer.label));
        const copy = button('Copy', () => { void copyAnswer(text, copy); }); copy.className = 'ask-copy-answer';
        copy.setAttribute('aria-label', 'Copy Sorlo response'); head.append(copy);
        block.append(head, renderAnswer(text, answer.sources || []));
        block.append(contextReport(turn, answer, links));
        log.append(block);
      }
      if (turn.error) log.append(make('p', turn.error, 'ask-message'));
      if (turn.appliedActions?.length && (turn.error || (!turn.answer && !turn.hosted))) log.append(make('p', 'Approved change(s) completed: ' + turn.appliedActions.join('; '), 'ask-tool-completed'));
      if (turn.changes?.length) {
        const viewChanges = button('View changes · ' + turn.changes.length, () => showChanges(turn));
        viewChanges.className = 'ask-view-changes'; log.append(viewChanges);
      }
      if (task?.turn === turn && !turn.answer) {
        const writing = make('p', 'Sorlo is writing…', 'ask-message ask-answer-writing');
        writing.setAttribute('role', 'status'); writing.setAttribute('aria-live', 'polite'); log.append(writing);
      }
      if (turn.result) {
        if (!turn.answer && !turn.hosted) {
          const actions = make('div', '', 'ask-actions ask-summary');
          const { matches, checked, unchecked } = turn.result;
          actions.append(make('p', matches.length + ' items included · ' + checked.length + ' checked' + (unchecked.length ? ' · ' + unchecked.length + ' skipped or partly readable' : '')));
          actions.append(button('Review context', () => openReview(turn)));
          log.append(actions);
        }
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

  function folderListing(excerpt) {
    const listing = make('div', '', 'ask-folder-listing');
    const text = String(excerpt.text || '');
    const rows = text.split('\n').filter(line => /^(Folder|File)\t/.test(line));
    listing.append(make('p', 'Names, paths, and sizes only. Folder listings do not include file contents.', 'ask-report-note'));
    if (!rows.length) { listing.append(highlight(excerpt)); return listing; }
    const items = make('ul', '', 'ask-folder-listing-items');
    for (const row of rows) {
      const [kind, path, ...sizeParts] = row.split('\t');
      const item = make('li', '', 'ask-folder-listing-item');
      item.append(make('span', kind, 'ask-report-kind'), make('span', path, 'ask-report-path'));
      if (sizeParts.length) item.append(make('small', sizeParts.join(' '), 'ask-report-size'));
      items.append(item);
    }
    listing.append(items);
    if (text.includes('more entries omitted')) listing.append(make('small', 'Some additional entries were left out of the report.', 'ask-report-note'));
    return listing;
  }

  function contextReport(turn, answer, links) {
    const { matches = [], checked = [], unchecked = [], limited = false } = turn.result || {};
    const summaryText = [matches.length + (matches.length === 1 ? ' item included' : ' items included'), unchecked.length ? unchecked.length + (unchecked.length === 1 ? ' item could not be read' : ' items could not be read') : '', limited ? 'some context omitted' : ''].filter(Boolean).join(' · ');
    const details = make('details', '', 'ask-context-report');
    details.append(make('summary', 'What Sorlo looked at · ' + summaryText));
    const body = make('div', '', 'ask-context-report-body');
    const location = searchedLocation(turn).replace(/^Context from /, 'Question context: ');
    if (location) body.append(make('p', location, 'ask-report-scope'));
    body.append(make('p', 'This report shows which items Sorlo could inspect. File contents are included only when readable.', 'ask-report-note'));
    const approvedFolders = [...new Set([...(turn.input?.scope?.folder ? [turn.input.scope.folder] : []), ...(turn.input?.scope?.folders || [])])];
    if (approvedFolders.length) {
      const folderLinks = make('div', '', 'ask-folder-links');
      for (const folder of approvedFolders) {
        const open = button('Open ' + names(folder), async () => {
          try { await explorer.openFolder(folder); }
          catch (error) { $('status').textContent = error.message || 'This folder could not be opened.'; }
        });
        open.className = 'ask-source ask-folder-link'; open.title = folder;
        folderLinks.append(open);
      }
      body.append(folderLinks);
    }
    for (const source of answer.sources || []) {
      const line = make('div', '', 'ask-citation');
      const link = sourceButton(source, '[' + source.id + '] ' + source.name);
      line.append(link);
      const excerpt = source.excerpts?.[0];
      if (excerpt) line.append(make('span', excerptLocation(excerpt)), source.isFolder ? folderListing(excerpt) : highlight(excerpt));
      links.push({ link, source });
      body.append(line);
    }
    if (answer.omitted) body.append(make('small', answer.omitted + ' additional files were outside this answer’s excerpt limit.', 'ask-report-note'));
    body.append(make('p', checked.length + ' checked' + (unchecked.length ? ' · ' + unchecked.length + ' skipped or partly readable' : '') + (limited ? ' · context limit reached' : ''), 'ask-report-status'));
    body.append(button('Review context', () => openReview(turn)));
    details.append(body);
    return details;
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
    if (limited) body.append(make('p', 'Some content was omitted or truncated. Attach fewer files to include more detail.'));
    for (const match of matches) {
      const row = make('div', '', 'ask-review-row');
      const header = make('div', '', 'ask-actions');
      const check = make('input');
      check.type = 'checkbox';
      check.checked = selection.has(match.path);
      check.setAttribute('aria-label', 'Select ' + match.name);
      check.addEventListener('change', () => { if (check.checked) selection.add(match.path); else selection.delete(match.path); update(); });
      const cue = make('span', match.confidence ? '●' : '◇', match.confidence ? 'ask-strong' : 'ask-uncertain');
      cue.title = match.confidence ? 'Included context' : 'Review suggested';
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
    if (!body.childElementCount) body.append(make('p', 'No readable file content was included.'));
    update();
    review.showModal();
    void checkSources(links);
  }

  async function run(question, input) {
    if (task) return;
    const temporaryAccess = Boolean(input.temporaryAccess);
    const requestInput = { scope: input.scope };
    const id = crypto.randomUUID();
    const turn = { question, input: requestInput, requestId: id };
    const activity = { id, turn };
    const current = conversation;
    pendingTurnReferences.set(id, { turn, conversation: current });
    conversation.turns.push(turn);
    persist();
    task = activity;
    syncBusy();
    render(true);
    $('status').textContent = 'Preparing file context locally…';
    try {
      await session;
      if (task !== activity) return;
      const access = window.sorloSettings.get();
      const hasFileTools = access.aiCreateEnabled || access.aiEditEnabled || access.aiMoveEnabled || access.aiDeleteEnabled;
      if (!access.aiReadEnabled && !hasFileTools && (input.scope.files?.length || input.scope.folders?.length)) throw new Error('File reading is off. Enable Read files for chat in Chat settings to use your attachments.');
      const response = await api.run({ conversation: current.id, id, question, ...requestInput, temporaryAccess, model: access.aiModel, modelName: access[access.aiModel === 'ollama' ? 'aiOllamaModelName' : access.aiModel === 'claude' ? 'aiClaudeModelName' : access.aiModel === 'chatgpt' ? 'aiChatGPTModelName' : 'aiModelName'], permissions: { read: access.aiReadEnabled, create: access.aiCreateEnabled, edit: access.aiEditEnabled, move: access.aiMoveEnabled, delete: access.aiDeleteEnabled } });
      if (task !== activity) return;
      turn.searchedScope = response.searchedScope;
      turn.result = response.result;
      if (access.aiReadEnabled && !response.result.matches.length && !hasFileTools && (input.scope.files?.length || input.scope.folders?.length)) {
        await api.stop(id);
        const failures = response.result.unchecked;
        turn.error = failures.length
          ? 'Could not read the attached items: ' + failures.slice(0, 4).map(item => item.name + ' — ' + item.reason).join('; ')
          : 'The attached items contain no readable file content. If your files are in subfolders, enable Include subfolders in Chat settings.';
      } else {
        $('status').textContent = 'Waiting for ' + response.review.provider + '…';
        turn.answer = await api.send(id, response.review.token);
        turn.answer.text = cleanAnswer(turn.answer.text);
        if (task !== activity) return;
      }
      persist();
      $('status').textContent = '';
    } catch (error) {
      if (task !== activity) return;
      void api.stop(id).catch(() => {});
      turn.error = error.message || 'AskSorlo couldn’t complete this request.';
      persist();
      $('status').textContent = 'Check Settings or try again.';
    } finally {
      if (task === activity) {
        task = null;
        syncBusy();
        render(true);
      }
      setTimeout(() => pendingTurnReferences.delete(id), 120000);
    }
  }

  $('form').addEventListener('submit', event => {
    event.preventDefault();
    if (task) { stopTask(); return; }
    const question = $('question').value.trim();
    if (!question || unlockPromptOpen) return;
    const scope = { files: attachments.filter(item => !item.isDirectory).map(item => item.path), folders: attachments.filter(item => item.isDirectory).map(item => item.path), recursive: $('recursive').checked };
    void (async () => {
      const pending = attachments.filter(item => !isPathAllowed(item));
      let temporaryAccess = false;
      if (pending.length) {
        unlockPromptOpen = true;
        const choice = await askUnlock(pending);
        unlockPromptOpen = false;
        if (choice === 'cancel') return;
        if (choice === 'permanent' && !await setPathAccess(pending.map(item => item.path), true)) return;
        else temporaryAccess = true;
      }
      $('question').value = '';
      $('question').style.height = '';
      void run(question, { scope, temporaryAccess });
    })();
  });
  $('question').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); $('form').requestSubmit(); }
  });
  $('question').addEventListener('input', event => {
    event.currentTarget.style.height = '';
    event.currentTarget.style.height = Math.min(event.currentTarget.scrollHeight, 132) + 'px';
  });
  $('add').addEventListener('click', () => {
    const previousCount = attachments.length;
    const merged = [...new Map([...attachments, ...currentSelection].map(item => [item.path, item])).values()];
    attachments = merged.slice(0, 300);
    const added = attachments.length - previousCount;
    $('status').textContent = merged.length > attachments.length ? 'Up to 300 files and folders can be attached to this chat.' : added ? 'Attached ' + added + (added === 1 ? ' item.' : ' items.') : 'The selected items are already attached.';
    if (!window.sorloSettings.get().aiReadEnabled) $('status').textContent += ' Enable Read files in Chat settings to use them.';
    syncScope(); $('question').focus();
  });
  $('use-reviewed').addEventListener('click', () => {
    if (!reviewing) return;
    reviewing.turn.selected = [...reviewing.selection];
    attachments = reviewing.turn.selected.map(path => ({ path, isDirectory: false }));
    persist();
    syncScope();
    review.close();
  });
  function closeChatSettings(restoreFocus = false) {
    $('settings-panel').hidden = true; $('settings').setAttribute('aria-expanded', 'false');
    if (restoreFocus) $('settings').focus();
  }
  $('settings').addEventListener('click', () => {
    const open = $('settings-panel').hidden; $('settings-panel').hidden = !open; $('settings').setAttribute('aria-expanded', String(open));
    if (open) $('model').focus();
  });
  $('settings-close').addEventListener('click', () => closeChatSettings(true));
  $('settings-panel').addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.matches('input, select')) { event.preventDefault(); event.stopPropagation(); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeChatSettings(true); }
  });
  const chatPermissions = { read: 'aiReadEnabled', create: 'aiCreateEnabled', edit: 'aiEditEnabled', move: 'aiMoveEnabled', 'delete-files': 'aiDeleteEnabled' };
  for (const [id, key] of Object.entries({ ...chatPermissions, model: 'aiModel' })) $(id).addEventListener('change', () => {
    try { window.sorloSettings.update({ [key]: id === 'model' ? $(id).value : $(id).checked }); }
    catch (error) { $('status').textContent = error.message; $(id)[id === 'model' ? 'value' : 'checked'] = window.sorloSettings.get()[key]; }
  });
  $('new').addEventListener('click', () => { newConversation(); $('question').focus(); });
  $('back').addEventListener('click', () => {
    $('thread').hidden = true;
    $('history-view').hidden = false;
    historyMenu();
  });
  $('delete').addEventListener('click', () => {
    if (!window.confirm('Delete this AskSorlo conversation from this device?')) return;
    localStorage.removeItem(prefix + conversation.id);
    newConversation();
  });
  function stopTask() {
    if (!task) return;
    const activity = task;
    task = null;
    if ($('tool-dialog').open) $('tool-dialog').close();
    void api.stop(activity.id).catch(() => {});
    activity.turn.error = 'Stopped.'; persist();
    $('status').textContent = 'Stopped.';
    syncBusy();
    render();
  }
  api.onProgress(({ id, count }) => {
    if (task?.id !== id) return;
    if (count % 5 === 0) $('status').textContent = 'Checking files locally… ' + count;
  });
  api.onToolComplete(({ id, change }) => {
    const reference = pendingTurnReferences.get(id);
    if (!reference || !change?.id || typeof change.summary !== 'string') return;
    (reference.turn.appliedActions ||= []).push(change.summary);
    (reference.turn.changes ||= []).push(change);
    if (change.undoable) { change.undoAvailable = true; activeUndoIds.add(change.id); }
    if (reference.conversation === conversation) persist();
    else if (window.sorloSettings.get().saveChatHistory) {
      reference.conversation.updated = Date.now();
      try { localStorage.setItem(prefix + reference.conversation.id, JSON.stringify(reference.conversation)); historyMenu(); }
      catch { /* The action summary still remains in the in-memory conversation. */ }
    }
    if (!task || task.id !== id) render();
  });
  window.addEventListener('storage', event => { if (event.key?.startsWith(prefix)) historyMenu(); });
  window.addEventListener('focus', historyMenu);
  document.addEventListener('pointerdown', event => {
    if (!$('settings-panel').hidden && !event.target.closest('.ask-settings-wrap')) closeChatSettings();
  });
  let searchDefaults = window.sorloSettings.get();
  function applySearchDefaults(value, previous) {
    if (!previous || value.aiRecursive !== previous.aiRecursive) $('recursive').checked = value.aiRecursive;
  }
  applySearchDefaults(searchDefaults);
  for (const [id, key] of Object.entries(chatPermissions)) $(id).checked = searchDefaults[key];
  $('model').value = searchDefaults.aiModel;
  window.addEventListener('sorlo-settings-change', event => {
    const revokedToolPermission = ['aiCreateEnabled', 'aiEditEnabled', 'aiMoveEnabled', 'aiDeleteEnabled'].some(key => searchDefaults[key] && !event.detail[key]);
    if (task && (revokedToolPermission || ['aiModel', 'aiModelName', 'aiClaudeModelName', 'aiChatGPTModelName', 'aiOllamaModelName'].some(key => event.detail[key] !== searchDefaults[key]))) stopTask();
    applySearchDefaults(event.detail, searchDefaults); searchDefaults = event.detail;
    for (const [id, key] of Object.entries(chatPermissions)) $(id).checked = event.detail[key];
    $('model').value = event.detail.aiModel;
    if (!event.detail.aiReadEnabled && task) stopTask();
  });
  setInterval(historyMenu, 60_000);
  void api.accessList().then(paths => { allowedPaths = new Set(paths); syncScope(); }).catch(error => { $('status').textContent = error.message || 'Ask Sorlo access settings could not be loaded.'; });
  newConversation();
  return {
    selection(entries) {
      currentSelection = entries.filter(entry => !entry.isSymlink && !entry.error).map(entry => ({ path: entry.path, isDirectory: Boolean(entry.isDirectory) }));
      $('add').disabled = !currentSelection.length;
      const label = currentSelection.length ? 'Attach ' + currentSelection.length + ' selected ' + (currentSelection.length === 1 ? 'item' : 'items') : 'Select files or folders in the explorer to attach';
      $('add').title = label; $('add').setAttribute('aria-label', label);
      syncScope();
    }
  };
};
