(() => {
  'use strict';

  const api = window.filemeadow;
  const prefs = window.sorloSettings;
  function savePreferences(patch) { try { prefs.update(patch); } catch { ui.status.textContent = "Settings could not be saved on this device."; } }
  const $ = (id) => document.getElementById(id);
  const paneMode = new URLSearchParams(location.search).get('pane') === '1';
  const explicitLaunchPath = new URLSearchParams(location.search).get('path');
  function readPreference(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function savePreference(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  }
  const sidebarKey = 'sorlo.sidebar';
  let sidebarPreferences = readPreference(sidebarKey, {});
  let displayedPlaces = [];
  const folderViewsKey = 'sorlo.folder-views';
  const workspaceKey = 'sorlo.workspace';
  const workspaceRestoreKey = 'sorlo.restore-workspace';
  let workspaceReady = false;
  let pendingPaneTabs = null;
  const paneWorkspaces = new WeakMap();
  const columns = ['modified', 'kind', 'size'];

  const systemLight = window.matchMedia('(prefers-color-scheme: light)');

  const explorerClock = $('explorer-clock');
  let clockTimer;
  function updateExplorerClock() {
    clearTimeout(clockTimer);
    const now = new Date();
    explorerClock.dateTime = now.toISOString();
    explorerClock.textContent = now.toLocaleString(undefined, {
      month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit'
    });
    clockTimer = setTimeout(updateExplorerClock, 60000 - (now.getTime() % 60000));
  }
  if (paneMode) explorerClock.hidden = true;
  else {
    updateExplorerClock();
    window.addEventListener('focus', updateExplorerClock);
  }

  function bindAppearanceToggle(input, key, defaultOn = true) {
    function update(value) {
      input.checked = value === 'on' || (value !== 'off' && defaultOn);
      document.documentElement.toggleAttribute(`data-hide-${key}`, !input.checked);
      scheduleRender();
    }

    const storageKey = `sorlo.${key}`;
    let saved;
    try { saved = localStorage.getItem(storageKey); } catch { /* Use the default. */ }
    update(saved);
    input.addEventListener('change', () => {
      const value = input.checked ? 'on' : 'off';
      update(value);
      try { localStorage.setItem(storageKey, value); } catch { /* Keep the preference for this window. */ }
    });
    window.addEventListener('storage', event => {
      if (event.key === storageKey) update(event.newValue);
    });
  }

  function bindAppearanceSelect(select, key, fallback, apply) {
    function update(preference) {
      const optionExists = [...select.options].some(option => option.value === preference);
      select.value = optionExists ? preference : fallback;
      apply(select.value);
    }

    try { update(localStorage.getItem(key)); }
    catch { update(fallback); }
    select.addEventListener('change', () => {
      update(select.value);
      try { localStorage.setItem(key, select.value); } catch { /* Keep the preference for this window. */ }
    });
    window.addEventListener('storage', event => {
      if (event.key === key) update(event.newValue);
    });
  }

  function applyTheme(preference) {
    document.documentElement.dataset.theme = preference === 'system'
      ? (systemLight.matches ? 'cloud' : 'dark')
      : preference;
  }

  const themeSelect = $('theme-select');
  bindAppearanceSelect(themeSelect, 'sorlo.theme', 'dark', applyTheme);
  systemLight.addEventListener('change', () => applyTheme(themeSelect.value));
  bindAppearanceSelect($('font-select'), 'sorlo.font', 'default', preference => {
    document.documentElement.dataset.font = preference;
  });
  bindAppearanceSelect($('contrast-select'), 'sorlo.contrast', 'standard', preference => {
    document.documentElement.dataset.contrast = preference;
  });
  let folderDetailsTimer;
  const folderIconPrefix = 'sorlo.folderIcon:';
  const folderSymbols = { folder: 'Folder', documents: 'Document', pictures: 'Picture', music: 'Music', archive: 'Archive' };
  const folderColors = { default: 'Default', blue: 'Blue', green: 'Green', pink: 'Pink', purple: 'Purple' };
  const paneId = new URLSearchParams(location.search).get('paneId') || 'root';
  let chat;
  const paneChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('morrow-pane-session') : null;
  const favoritesChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('sorlo-favorites') : null;
  if (paneMode) document.documentElement.dataset.pane = 'true';
  const ui = {
    main: document.querySelector('.main'), primaryBrowser: $('primary-browser'), places: $('places'), tabs: $('tabs'), title: $('folder-title'), subtitle: $('folder-subtitle'),
    navigationBar: document.querySelector('.toolbar'), searchWrap: $('folder-search'), searchToggle: $('search-toggle'), closeSearch: $('close-folder-search'),
    path: $('path-input'), pathForm: $('path-form'), pathDisplay: $('path-display'), filter: $('filter-input'), searchContents: $('search-contents'), clearSearch: $('clear-search'), toggleFilters: $('toggle-filters'), filterPanel: $('filter-panel'), filterFrom: $('filter-from'), filterTo: $('filter-to'), filterKind: $('filter-kind'), applyFilters: $('apply-filters'), clearFilters: $('clear-filters'), viewport: $('file-viewport'),
    spacer: $('file-spacer'), rows: $('visible-rows'), empty: $('empty-state'),
    status: $('status-text'), count: $('item-count'), details: $('details-content'),
    assistantSelection: $('assistant-selection'), selectionLabel: $('selection-label'),
    assistantView: $('assistant-view'), assistantFooter: $('assistant-footer'), assistantNote: $('assistant-note'), saveNote: $('save-note'), generateSummary: $('generate-summary'), assistantSummary: $('assistant-summary'), filePreview: $('file-preview'),
    fileDetailsView: $('file-details-view'), assistantTab: $('assistant-tab'), fileDetailsTab: $('file-details-tab'),
    back: $('back'), forward: $('forward'), up: $('up'),
     workspace: document.querySelector('.workspace'),
    newFolder: $('new-folder'), commandCopy: $('command-copy'), commandPaste: $('command-paste'), commandRename: $('command-rename'), commandSort: $('command-sort'), commandLayout: $('command-layout'), commandRefresh: $('command-refresh'), commandDetails: $('command-details'), sortMenu: $('sort-command-menu'), toggleSplit: $('toggle-split'), secondaryBrowser: $('secondary-browser'), secondaryTabs: $('secondary-tabs'), secondaryNewTab: $('secondary-new-tab'), secondaryTitle: $('secondary-title'), secondarySubtitle: $('secondary-subtitle'), secondaryPath: $('secondary-path'), secondaryFiles: $('secondary-files'), secondaryEmpty: $('secondary-empty'), secondaryStatus: $('secondary-status'), secondaryCount: $('secondary-count'), secondaryClose: $('secondary-close'), dockOverlay: $('pane-dock-overlay'),
    contextMenu: $('file-context-menu'), contextSearch: $('context-menu-search'), contextEmpty: $('context-menu-empty'), revealLabel: $('reveal-label'),
    favoriteLabel: $('favorite-label'), reviewStorage: $('review-storage'), storageModal: $('storage-modal'), storageSummary: $('storage-summary'), storageResults: $('storage-results'), closeStorage: $('close-storage'), tooltip: $('sorlo-tooltip'),
    folderMenu: $('folder-context-menu'), layoutMenu: $('layout-context-menu'), zipMenu: $('zip-context-menu'), tabMenu: $('tab-context-menu'), dragDestination: $('drag-destination-tooltip'), paneResizer: $('pane-resizer'), navigationModal: $('navigation-modal'), navigationInput: $('navigation-input'), navigationResults: $('navigation-results'), navigationError: $('navigation-error'), renameModal: $('rename-modal'), renameInput: $('rename-input'), renameError: $('rename-error'), renameConfirm: $('rename-confirm'), renameCancel: $('rename-cancel')
  };
  if (paneMode) { ui.workspace.classList.add('details-hidden'); ui.commandDetails.setAttribute('aria-expanded', 'false'); }
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const ROW_HEIGHT = 38;
  const displayFontIncrease = { default: 0, large: 2, 'extra-large': 4 };
  function fontSizeIncrease() { return displayFontIncrease[document.documentElement.dataset.fontSize] || 0; }
  function rowHeight() { return (state.layoutDensity === 'compact' ? 30 : ROW_HEIGHT) + 2 * fontSizeIncrease(); }
  const OVERSCAN = 8;
  const state = {
    home: '', currentPath: '', separator: '/', entries: [], visible: [],
    history: [], historyIndex: -1, selectedPath: null, selectedPaths: [], selectionAnchorPath: null, activeIndex: -1,
    sortKey: prefs.get().sortKey, sortDir: prefs.get().sortDirection === 'descending' ? -1 : 1, loading: false, scanCancel: null,
    watchCancel: null, generation: 0, renderFrame: 0, sortTimer: 0,
    watchTimer: 0, total: null, truncated: false, error: '', watchError: '',
    tabs: [], activeTabId: null, nextTabId: 1, pendingScrollTop: 0, dragEntries: [], draggedPrimary: null, dragGhost: null, dragGhostTimer: null, dragPickupComplete: false, lastDragPoint: null, pointerPoint: null, nativeDragShim: null, tabDropIndex: null,
    draggedTabId: null, tabDragIndex: null, tabDragDropped: false, tabDragMetrics: [], tabDragLastPoint: null,
    tabHoverTimer: null, tabHoverId: null,
    contextEntry: null, contextKeyboard: false, suppressTabClickUntil: 0,
    pointerCandidate: null, internalDragActive: false, internalDrop: null, dragSourceRow: null, suppressRowClickUntil: 0,
    lastPointerClickPath: null, lastPointerClickAt: 0, suppressDblClickUntil: 0,
    closedTabs: [], recentFolders: [], navigationMode: 'folder', navigationChoices: [], navigationIndex: -1, navigationRequest: 0, navigationReturnFocus: null,
    contextTabId: null, paneResize: null, layoutDensity: 'comfortable', layoutMode: 'comfortable-list', navigationBasePath: '', navigationDisclosure: null, pendingSelectionPath: null, systemIcons: new Map(), imageThumbnails: new Map(), videoThumbnails: new Map(), clipboardEntries: [], renameEntry: null, newFolderPath: null, renameReturnFocus: null, submenuCloseTimer: null, storageExpanded: true,
    splitOpen: false, secondary: { tabs: [], activeId: null, nextId: 1, entries: [], selectedPaths: [], loading: false, error: '', scanCancel: null }, dockedPanes: [], nextDockPaneId: 1, contextDockTab: null,
    filters: { from: '', to: '', kind: '', content: '' }, searchContents: false, contentMatches: new Map(), contentSearchId: 0, contentSearchTimer: 0, folderSearch: null, searchPending: false, searchError: '', folderSearchId: 0, folderSearchTimer: 0,
    favorites: new Set(), favoriteDetails: new Map(), favoriteDetailsRequest: 0, askAllowed: new Set(), askAccessRequest: 0, interactions: {}, notes: {}, treeChildren: new Map(), treeExpanded: new Set(), treeLoading: new Set(), storagePaths: new Set(), previewId: 0, summaryId: 0, summaryPending: false, assistantEntry: null
  };

  function escapeSafeText(node, value) { node.textContent = value == null ? '' : String(value); }
  function setAccessIcon(button, unlocked) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true');
    const shackle = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    shackle.setAttribute('d', unlocked ? 'M5 7V5a3 3 0 0 1 5.8-1' : 'M5 7V5a3 3 0 0 1 6 0v2');
    shackle.setAttribute('fill', 'none'); shackle.setAttribute('stroke', 'currentColor'); shackle.setAttribute('stroke-width', '1.7'); shackle.setAttribute('stroke-linecap', 'round');
    const body = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    body.setAttribute('x', '2.5'); body.setAttribute('y', '7'); body.setAttribute('width', '11'); body.setAttribute('height', '7.5'); body.setAttribute('rx', '1.6');
    body.setAttribute('fill', 'currentColor');
    const keyhole = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    keyhole.setAttribute('cx', '8'); keyhole.setAttribute('cy', '10.5'); keyhole.setAttribute('r', '0.8'); keyhole.setAttribute('fill', 'var(--main)');
    svg.append(shackle, body, keyhole); button.replaceChildren(svg);
  }
  function basename(path) {
    if (!path) return 'Files';
    const cleaned = path.replace(/[\\/]+$/, '');
    const parts = cleaned.split(/[\\/]/);
    return parts[parts.length - 1] || path;
  }
  function parentPath(path) {
    if (!path) return null;
    const clean = path.replace(/[\\/]+$/, '');
    if (/^[A-Za-z]:$/.test(clean)) return null;
    if (/^\\\\[^\\]+\\[^\\]+$/.test(clean)) return null;
    const index = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
    if (index < 0) return null;
    if (index === 0) return '/';
    if (/^[A-Za-z]:$/.test(clean.slice(0, index))) return `${clean.slice(0, index)}\\`;
    const parent = clean.slice(0, index);
    return parent && parent !== clean ? parent : null;
  }
  function formatSize(size) {
    if (!Number.isFinite(Number(size)) || size == null) return '—';
    let value = Number(size);
    if (value < 1024) return `${value} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let unit = -1;
    do { value /= 1024; unit++; } while (value >= 1024 && unit < units.length - 1);
    return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
  }
  function formatStorage(size) {
    if (!Number.isFinite(Number(size)) || size == null) return 'Storage information unavailable';
    const value = Number(size);
    const units = ['B', 'GB', 'TB', 'PB'];
    if (value < 1024 * 1024 * 1024) return `${Math.round(value / (1024 * 1024))} MB`;
    let unit = 1, amount = value / (1024 * 1024 * 1024);
    while (amount >= 1024 && unit < units.length - 1) { amount /= 1024; unit++; }
    return `${amount < 10 ? amount.toFixed(1) : Math.round(amount)} ${units[unit]}`;
  }
  function formatDate(value) {
    if (value == null) return '—';
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
  }
  function secondaryTab() { return state.secondary.tabs.find(tab => tab.id === state.secondary.activeId) || null; }
  function renderSecondaryTabs() {
    ui.secondaryTabs.replaceChildren();
    for (const tab of state.secondary.tabs) {
      const button = document.createElement('button'); button.type = 'button'; button.className = `secondary-tab${tab.id === state.secondary.activeId ? ' active' : ''}`; button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(tab.id === state.secondary.activeId)); button.textContent = basename(tab.path); button.title = tab.path;
      button.addEventListener('click', () => switchSecondaryTab(tab.id)); ui.secondaryTabs.append(button);
    }
  }
  function renderSecondaryEntries() {
    const secondary = state.secondary; const tab = secondaryTab();
    ui.secondaryFiles.replaceChildren();
    ui.secondaryEmpty.hidden = true;
    if (!tab || secondary.loading || secondary.error || !secondary.entries.length) {
      ui.secondaryEmpty.hidden = false; ui.secondaryEmpty.textContent = secondary.error ? `Cannot open this folder: ${secondary.error}` : secondary.loading ? 'Loading files…' : 'This folder is empty.'; ui.secondaryFiles.append(ui.secondaryEmpty);
    } else {
      const fragment = document.createDocumentFragment();
      for (const entry of secondary.entries.slice().sort(compare)) {
        const row = document.createElement('button'); row.type = 'button'; row.className = 'secondary-row'; row.setAttribute('role', 'option'); row.title = entry.path;
        const icon = document.createElement('span'); icon.className = `file-icon ${iconOf(entry)}`; icon.setAttribute('aria-hidden', 'true'); setEntryIcon(icon, entry);
        const name = document.createElement('span'); name.className = 'secondary-row-name'; name.textContent = entry.name;
        const meta = document.createElement('span'); meta.className = 'secondary-row-meta'; meta.textContent = entry.isDirectory ? 'Folder' : formatSize(entry.size);
        row.classList.toggle('selected', secondary.selectedPaths.includes(entry.path)); row.append(icon, name, meta); row.addEventListener('click', event => { secondary.selectedPaths = event.ctrlKey || event.metaKey ? (secondary.selectedPaths.includes(entry.path) ? secondary.selectedPaths.filter(item => item !== entry.path) : [...secondary.selectedPaths, entry.path]) : [entry.path]; renderSecondaryEntries(); }); row.addEventListener('dblclick', () => { if (entry.isDirectory && !entry.isSymlink) navigateSecondary(entry.path); }); fragment.append(row);
      }
      ui.secondaryFiles.append(fragment);
    }
    ui.secondaryTitle.textContent = tab ? basename(tab.path) : 'Folder'; ui.secondarySubtitle.textContent = secondary.loading ? 'Loading…' : `${secondary.entries.length.toLocaleString()} item${secondary.entries.length === 1 ? '' : 's'}`; ui.secondaryPath.textContent = tab?.path || ''; ui.secondaryPath.title = tab?.path || '';
    ui.secondaryStatus.textContent = secondary.error ? `Error: ${secondary.error}` : secondary.loading ? 'Loading…' : 'Ready'; ui.secondaryCount.textContent = `${secondary.entries.length.toLocaleString()} items`;
  }
  function scanSecondary(path) {
    const secondary = state.secondary; if (typeof secondary.scanCancel === 'function') secondary.scanCancel(); secondary.entries = []; secondary.error = ''; secondary.loading = true; renderSecondaryEntries();
    secondary.selectedPaths = []; secondary.scanCancel = api.scan(path, event => {
      if (!state.splitOpen || secondaryTab()?.path !== path) return;
      if (event.type === 'chunk') { secondary.entries.push(...(event.entries || [])); renderSecondaryEntries(); }
      else if (event.type === 'end') { secondary.loading = false; renderSecondaryEntries(); }
      else if (event.type === 'error') { secondary.loading = false; secondary.error = errorText(event.error); renderSecondaryEntries(); }
    });
  }
  function switchSecondaryTab(id) { const tab = state.secondary.tabs.find(item => item.id === id); if (!tab) return; state.secondary.activeId = id; renderSecondaryTabs(); scanSecondary(tab.path); }
  function createSecondaryTab(path, activate = true) {
    if (!path) return; const secondary = state.secondary; const tab = { id: `secondary-${secondary.nextId++}`, path }; secondary.tabs.push(tab); if (activate) secondary.activeId = tab.id; renderSecondaryTabs(); if (activate) scanSecondary(path);
  }
  function navigateSecondary(path) { const tab = secondaryTab(); if (!tab || !path) return; tab.path = path; renderSecondaryTabs(); scanSecondary(path); }
  function setSplitOpen(open, createSecondary = true, snapshot = null) {
    const topFrames = [document.querySelector('.tab-bar'), document.querySelector('.toolbar'), document.querySelector('.command-bar')];
    state.splitOpen = open; ui.secondaryBrowser.hidden = !open; ui.workspace.classList.toggle('split-view', open); ui.toggleSplit.setAttribute('aria-pressed', String(open)); ui.toggleSplit.title = open ? 'Close split view' : 'Open split view';
    ui.paneResizer.hidden = open && !createSecondary;
    if (open) { for (const frame of topFrames.reverse()) ui.primaryBrowser.prepend(frame); }
    else { for (const frame of topFrames) ui.main.insertBefore(frame, ui.workspace); }
    if (open && !createSecondary) ui.secondaryBrowser.hidden = true;
    if (open && createSecondary && !ui.secondaryBrowser.querySelector('.pane-frame')) {
      const frame = document.createElement('iframe'); frame.className = 'pane-frame'; frame.title = 'Folder pane';
      const url = new URL('index.html', location.href); url.search = new URLSearchParams({ pane: '1', paneId: 'secondary', path: state.currentPath || state.home }).toString(); restorePaneTabs(frame, snapshot); frame.src = url.href;
      ui.secondaryBrowser.prepend(frame);
    }
    renderTabs();
  }
  function showDockZones() { if (state.draggedTabId) ui.dockOverlay.classList.add('visible'); }
  function hideDockZones() { ui.dockOverlay.classList.remove('visible'); ui.dockOverlay.querySelectorAll('.active').forEach(zone => zone.classList.remove('active')); }
  function makeLegacyDockedPane(path, position = 'right') {
    setSplitOpen(true);
    const id = `dock-${state.nextDockPaneId++}`;
    const pane = { id, tabs: [{ id: `${id}-tab-1`, path, history: [path], index: 0 }], activeId: `${id}-tab-1`, nextTab: 2, entries: [], selected: [], loading: false, error: '', scanCancel: null, element: null };
    const divider = document.createElement('div'); divider.className = 'pane-resizer dynamic-pane-resizer'; divider.setAttribute('role', 'separator'); divider.setAttribute('aria-orientation', 'vertical'); divider.setAttribute('aria-label', 'Resize folder panes'); divider.tabIndex = 0;
    const element = document.createElement('section'); element.className = 'browser docked-browser'; element.setAttribute('aria-label', 'Folder pane');
    const bar = document.createElement('div'); bar.className = 'docked-bar';
    const tabs = document.createElement('div'); tabs.className = 'docked-tabs'; tabs.setAttribute('role', 'tablist');
    const newTab = document.createElement('button'); newTab.type = 'button'; newTab.className = 'docked-new-tab'; newTab.textContent = '+'; newTab.title = 'Open a new tab in this pane';
    const close = document.createElement('button'); close.type = 'button'; close.className = 'docked-close'; close.textContent = '×'; close.title = 'Close pane'; bar.append(tabs, newTab, close);
    const nav = document.createElement('div'); nav.className = 'docked-nav'; const back = document.createElement('button'); back.textContent = '‹'; back.title = 'Back'; const up = document.createElement('button'); up.textContent = '↑'; up.title = 'Up one folder'; const pathText = document.createElement('div'); pathText.className = 'docked-path'; nav.append(back, up, pathText);
    const commands = document.createElement('div'); commands.className = 'docked-command';
    const newFolder = makeCommandButton('New folder', 'add'), copy = makeCommandButton('Copy', 'copy'), paste = makeCommandButton('Paste', 'paste'), rename = makeCommandButton('Rename', 'rename');
    const filter = document.createElement('input'); filter.type = 'search'; filter.placeholder = 'Search this folder'; filter.setAttribute('aria-label', 'Search this folder');
    const refresh = makeCommandButton('Refresh', 'refresh'); commands.append(newFolder, copy, paste, rename, filter, refresh);
    const list = document.createElement('div'); list.className = 'docked-list'; list.setAttribute('role', 'listbox'); list.tabIndex = 0;
    const status = document.createElement('footer'); status.className = 'status secondary-status'; const statusText = document.createElement('span'); const count = document.createElement('span'); count.className = 'docked-count'; status.append(statusText, count); element.append(bar, nav, commands, list, status); pane.element = element;
    const active = () => pane.tabs.find(tab => tab.id === pane.activeId);
    // Use the same validated dialog and backend as the main explorer.
    commands.addEventListener('click', event => {
      const action = event.target.closest('button');
      if (action !== newFolder && action !== rename) return;
      event.stopImmediatePropagation();
      const tab = active();
      const entry = pane.entries.find(item => pane.selected.includes(item.path));
      if (!tab || (action === rename && (!entry || pane.selected.length !== 1))) return;
      state.paneDialog = { pane, path: tab.path };
      if (action === newFolder) {
        state.newFolderPath = tab.path; state.renameEntry = null;
        $('rename-title').textContent = 'New folder'; document.querySelector('label[for="rename-input"]').textContent = 'Folder name'; ui.renameInput.value = 'New folder';
      } else {
        state.newFolderPath = null; state.renameEntry = entry;
        $('rename-title').textContent = 'Rename'; document.querySelector('label[for="rename-input"]').textContent = 'New name'; ui.renameInput.value = entry.name;
      }
      state.renameReturnFocus = action; ui.renameError.hidden = true; ui.renameModal.hidden = false; ui.renameInput.focus(); ui.renameInput.select();
    }, true);
    const render = () => {
      const tab = active(); tabs.replaceChildren();
      for (const item of pane.tabs) { const button = document.createElement('button'); button.type = 'button'; button.draggable = true; button.className = `docked-tab${item.id === pane.activeId ? ' active' : ''}`; button.textContent = basename(item.path); button.title = item.path; button.addEventListener('click', () => { pane.activeId = item.id; load(item.path); }); button.addEventListener('contextmenu', event => { event.preventDefault(); openDockTabMenu(pane, item, event.clientX, event.clientY); }); button.addEventListener('dragstart', event => { event.dataTransfer.setData('application/x-morrow-dock-tab', JSON.stringify({ paneId: pane.id, tabId: item.id })); event.dataTransfer.effectAllowed = 'move'; }); tabs.append(button); }
      pathText.textContent = tab?.path || ''; pathText.title = tab?.path || ''; back.disabled = !tab || tab.index <= 0; up.disabled = !parentPath(tab?.path);
      list.replaceChildren(); const shown = pane.entries.filter(entry => entry.name.toLocaleLowerCase().includes(filter.value.trim().toLocaleLowerCase())).sort(compare);
      if (!shown.length) { const empty = document.createElement('div'); empty.className = 'empty-state'; empty.textContent = pane.error ? `Cannot open this folder: ${pane.error}` : pane.loading ? 'Loading files…' : 'This folder is empty.'; list.append(empty); }
      else for (const entry of shown) { const row = document.createElement('button'); row.type = 'button'; row.className = `docked-row${pane.selected.includes(entry.path) ? ' selected' : ''}`; const icon = document.createElement('span'); icon.className = `file-icon ${iconOf(entry)}`; setEntryIcon(icon, entry); const name = document.createElement('span'); name.className = 'secondary-row-name'; name.textContent = entry.name; const meta = document.createElement('span'); meta.className = 'secondary-row-meta'; meta.textContent = entry.isDirectory ? 'Folder' : formatSize(entry.size); row.append(icon, name, meta); row.addEventListener('click', event => { pane.selected = event.ctrlKey || event.metaKey ? (pane.selected.includes(entry.path) ? pane.selected.filter(value => value !== entry.path) : [...pane.selected, entry.path]) : [entry.path]; render(); }); row.addEventListener('dblclick', () => { if (entry.isDirectory && !entry.isSymlink) navigate(entry.path); }); list.append(row); }
      statusText.textContent = pane.error ? `Error: ${pane.error}` : pane.loading ? 'Loading…' : 'Ready'; count.textContent = `${shown.length.toLocaleString()} items`;
    };
    const load = (location) => { const tab = active(); if (!tab) return; if (typeof pane.scanCancel === 'function') pane.scanCancel(); pane.entries = []; pane.error = ''; pane.loading = true; render(); pane.scanCancel = api.scan(location, event => { if (active()?.path !== location) return; if (event.type === 'chunk') { pane.entries.push(...(event.entries || [])); render(); } else if (event.type === 'end') { pane.loading = false; render(); } else if (event.type === 'error') { pane.loading = false; pane.error = errorText(event.error); render(); } }); };
    const navigate = (location) => { const tab = active(); if (!tab) return; tab.history = tab.history.slice(0, tab.index + 1); tab.history.push(location); tab.index++; tab.path = location; pane.selected = []; load(location); };
    pane.render = render; pane.load = load; pane.destroy = () => { if (typeof pane.scanCancel === 'function') pane.scanCancel(); divider.remove(); element.remove(); state.dockedPanes = state.dockedPanes.filter(item => item !== pane); };
    tabs.addEventListener('dragover', event => { if (state.draggedTabId || event.dataTransfer.types.includes('application/x-morrow-dock-tab')) event.preventDefault(); }); tabs.addEventListener('drop', event => { const dock = event.dataTransfer.getData('application/x-morrow-dock-tab'); if (dock) { try { const source = JSON.parse(dock); const from = state.dockedPanes.find(item => item.id === source.paneId); const tab = from?.tabs.find(item => item.id === source.tabId); if (from && tab && from !== pane) { from.tabs = from.tabs.filter(item => item !== tab); if (from.tabs.length) { from.activeId = from.tabs[0].id; from.load(from.tabs[0].path); from.render(); } else from.destroy(); pane.tabs.push(tab); pane.activeId = tab.id; load(tab.path); } } catch { /* Ignore malformed drag data. */ } return; } const source = state.tabs.find(item => item.id === state.draggedTabId); if (source) { event.preventDefault(); pane.tabs.push({ id: `${id}-tab-${pane.nextTab++}`, path: source.path, history: source.history.slice(), index: source.historyIndex ?? 0 }); pane.activeId = pane.tabs.at(-1).id; if (state.tabs.length > 1) closeTab(source.id); load(source.path); } });
    back.addEventListener('click', () => { const tab = active(); if (!tab || tab.index <= 0) return; tab.index--; tab.path = tab.history[tab.index]; load(tab.path); }); up.addEventListener('click', () => { const parent = parentPath(active()?.path); if (parent) navigate(parent); }); refresh.addEventListener('click', () => load(active()?.path)); filter.addEventListener('input', render); newFolder.addEventListener('click', async () => { const name = window.prompt('New folder name', 'New folder'); if (!name) return; try { await api.createFolder(active()?.path, name); load(active()?.path); } catch (error) { pane.error = errorText(error); render(); } }); copy.addEventListener('click', () => { const selected = pane.entries.filter(entry => pane.selected.includes(entry.path)); if (selected.length) state.clipboardEntries = selected.map(entry => ({ path: entry.path, name: entry.name, isDirectory: entry.isDirectory, isSymlink: entry.isSymlink })); }); paste.addEventListener('click', async () => { if (!state.clipboardEntries.length) return; try { await api.copyItems(state.clipboardEntries.map(entry => entry.path), active()?.path); load(active()?.path); } catch (error) { pane.error = errorText(error); render(); } }); rename.addEventListener('click', async () => { const entry = pane.entries.find(item => pane.selected.includes(item.path)); if (!entry || pane.selected.length !== 1) return; const name = window.prompt('Rename item', entry.name); if (!name) return; try { await api.renameItem(entry.path, name); load(active()?.path); } catch (error) { pane.error = errorText(error); render(); } }); newTab.addEventListener('click', () => { const current = active()?.path; if (!current) return; const tab = { id: `${id}-tab-${pane.nextTab++}`, path: current, history: [current], index: 0 }; pane.tabs.push(tab); pane.activeId = tab.id; load(current); }); close.addEventListener('click', pane.destroy);
    const anchor = position === 'left' ? ui.primaryBrowser : ui.details; ui.workspace.insertBefore(divider, anchor); ui.workspace.insertBefore(element, anchor); state.dockedPanes.push(pane); load(path); installDynamicResize(divider, element); return pane;
  }
  function makeDockedPane(path, position = 'right', transferredTab = null, snapshot = null) {
    if (!state.splitOpen) setSplitOpen(true, false);
    const divider = document.createElement('div'); divider.className = 'pane-resizer dynamic-pane-resizer'; divider.setAttribute('role', 'separator'); divider.setAttribute('aria-orientation', 'vertical'); divider.setAttribute('aria-label', 'Resize folder panes'); divider.tabIndex = 0;
    const element = document.createElement('section'); element.className = 'browser docked-browser'; element.setAttribute('aria-label', 'Folder pane');
    const id = `dock-${state.nextDockPaneId++}`;
    const frame = document.createElement('iframe'); frame.className = 'pane-frame'; frame.title = 'Folder pane'; const url = new URL('index.html', location.href); url.search = new URLSearchParams({ pane: '1', paneId: id, path }).toString(); restorePaneTabs(frame, snapshot); frame.src = url.href; element.append(frame);
    let stack = null; let original = null;
    const pane = { id, element, frame, position, destroy() { frame.src = 'about:blank'; divider.remove(); element.remove(); if (stack && original && stack.isConnected) { stack.parentNode.insertBefore(original, stack); stack.remove(); } state.dockedPanes = state.dockedPanes.filter(item => item !== pane); } };
    if (transferredTab) frame.addEventListener('load', () => frame.contentWindow.postMessage({ type: 'morrow-import-tab', tab: transferredTab }, '*'), { once: true });
    if (position === 'bottom') {
      original = ui.primaryBrowser.parentElement?.classList.contains('dock-stack') ? ui.primaryBrowser.parentElement : ui.primaryBrowser;
      stack = document.createElement('div'); stack.className = 'dock-stack'; original.parentNode.insertBefore(stack, original); stack.append(original, divider, element);
      divider.classList.add('horizontal-pane-resizer'); divider.setAttribute('aria-orientation', 'horizontal');
      let resizing = false; divider.addEventListener('pointerdown', event => { event.preventDefault(); resizing = true; divider.setPointerCapture(event.pointerId); }); divider.addEventListener('pointermove', event => { if (resizing) original.style.flex = `0 0 ${Math.max(160, Math.min(stack.clientHeight - 167, event.clientY - stack.getBoundingClientRect().top))}px`; }); divider.addEventListener('pointerup', () => { resizing = false; }); divider.addEventListener('pointercancel', () => { resizing = false; });
    } else {
      const anchor = position === 'left' ? ui.primaryBrowser : ui.dockOverlay; const target = anchor.parentElement === ui.workspace ? anchor : anchor.closest('.dock-stack');
      if (position === 'left') { ui.workspace.insertBefore(element, target); ui.workspace.insertBefore(divider, target); installDynamicResize(divider, target); }
      else { ui.workspace.insertBefore(divider, target); ui.workspace.insertBefore(element, target); installDynamicResize(divider, element); }
    }
    state.dockedPanes.push(pane); renderTabs(); return pane;
  }
  function installDynamicResize(divider, rightPane) {
    let resizing = null;
    const leftPane = () => { let node = divider.previousElementSibling; while (node && (node.hidden || (!node.classList.contains('browser') && !node.classList.contains('dock-stack')))) node = node.previousElementSibling; return node; };
    const resize = delta => {
      const left = leftPane(); if (!left || !resizing) return;
      const leftWidth = Math.max(240, Math.min(resizing.total - 240, resizing.left + delta));
      left.style.flex = `0 0 ${leftWidth}px`; rightPane.style.flex = `0 0 ${resizing.total - leftWidth}px`;
      divider.setAttribute('aria-valuenow', String(Math.round(leftWidth)));
      scheduleRender();
    };
    divider.addEventListener('pointerdown', event => { const left = leftPane(); if (event.button !== 0 || !left) return; event.preventDefault(); const leftWidth = left.getBoundingClientRect().width; resizing = { pointerId: event.pointerId, start: event.clientX, left: leftWidth, total: leftWidth + rightPane.getBoundingClientRect().width }; divider.setPointerCapture(event.pointerId); document.body.classList.add('resizing-pane'); });
    divider.addEventListener('pointermove', event => { if (resizing?.pointerId === event.pointerId) resize(event.clientX - resizing.start); });
    const finish = () => { resizing = null; document.body.classList.remove('resizing-pane'); };
    divider.addEventListener('pointerup', finish); divider.addEventListener('pointercancel', finish); divider.addEventListener('lostpointercapture', finish);
    divider.addEventListener('keydown', event => { if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return; const left = leftPane(); if (!left) return; event.preventDefault(); const width = left.getBoundingClientRect().width; resizing = { left: width, total: width + rightPane.getBoundingClientRect().width }; resize(event.key === 'ArrowLeft' ? -16 : 16); resizing = null; });
  }
  function kindOf(entry) { return entry.kind || (entry.isDirectory ? 'Folder' : entry.isSymlink ? 'Link' : 'File'); }
  function iconOf(entry) {
    if (entry.isSymlink) return 'link';
    if (entry.isDirectory) return 'folder';
    const ext = entry.name.split('.').pop()?.toLowerCase();
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'heic'].includes(ext)) return 'image';
    if (['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'wmv'].includes(ext)) return 'video';
    if (['csv', 'tsv', 'xls', 'xlsx', 'ods'].includes(ext)) return 'table';
    if (['zip', '7z', 'rar', 'tar', 'gz'].includes(ext)) return 'archive';
    return 'file';
  }
  function systemIconKey(entry) { return entry.name.includes('.') ? entry.name.split('.').pop().toLocaleLowerCase() : ''; }
  function applySystemIcon(entry, icon) {
    if (entry.isDirectory || entry.isSymlink || entry.error || !api?.systemIcon) return;
    const extension = systemIconKey(entry);
    if (!extension) return;
    const size = state.layoutMode === 'large-icons' ? 'large' : state.layoutMode === 'medium-icons' ? 'normal' : 'small';
    const key = `${extension}:${size}`;
    let request = state.systemIcons.get(key);
    if (!request) { request = api.systemIcon(entry.path, size).catch(() => null); state.systemIcons.set(key, request); }
    Promise.resolve(request).then(url => {
      if (!url || icon.dataset.path !== entry.path || !icon.isConnected) return;
      icon.replaceChildren();
      const image = document.createElement('img'); image.src = url; image.alt = ''; image.decoding = 'async'; icon.append(image);
      icon.classList.add('system-icon');
    });
  }
  function applyImageThumbnail(entry, icon) {
    if (!prefs.get().thumbnails || iconOf(entry) !== 'image' || !api?.imageThumbnail) return false;
    const size = state.layoutMode === 'large-icons' ? 128 : state.layoutMode === 'medium-icons' ? 72 : 32;
    const key = `${entry.path}:${size}`;
    let request = state.imageThumbnails.get(key);
    if (!request) { request = api.imageThumbnail(entry.path, size).catch(() => null); state.imageThumbnails.set(key, request); }
    Promise.resolve(request).then(url => {
      if (!url) { applySystemIcon(entry, icon); return; }
      if (!prefs.get().thumbnails || icon.dataset.path !== entry.path || !icon.isConnected) return;
      icon.replaceChildren();
      const image = document.createElement('img'); image.src = url; image.alt = ''; image.decoding = 'async'; icon.append(image);
      icon.classList.add('image-thumbnail');
    });
    return true;
  }
  function applyVideoThumbnail(entry, icon) {
    if (!prefs.get().thumbnails || iconOf(entry) !== 'video' || !api?.videoThumbnail) return false;
    icon.classList.add('video-file');
    const size = state.layoutMode === 'large-icons' ? 160 : state.layoutMode === 'medium-icons' ? 96 : 40;
    const key = `${entry.path}:${size}`;
    let request = state.videoThumbnails.get(key);
    if (!request) { request = api.videoThumbnail(entry.path, size).catch(() => null); state.videoThumbnails.set(key, request); }
    Promise.resolve(request).then(url => {
      if (!url) { applySystemIcon(entry, icon); return; }
      if (!prefs.get().thumbnails || icon.dataset.path !== entry.path || !icon.isConnected) return;
      icon.replaceChildren();
      const image = document.createElement('img'); image.src = url; image.alt = ''; image.decoding = 'async'; icon.append(image);
      icon.classList.add('video-thumbnail');
    });
    return true;
  }
  function makeCommandButton(label, symbol) {
    const button = document.createElement('button'); button.type = 'button'; button.title = label; button.setAttribute('aria-label', label);
    const text = document.createElement('span'); text.textContent = label;
    button.append(makeIcon(symbol), text); return button;
  }
  function folderIconPreference(path) {
    try { return JSON.parse(localStorage.getItem(folderIconPrefix + path)); }
    catch { return null; }
  }

  function setEntryIcon(icon, entry) {
    const preference = entry.isDirectory && folderIconPreference(entry.path);
    const symbol = preference && Object.hasOwn(folderSymbols, preference.symbol) ? preference.symbol : iconOf(entry);
    if (preference && Object.hasOwn(folderColors, preference.color)) icon.dataset.folderColor = preference.color;
    else delete icon.dataset.folderColor;
    icon.replaceChildren(makeIcon(symbol));
  }

  function folderIconPicker(entry, icon) {
    const picker = document.createElement('details');
    picker.className = 'folder-icon-picker';
    const summary = document.createElement('summary');
    summary.textContent = 'Customize icon';
    const preference = folderIconPreference(entry.path);
    const fields = {};
    picker.append(summary);
    for (const [key, label, options] of [['symbol', 'Symbol', folderSymbols], ['color', 'Color', folderColors]]) {
      const field = document.createElement('label');
      field.textContent = label;
      const select = document.createElement('select');
      select.setAttribute('aria-label', label);
      for (const [value, name] of Object.entries(options)) select.add(new Option(name, value));
      select.value = preference?.[key] || Object.keys(options)[0];
      fields[key] = select;
      field.append(select);
      picker.append(field);
    }
    const status = document.createElement('div');
    status.setAttribute('role', 'status');
    for (const [label, reset] of [['Save icon', false], ['Reset icon', true]]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => {
        try {
          const key = folderIconPrefix + entry.path;
          if (reset) {
            localStorage.removeItem(key);
            fields.symbol.value = 'folder';
            fields.color.value = 'default';
          } else {
            localStorage.setItem(key, JSON.stringify({ symbol: fields.symbol.value, color: fields.color.value }));
          }
          setEntryIcon(icon, entry);
          scheduleRender();
          for (const selectionIcon of ui.assistantSelection.querySelectorAll('[data-folder-path]')) {
            if (selectionIcon.dataset.folderPath === entry.path) setEntryIcon(selectionIcon, entry);
          }
          status.textContent = reset ? 'Default icon restored.' : 'Folder icon saved.';
        } catch {
          status.textContent = 'Sorlo could not save the folder icon.';
        }
      });
      picker.append(button);
    }
    picker.append(status);
    return picker;
  }

  function makeIcon(name, className = '') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    if (className) svg.setAttribute('class', className);
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('viewBox', '0 0 24 24');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#i-${name}`);
    svg.append(use);
    return svg;
  }
  function errorText(error, fallback = 'Unknown error') { return typeof error === 'string' ? error : error?.message || fallback; }

  function setLayoutDensity(density) {
    state.layoutDensity = density === 'compact' ? 'compact' : 'comfortable';
    document.documentElement.dataset.density = state.layoutDensity;
    try { localStorage.setItem('morrow.layoutDensity', state.layoutDensity); } catch { /* This preference is optional. */ }
    scheduleRender();
  }
  function setLayoutMode(mode, remember = true) {
    const allowed = ['large-icons', 'medium-icons', 'comfortable-list', 'compact-list', 'tree'];
    state.layoutMode = allowed.includes(mode) ? mode : 'comfortable-list';
    setLayoutDensity(state.layoutMode === 'compact-list' ? 'compact' : 'comfortable');
    document.documentElement.dataset.layout = state.layoutMode === 'tree' ? 'tree' : state.layoutMode.includes('icons') ? 'icons' : 'list';
    document.documentElement.dataset.iconSize = state.layoutMode.replace('-icons', '');
    if (remember && !$('remember-folder-views').checked) {
      try { localStorage.setItem('morrow.layoutMode', state.layoutMode); } catch { /* This preference is optional. */ }
    }
    if (remember) saveFolderView();
    if (remember) savePreferences({ layoutMode: state.layoutMode });
    rebuildVisible();
  }
  function layoutMetrics() {
    if (state.layoutMode === 'tree') return { rowHeight: 54, columns: 1, itemWidth: 0, treeOffset: 78 };
    if (!state.layoutMode.includes('icons')) return { rowHeight: rowHeight(), columns: 1, itemWidth: 0 };
    const extra = 2 * fontSizeIncrease();
    const itemWidth = (state.layoutMode === 'large-icons' ? 172 : 136) + extra;
    return { rowHeight: (state.layoutMode === 'large-icons' ? 148 : 122) + extra, columns: Math.max(1, Math.floor(ui.viewport.clientWidth / itemWidth)), itemWidth };
  }
  function setDetailsWidth(width, remember = true) {
    const maximum = Math.max(240, Math.floor(window.innerWidth * 0.55));
    const next = Math.max(240, Math.min(maximum, Math.round(width)));
    ui.workspace.style.setProperty('--details-width', `${next}px`);
    document.querySelector('.app-shell').style.setProperty('--details-width', `${next}px`);
    ui.paneResizer.setAttribute('aria-valuenow', String(next));
    ui.paneResizer.setAttribute('aria-valuemin', '240');
    ui.paneResizer.setAttribute('aria-valuemax', String(maximum));
    try { localStorage.setItem('morrow.detailsWidth', String(next)); } catch { /* This preference is optional. */ }
    if (remember && !paneMode) savePreferences({ detailsWidth: Math.min(1600, next) });
  }
  function setPrimaryPaneWidth(width) {
    const bounds = ui.workspace.getBoundingClientRect();
    const detailsWidth = Number.parseInt(getComputedStyle(ui.workspace).getPropertyValue('--details-width'), 10) || 336;
    const maximum = Math.max(240, Math.floor(bounds.width - detailsWidth - 247));
    const next = Math.max(240, Math.min(maximum, Math.round(width)));
    ui.primaryBrowser.style.flex = `0 0 ${next}px`;
    ui.paneResizer.setAttribute('aria-valuenow', String(next)); ui.paneResizer.setAttribute('aria-valuemin', '240'); ui.paneResizer.setAttribute('aria-valuemax', String(maximum));
  }

  function readRecentFolders(value) {
    try {
      const stored = JSON.parse(value || '[]');
      if (Array.isArray(stored)) state.recentFolders = stored.filter(path => typeof path === 'string' && path.length > 0 && path.length < 32768).slice(0, 20);
    } catch { /* Corrupt local history should not block browsing. */ }
  }
  try { readRecentFolders(localStorage.getItem('morrow.recentFolders')); } catch { /* History is optional. */ }
  let legacyFavorites = [];
  try { legacyFavorites = JSON.parse(localStorage.getItem('sorlo.favorites') || '[]').filter(value => typeof value === 'string'); } catch { legacyFavorites = []; }
  try { state.interactions = JSON.parse(localStorage.getItem('sorlo.interactions') || '{}') || {}; } catch { state.interactions = {}; }
  try { state.notes = JSON.parse(localStorage.getItem('sorlo.notes') || '{}') || {}; } catch { state.notes = {}; }
  try { setLayoutDensity(localStorage.getItem('morrow.layoutDensity')); } catch { setLayoutDensity('comfortable'); }
  setLayoutMode(prefs.get().layoutMode, false);
  setDetailsWidth(prefs.get().detailsWidth, false);
  function renderRecentWidget() {
    const recent = $('widget-recent');
    const buttons = state.recentFolders.slice(0, 4).map(path => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = basename(path);
      button.title = path;
      button.addEventListener('click', () => navigate(path));
      return button;
    });
    if (buttons.length) recent.replaceChildren(...buttons);
    else recent.textContent = 'No recent folders.';
  }

  function rememberFolder(path) {
    state.recentFolders = [path, ...state.recentFolders.filter(value => value !== path)].slice(0, 20);
    renderRecentWidget();
    try { localStorage.setItem('morrow.recentFolders', JSON.stringify(state.recentFolders)); } catch { /* History is optional. */ }
  }
  function rememberInteraction(path) {
    if (!path) return;
    state.interactions[path] = Date.now();
    const entries = Object.entries(state.interactions).sort((a, b) => b[1] - a[1]).slice(0, 5000);
    state.interactions = Object.fromEntries(entries);
    try { localStorage.setItem('sorlo.interactions', JSON.stringify(state.interactions)); } catch { /* Local history is optional. */ }
  }
  function applyFavorites(favorites) {
    state.favorites = new Set(Array.isArray(favorites) ? favorites : []);
    renderPlaces(basePlaces); updateNavigation(); rebuildVisible(); updateSelectionDetails();
    void refreshFavoriteDetails();
  }
  async function refreshFavoriteDetails() {
    if (typeof api?.getFavoriteDetails !== 'function') return;
    const request = ++state.favoriteDetailsRequest;
    try {
      const details = await api.getFavoriteDetails();
      if (request !== state.favoriteDetailsRequest) return;
      state.favoriteDetails = new Map(details.map(detail => [detail.path, detail]));
      renderPlaces(basePlaces); updateNavigation();
    } catch { /* A type lookup failure must not hide saved favorites. */ }
  }
  async function toggleFavorite(entry) {
    if (!entry?.path) return;
    const favorite = !state.favorites.has(entry.path);
    try {
      const favorites = await api.setFavorite(entry.path, favorite);
      applyFavorites(favorites); favoritesChannel?.postMessage(favorites);
      try { localStorage.removeItem('sorlo.favorites'); } catch { /* Migration cleanup is optional. */ }
      ui.status.textContent = favorite ? `Added “${entry.name}” to Sorlo Favorites.` : `Removed “${entry.name}” from Sorlo Favorites.`;
    } catch (error) {
      state.error = errorText(error, 'Sorlo Favorites could not be saved.'); updateStatus();
    }
  }
  async function toggleAskAccess(entry) {
    if (!entry?.path || !window.askSorlo) return;
    const allowed = !state.askAllowed.has(entry.path);
    try {
      state.askAllowed = new Set(await window.askSorlo.setAccess([entry.path], allowed));
      window.dispatchEvent(new CustomEvent('sorlo-access-change', { detail: { allowedPaths: [...state.askAllowed] } }));
      scheduleRender();
    } catch (error) {
      state.error = errorText(error, 'Ask Sorlo access could not be updated.'); updateStatus();
    }
  }
  function openNavigation(mode = 'folder', basePath = '', disclosure = null) {
    closeContextMenu();
    state.navigationMode = mode;
    state.navigationBasePath = basePath;
    state.navigationDisclosure = disclosure;
    if (disclosure) { disclosure.textContent = '⌄'; disclosure.setAttribute('aria-expanded', 'true'); }
    state.navigationReturnFocus = document.activeElement;
    state.navigationIndex = -1;
    $('navigation-title').textContent = mode === 'tabs' ? 'Search tabs' : mode === 'children' ? `Contents of ${basename(basePath)}` : 'Go to folder';
    $('navigation-label').textContent = mode === 'tabs' ? 'Tab name or path' : mode === 'children' ? 'Filter items' : 'Folder path';
    ui.navigationInput.value = '';
    ui.navigationError.hidden = true;
    ui.navigationModal.hidden = false;
    ui.navigationInput.focus();
    void updateNavigationChoices();
  }
  function closeNavigation() {
    state.navigationRequest++;
    ui.navigationModal.hidden = true;
    if (state.navigationDisclosure?.isConnected) { state.navigationDisclosure.textContent = '›'; state.navigationDisclosure.setAttribute('aria-expanded', 'false'); }
    state.navigationDisclosure = null;
    if (state.navigationReturnFocus?.isConnected) state.navigationReturnFocus.focus();
    else ui.viewport.focus();
  }
  function renderNavigationChoices(paths) {
    state.navigationChoices = paths.slice(0, 12);
    state.navigationIndex = -1;
    ui.navigationResults.replaceChildren();
    for (let index = 0; index < state.navigationChoices.length; index++) {
      const choice = state.navigationChoices[index];
      const button = document.createElement('button'); button.type = 'button'; button.className = 'navigation-choice';
      button.id = `navigation-choice-${index}`; button.setAttribute('role', 'option'); button.setAttribute('aria-selected', 'false');
      if (choice.icon) { const icon = document.createElement('span'); icon.className = `navigation-choice-icon ${choice.icon}`; icon.append(makeIcon(choice.icon)); button.append(icon); }
      const label = document.createElement('span'); label.className = 'navigation-choice-label'; label.textContent = choice.label; button.append(label); button.title = choice.path;
      button.addEventListener('click', () => { void chooseNavigation(choice); });
      ui.navigationResults.append(button);
    }
    ui.navigationInput.setAttribute('aria-expanded', String(paths.length > 0));
    ui.navigationInput.removeAttribute('aria-activedescendant');
  }
  async function updateNavigationChoices() {
    const request = ++state.navigationRequest;
    const query = ui.navigationInput.value.trim();
    if (state.navigationMode === 'tabs') {
      renderNavigationChoices(state.tabs.filter(tab => !query || `${basename(tab.path)} ${tab.path}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(tab => ({ label: `${basename(tab.path)} — ${tab.path}`, path: tab.path, tabId: tab.id })));
      return;
    }
    if (state.navigationMode === 'children') {
      try {
        const entries = await api.listChildren(state.navigationBasePath, query);
        if (request !== state.navigationRequest || ui.navigationModal.hidden) return;
        renderNavigationChoices(entries.map(entry => ({ label: entry.name, path: entry.path, directory: entry.isDirectory, icon: iconOf(entry) })));
      } catch (error) {
        if (request === state.navigationRequest) { ui.navigationError.textContent = errorText(error); ui.navigationError.hidden = false; }
      }
      return;
    }
    const known = [...state.recentFolders, ...basePlaces.map(place => place.path), ...state.tabs.map(tab => tab.path)];
    const local = [...new Set(known)].filter(path => !query || path.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
    let completed = [];
    if (query) {
      try { completed = await api.completeDirectories(query); }
      catch (error) { if (request === state.navigationRequest) { ui.navigationError.textContent = errorText(error); ui.navigationError.hidden = false; } }
    }
    if (request !== state.navigationRequest || ui.navigationModal.hidden) return;
    renderNavigationChoices([...new Set([...completed, ...local])].slice(0, 12).map(path => ({ label: path, path })));
  }
  async function chooseNavigation(choice) {
    if (state.navigationMode === 'tabs') { if (choice?.tabId) switchTab(choice.tabId); closeNavigation(); return; }
    const path = choice?.path || ui.navigationInput.value.trim();
    if (!path) return;
    try {
      if (state.navigationMode === 'children' && choice && !choice.directory) {
        state.pendingSelectionPath = choice.path;
        navigate(state.navigationBasePath); closeNavigation(); return;
      }
      const result = await api.openPath(path);
      if (!result?.directory) throw new Error('This path is not a folder.');
      navigate(result.path || path); closeNavigation();
    } catch (error) { ui.navigationError.textContent = errorText(error); ui.navigationError.hidden = false; ui.navigationInput.focus(); }
  }

  function activeTab() { return state.tabs.find(tab => tab.id === state.activeTabId) || null; }
  function saveActiveTab() {
    const tab = activeTab();
    if (!tab) return;
    tab.path = state.currentPath;
    tab.history = state.history.slice();
    tab.historyIndex = state.historyIndex;
    tab.selectedPath = state.selectedPath;
    tab.selectedPaths = state.selectedPaths.slice();
    tab.selectionAnchorPath = state.selectionAnchorPath;
    tab.scrollTop = ui.viewport.scrollTop;
    tab.query = ui.filter.value;
    tab.filters = { ...state.filters };
    tab.searchContents = state.searchContents;
  }
  function renderTabs() {
    const hint = $('tab-drop-hint');
    const fragment = document.createDocumentFragment();
    const displayOpen = !$('display-panel').hidden;
    for (const tab of state.tabs) {
      const active = tab.id === state.activeTabId && !displayOpen;
      const shell = document.createElement('div'); shell.className = `tab${active ? ' active' : ''}`; shell.dataset.tabId = tab.id; shell.draggable = true;
      const main = document.createElement('button'); main.type = 'button'; main.className = 'tab-main'; main.draggable = true; main.setAttribute('role', 'tab'); main.setAttribute('aria-selected', String(active)); main.title = tab.path;
      main.append(makeIcon('folder', 'tab-icon'));
      const label = document.createElement('span'); label.className = 'tab-label'; label.textContent = basename(tab.path); main.append(label);
      main.addEventListener('click', () => { if (!state.draggedTabId && Date.now() >= state.suppressTabClickUntil) switchTab(tab.id); });
      main.addEventListener('auxclick', event => { if (event.button === 1) { event.preventDefault(); closeTab(tab.id); } });
      main.addEventListener('contextmenu', event => { event.preventDefault(); openTabMenu(tab.id, event.clientX, event.clientY); });
      main.addEventListener('keydown', (event) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault(); const rect = main.getBoundingClientRect(); openTabMenu(tab.id, rect.left + 20, rect.bottom, true); return;
        }
        if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || !['PageUp', 'PageDown'].includes(event.key)) return;
        event.preventDefault(); moveTab(tab.id, event.key === 'PageUp' ? -1 : 1);
      });
      const close = document.createElement('button'); close.type = 'button'; close.className = 'tab-close'; close.textContent = '×'; close.title = `Close ${basename(tab.path)}`; close.setAttribute('aria-label', close.title); close.disabled = state.tabs.length === 1 && !paneMode && !ui.workspace.querySelector('.pane-frame'); close.addEventListener('click', () => closeTab(tab.id));
      shell.append(main, close); fragment.append(shell);
    }
    if (displayOpen) {
      const tab = document.createElement('div');
      tab.className = 'tab active display-tab';
      const label = document.createElement('button');
      label.type = 'button';
      label.id = 'display-tab';
      label.className = 'tab-main';
      label.setAttribute('role', 'tab');
      label.setAttribute('aria-selected', 'true');
      label.setAttribute('aria-controls', 'display-panel');
      label.textContent = 'Display';
      label.addEventListener('click', () => themeSelect.focus());
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'tab-close';
      close.setAttribute('aria-label', 'Close Display tab');
      close.textContent = '×';
      close.addEventListener('click', () => setDisplayOpen(false, true));
      tab.append(label, close);
      fragment.append(tab);
    }
    ui.tabs.replaceChildren(fragment, hint);
    saveWorkspace();
  }
  function createTab(path, activate = true, insertIndex = state.tabs.length, force = false) {
    const existing = !force && state.tabs.find(tab => tab.path === path);
    if (existing) { if (activate) switchTab(existing.id); return existing; }
    const tab = { id: `tab-${state.nextTabId++}`, path, history: [path], historyIndex: 0, selectedPath: null, selectedPaths: [], selectionAnchorPath: null, scrollTop: 0, query: '', filters: { from: '', to: '', kind: '' }, searchContents: false };
    state.tabs.splice(Math.max(0, Math.min(insertIndex, state.tabs.length)), 0, tab); renderTabs();
    if (activate) switchTab(tab.id);
    return tab;
  }
  function moveTab(id, delta) {
    const from = state.tabs.findIndex(tab => tab.id === id);
    const to = Math.max(0, Math.min(state.tabs.length - 1, from + delta));
    if (from < 0 || from === to) return;
    const [tab] = state.tabs.splice(from, 1); state.tabs.splice(to, 0, tab); renderTabs();
    requestAnimationFrame(() => ui.tabs.querySelector(`[data-tab-id="${id}"] .tab-main`)?.focus());
  }
  function switchTab(id) {
    if (!$('display-panel').hidden) {
      setDisplayOpen(false);
      ui.tabs.querySelector(`[data-tab-id="${id}"] .tab-main`)?.focus();
    }
    if (id === state.activeTabId) return;
    closeContextMenu();
    saveActiveTab();
    const tab = state.tabs.find(candidate => candidate.id === id);
    if (!tab) return;
    cancelCurrent();
    state.activeTabId = id;
    state.currentPath = tab.path;
    restoreFolderView(tab.path);
    state.history = tab.history.slice();
    state.historyIndex = tab.historyIndex;
    state.selectedPath = tab.selectedPath;
    state.selectedPaths = tab.selectedPaths.slice();
    state.selectionAnchorPath = tab.selectionAnchorPath;
    state.pendingScrollTop = tab.scrollTop || 0;
    ui.path.value = tab.path; ui.filter.value = tab.query || '';
    state.filters = { from: '', to: '', kind: '', ...(tab.filters || {}) };
    state.searchContents = !!tab.searchContents;
    syncFilterControls();
    ui.reviewStorage.hidden = !state.storagePaths.has(tab.path);
    escapeSafeText(ui.title, basename(tab.path)); ui.subtitle.textContent = 'Loading…';
    renderBreadcrumbs(tab.path); hidePathEditor(); renderTabs(); updateNavigation(); scan(tab.path, true, false);
  }
  function closeTab(id) {
    const index = state.tabs.findIndex(tab => tab.id === id);
    if (index < 0) return;
    if (state.tabs.length === 1) {
      if (paneMode) window.parent.postMessage({ type: 'morrow-close-pane', paneId }, '*');
      else if (ui.workspace.querySelector('.pane-frame')) { cancelCurrent(); ui.primaryBrowser.hidden = true; ui.paneResizer.hidden = true; }
      return;
    }
    const wasActive = id === state.activeTabId;
    if (wasActive) saveActiveTab();
    const [closed] = state.tabs.splice(index, 1);
    state.closedTabs.unshift({ ...closed, history: closed.history.slice(), selectedPaths: closed.selectedPaths.slice(), index });
    state.closedTabs.length = Math.min(state.closedTabs.length, 12);
    $('reopen-tab').disabled = false;
    if (wasActive) {
      state.activeTabId = null;
      switchTab(state.tabs[Math.min(index, state.tabs.length - 1)].id);
    } else renderTabs();
    requestAnimationFrame(() => ui.tabs.querySelector(`[data-tab-id="${state.activeTabId}"] .tab-main`)?.focus());
  }

  function reopenTab() {
    const closed = state.closedTabs.shift();
    $('reopen-tab').disabled = state.closedTabs.length === 0;
    if (!closed) return;
    const { index, ...tab } = closed;
    state.tabs.splice(Math.min(index, state.tabs.length), 0, { ...tab, id: `tab-${state.nextTabId++}` });
    switchTab(state.tabs[Math.min(index, state.tabs.length - 1)].id);
    requestAnimationFrame(() => ui.tabs.querySelector(`[data-tab-id="${state.activeTabId}"] .tab-main`)?.focus());
  }
  function duplicateTab(tabId = state.activeTabId) {
    saveActiveTab();
    const source = state.tabs.find(tab => tab.id === tabId);
    if (!source) return;
    const index = state.tabs.indexOf(source) + 1;
    const copy = { ...source, id: `tab-${state.nextTabId++}`, history: source.history.slice(), selectedPaths: source.selectedPaths.slice() };
    state.tabs.splice(index, 0, copy); renderTabs(); switchTab(copy.id);
    requestAnimationFrame(() => ui.tabs.querySelector(`[data-tab-id="${copy.id}"] .tab-main`)?.focus());
  }

  function scheduleRender() {
    if (state.renderFrame) return;
    state.renderFrame = requestAnimationFrame(() => { state.renderFrame = 0; renderRows(); });
  }
  function scheduleSort(immediate = false) {
    clearTimeout(state.sortTimer);
    state.sortTimer = setTimeout(rebuildVisible, immediate ? 0 : 750);
  }
  function compare(a, b) {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    let result = 0;
    switch (state.sortKey) {
      case 'size': result = (Number(a.size) || 0) - (Number(b.size) || 0); break;
      case 'modified': result = (new Date(a.modified).valueOf() || 0) - (new Date(b.modified).valueOf() || 0); break;
      case 'kind': result = collator.compare(kindOf(a), kindOf(b)); break;
      case 'recent': result = (Number(state.interactions[a.path]) || 0) - (Number(state.interactions[b.path]) || 0); break;
      case 'least': result = (Number(state.interactions[a.path]) || 0) - (Number(state.interactions[b.path]) || 0); break;
      default: result = collator.compare(a.name, b.name);
    }
    const direction = state.sortKey === 'recent' ? -1 : state.sortKey === 'least' ? 1 : state.sortDir;
    return (result || collator.compare(a.name, b.name)) * direction;
  }
  function availableEntries() {
    const nested = [...state.treeChildren.values()].flat();
    if (ui.filter.value.trim()) return state.folderSearch?.entries || [];
    return [...state.entries, ...nested.filter(entry => !state.entries.some(root => root.path === entry.path))];
  }
  function matchesKind(entry, value) {
    if (!value) return true;
    if (value === 'folder') return entry.isDirectory;
    const extension = entry.name.split('.').pop()?.toLocaleLowerCase() || '';
    if (value === 'image') return ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(extension);
    if (value === 'video') return ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'wmv'].includes(extension);
    if (value === 'audio') return ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac'].includes(extension);
    if (value === 'archive') return ['zip', '7z', 'rar', 'tar', 'gz', 'bz2'].includes(extension);
    if (value === 'document') return ['txt', 'md', 'markdown', 'pdf', 'doc', 'docx', 'rtf', 'csv', 'json', 'js', 'ts', 'py', 'html', 'css'].includes(extension);
    return true;
  }
  function matchesFilters(entry) {
    const from = state.filters.from ? new Date(`${state.filters.from}T00:00:00`).valueOf() : 0;
    const to = state.filters.to ? new Date(`${state.filters.to}T23:59:59.999`).valueOf() : Infinity;
    const modified = Number(entry.modified) || 0;
    if (from && modified < from || Number.isFinite(to) && modified > to) return false;
    if (!matchesKind(entry, state.filters.kind)) return false;
    return true;
  }
  function flattenTree(entries, depth = 0, output = []) {
    for (const entry of entries) {
      output.push({ ...entry, _treeDepth: depth });
      if (entry.isDirectory && state.treeExpanded.has(entry.path)) flattenTree((state.treeChildren.get(entry.path) || []).slice().sort(compare), depth + 1, output);
    }
    return output;
  }
  async function toggleTreeEntry(entry) {
    if (!entry?.isDirectory || entry.isSymlink) return;
    if (state.treeExpanded.has(entry.path)) { state.treeExpanded.delete(entry.path); rebuildVisible(); return; }
    state.treeExpanded.add(entry.path);
    if (!state.treeChildren.has(entry.path) && !state.treeLoading.has(entry.path)) {
      state.treeLoading.add(entry.path); rebuildVisible();
      try { state.treeChildren.set(entry.path, await api.listChildren(entry.path, '')); }
      catch (error) { state.treeChildren.set(entry.path, [{ path: `${entry.path}${state.separator}unavailable`, name: errorText(error), kind: 'Unavailable', isDirectory: false, isSymlink: false, size: null, modified: null, error: errorText(error), _treeError: true }]); }
      finally { state.treeLoading.delete(entry.path); rebuildVisible(); }
    } else rebuildVisible();
  }
  function syncFilterControls() {
    ui.filterFrom.value = state.filters.from || '';
    ui.filterTo.value = state.filters.to || '';
    ui.filterKind.value = state.filters.kind || '';
    ui.searchContents.setAttribute('aria-pressed', String(state.searchContents));
    ui.searchContents.classList.toggle('active', state.searchContents);
    ui.clearSearch.hidden = !(ui.filter.value.trim() || state.filters.from || state.filters.to || state.filters.kind);
  }
  function cancelFolderSearch(pending = false) {
    clearTimeout(state.folderSearchTimer);
    state.folderSearchId++;
    if (state.searchPending) void api.searchFolder('', '', false).catch(() => {});
    state.searchPending = pending;
    state.folderSearch = null;
    state.searchError = '';
  }
  async function applyFilterControls(updateFilters = false) {
    if (updateFilters) state.filters = { from: ui.filterFrom.value, to: ui.filterTo.value, kind: ui.filterKind.value };
    const query = ui.filter.value.trim();
    const path = state.currentPath;
    cancelFolderSearch(Boolean(query && path));
    const request = state.folderSearchId;
    syncFilterControls();
    saveActiveTab();
    rebuildVisible();
    if (!state.searchPending) return;
    try {
      const result = await api.searchFolder(path, query, state.searchContents);
      if (request !== state.folderSearchId) return;
      state.folderSearch = result;
    } catch (error) {
      if (request !== state.folderSearchId) return;
      state.searchError = errorText(error, 'Search failed.');
    }
    state.searchPending = false;
    rebuildVisible();
  }
  function clearAllFilters() {
    cancelFolderSearch();
    ui.filter.value = ''; state.filters = { from: '', to: '', kind: '' };
    syncFilterControls(); saveActiveTab(); ui.viewport.scrollTop = 0; rebuildVisible();
  }
  function rebuildVisible() {
    const searching = Boolean(ui.filter.value.trim());
    const entries = searching ? state.folderSearch?.entries || [] : state.entries;
    const roots = entries.filter(matchesFilters).sort(compare);
    state.visible = state.layoutMode === 'tree' && !searching ? flattenTree(roots) : roots;
    state.activeIndex = state.selectedPath ? state.visible.findIndex((entry) => entry.path === state.selectedPath) : -1;
    if (!state.loading && !state.searchPending) {
      const available = new Set(availableEntries().map(entry => entry.path));
      state.selectedPaths = state.selectedPaths.filter(item => available.has(item));
      if (state.selectedPath && !available.has(state.selectedPath)) state.selectedPath = state.selectedPaths.at(-1) || null;
      updateSelectionDetails();
    }
    const metrics = layoutMetrics();
    ui.spacer.style.height = `${(metrics.treeOffset || 0) + Math.ceil(state.visible.length / metrics.columns) * metrics.rowHeight}px`;
    if (!state.loading && ui.viewport.scrollTop > ui.spacer.offsetHeight) ui.viewport.scrollTop = Math.max(0, ui.spacer.offsetHeight - ui.viewport.clientHeight);
    updateEmpty();
    updateStatus();
    scheduleRender();
  }
  function renderRows() {
    ui.viewport.dataset.multiSelection = String(state.selectedPaths.length > 1);
    const metrics = layoutMetrics();
    const startRow = Math.max(0, Math.floor(Math.max(0, ui.viewport.scrollTop - (metrics.treeOffset || 0)) / metrics.rowHeight) - OVERSCAN);
    const rowCount = Math.ceil(ui.viewport.clientHeight / metrics.rowHeight) + OVERSCAN * 2;
    const start = startRow * metrics.columns;
    const end = Math.min(state.visible.length, (startRow + rowCount) * metrics.columns);
    const fragment = document.createDocumentFragment();
    if (state.layoutMode === 'tree' && ui.viewport.scrollTop < 140) {
      const root = document.createElement('div'); root.className = 'tree-root-node'; root.setAttribute('aria-label', `Tree root ${basename(state.currentPath)}`);
      const icon = document.createElement('span'); icon.className = 'file-icon folder'; icon.append(makeIcon('folder'));
      const label = document.createElement('strong'); label.textContent = basename(state.currentPath); root.append(icon, label); fragment.append(root);
    }
    for (let index = start; index < end; index++) {
      const entry = state.visible[index];
      const selected = state.selectedPaths.includes(entry.path);
      const row = document.createElement('div');
      row.className = `file-row${selected ? ' selected' : ''}${state.selectedPaths.length <= 1 && index === state.activeIndex && document.activeElement === ui.viewport ? ' focused' : ''}${state.layoutMode.includes('icons') ? ' icon-layout' : ''}${state.layoutMode === 'tree' ? ' tree-row' : ''}`;
      row.id = `file-row-${index}`;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', selected ? 'true' : 'false');
      row.setAttribute('aria-posinset', String(index + 1));
      row.setAttribute('aria-setsize', String(state.visible.length));
      row.setAttribute('aria-label', `${entry.name}, ${kindOf(entry)}${entry.isDirectory ? '' : `, ${formatSize(entry.size)}`}`);
      row.style.position = 'absolute';
      row.style.top = `${(metrics.treeOffset || 0) + Math.floor(index / metrics.columns) * metrics.rowHeight}px`;
      if (fontSizeIncrease()) row.style.height = `${metrics.rowHeight}px`;
      row.style.left = state.layoutMode === 'tree' ? `${24 + (Number(entry._treeDepth) || 0) * 34}px` : metrics.columns > 1 ? `${(index % metrics.columns) * metrics.itemWidth}px` : '0';
      row.style.right = metrics.columns > 1 ? 'auto' : state.layoutMode === 'tree' ? '12px' : '0';
      row.style.width = metrics.columns > 1 ? `${metrics.itemWidth}px` : '';
      if (state.layoutMode === 'tree') row.style.setProperty('--tree-depth', String(Number(entry._treeDepth) || 0));
      row.dataset.index = String(index);
      row.dataset.path = entry.path;
      row.draggable = false;
      const name = document.createElement('span'); name.className = 'file-name';
      if (state.layoutMode === 'tree' && !ui.filter.value.trim()) {
        const indent = document.createElement('span'); indent.className = 'tree-spacer'; indent.style.width = `${Math.max(0, Number(entry._treeDepth) || 0) * 18}px`; name.append(indent);
        if (entry.isDirectory && !entry.isSymlink) {
          const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'tree-toggle'; toggle.dataset.treePath = entry.path; toggle.setAttribute('aria-label', `${state.treeExpanded.has(entry.path) ? 'Collapse' : 'Expand'} ${entry.name}`); toggle.textContent = state.treeLoading.has(entry.path) ? '…' : state.treeExpanded.has(entry.path) ? '⌄' : '›'; name.append(toggle);
        } else { const gap = document.createElement('span'); gap.className = 'tree-spacer'; gap.style.width = '19px'; name.append(gap); }
      }
      const icon = document.createElement('span'); icon.className = `file-icon ${iconOf(entry)}`;
      icon.dataset.path = entry.path; icon.setAttribute('aria-hidden', 'true'); setEntryIcon(icon, entry); if (!applyImageThumbnail(entry, icon) && !applyVideoThumbnail(entry, icon)) applySystemIcon(entry, icon);
      const label = document.createElement('span'); label.className = 'file-name-text'; label.textContent = entry.name;
      if (ui.filter.value.trim()) row.title = entry.snippet ? `${entry.path}\n${entry.snippet}` : entry.path;
      const favorite = document.createElement('button'); favorite.type = 'button'; favorite.className = `favorite-toggle${state.favorites.has(entry.path) ? ' active' : ''}`; favorite.dataset.favoritePath = entry.path; favorite.setAttribute('aria-label', `${state.favorites.has(entry.path) ? 'Remove' : 'Add'} ${entry.name} ${state.favorites.has(entry.path) ? 'from' : 'to'} Sorlo Favorites`); favorite.title = favorite.getAttribute('aria-label'); favorite.textContent = state.favorites.has(entry.path) ? '★' : '☆';
      const access = document.createElement('button'); access.type = 'button'; access.className = `ask-access-toggle${state.askAllowed.has(entry.path) ? ' active' : ''}`; access.dataset.askAccessPath = entry.path;
      setAccessIcon(access, state.askAllowed.has(entry.path)); access.setAttribute('aria-label', `${state.askAllowed.has(entry.path) ? 'Block' : 'Allow'} ${entry.name} in Ask Sorlo`); access.title = access.getAttribute('aria-label'); access.setAttribute('aria-pressed', String(state.askAllowed.has(entry.path)));
      name.append(icon, label, favorite, access);
      const modified = document.createElement('span'); modified.className = 'file-meta'; modified.dataset.column = 'modified'; modified.textContent = formatDate(entry.modified);
      const kind = document.createElement('span'); kind.className = 'file-meta'; kind.dataset.column = 'kind'; kind.textContent = kindOf(entry);
      const size = document.createElement('span'); size.className = 'file-meta file-size'; size.textContent = entry.isDirectory ? '—' : formatSize(entry.size);
      row.append(name, modified, kind, size);
      fragment.append(row);
    }
    ui.rows.replaceChildren(fragment);
    if (state.activeIndex >= start && state.activeIndex < end) ui.viewport.setAttribute('aria-activedescendant', `file-row-${state.activeIndex}`);
    else ui.viewport.removeAttribute('aria-activedescendant');
  }
  function updateEmpty() {
    const noRows = state.visible.length === 0;
    ui.empty.hidden = !noRows;
    if (!noRows) return;
    const filtered = ui.filter.value.trim() || state.filters.from || state.filters.to || state.filters.kind;
    ui.empty.firstElementChild.textContent = state.error ? `Cannot open this folder: ${state.error}` : state.loading ? 'Loading files…' : state.searchError ? `Search failed: ${state.searchError}` : state.searchPending ? 'Searching folders…' : filtered ? 'No items match the active search and filters.' : state.currentPath ? 'This folder is empty.' : 'Choose a location to browse files.';
  }
  function updateStatus() {
    const shown = state.visible.length;
    const filtered = ui.filter.value.trim() || state.filters.from || state.filters.to || state.filters.kind;
    ui.status.textContent = state.error ? `Error: ${state.error}` : state.loading ? `Loading ${state.entries.length.toLocaleString()} items…` : state.searchPending ? 'Searching folders…' : state.searchError ? `Search failed: ${state.searchError}` : state.folderSearch?.limited || state.folderSearch?.skipped ? 'Search was incomplete. Some folders were skipped or a search limit was reached.' : state.truncated && !filtered ? 'Folder listing was limited. Refresh or narrow the location.' : state.watchError ? `Live updates unavailable: ${state.watchError}` : 'Ready';
    ui.count.textContent = `${shown.toLocaleString()} item${shown === 1 ? '' : 's'}${filtered ? ' shown' : ''}`;
    if (state.currentPath) ui.subtitle.textContent = `${shown.toLocaleString()} item${shown === 1 ? '' : 's'}${state.loading ? ' loading' : ''}`;
    updateCommandState();
  }
  function updateCommandState() {
    const selected = availableEntries().filter(entry => state.selectedPaths.includes(entry.path) && !entry.error);
    ui.newFolder.disabled = !state.currentPath || state.loading;
    ui.commandCopy.disabled = selected.length === 0;
    ui.commandPaste.disabled = !state.currentPath || !state.clipboardEntries.length;
    ui.commandRename.disabled = selected.length !== 1;
    ui.commandRefresh.disabled = !state.currentPath;
  }
  function updateNavigation() {
    ui.back.disabled = state.historyIndex <= 0;
    ui.forward.disabled = state.historyIndex >= state.history.length - 1;
    ui.up.disabled = !parentPath(state.currentPath);
    ui.commandRefresh.disabled = !state.currentPath;
    for (const button of ui.places.querySelectorAll('.place')) {
      const active = button.dataset.path === state.currentPath;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'location'); else button.removeAttribute('aria-current');
    }
  }
  function showDetails(entry) {
    clearTimeout(folderDetailsTimer);
    if (!entry) {
      state.previewId++; ui.details.replaceChildren();
      const box = document.createElement('div'); box.className = 'detail-placeholder'; box.setAttribute('aria-hidden', 'true'); box.textContent = '◇';
      const text = document.createElement('p'); text.textContent = 'Select a file or folder to see its details.';
      ui.details.append(box, text); ui.filePreview.dataset.state = 'empty'; ui.filePreview.textContent = 'Select one item to preview it inside Sorlo.'; return;
    }
    ui.details.replaceChildren();
    const icon = document.createElement('div'); icon.className = `detail-icon ${iconOf(entry)}`; icon.setAttribute('aria-hidden', 'true'); setEntryIcon(icon, entry);
    const title = document.createElement('div'); title.className = 'detail-name'; title.textContent = entry.name;
    const dl = document.createElement('dl'); dl.className = 'detail-grid';
    const fields = [['Type', kindOf(entry)], ['Size', entry.isDirectory ? 'Calculating…' : formatSize(entry.size)], ['Modified', formatDate(entry.modified)], ['Path', entry.path], ['Link', entry.isSymlink ? 'Yes' : 'No']];
    let sizeValue;
    if (entry.error) fields.push(['Error', errorText(entry.error)]);
    if (state.favorites.has(entry.path)) fields.push(['Favorite', '★ Starred']);
    const viewed = state.interactions[entry.path]; if (viewed) fields.push(['Last viewed in Sorlo', formatDate(viewed)]);
    for (const [label, value] of fields) {
      const dt = document.createElement('dt'); dt.textContent = label;
      const dd = document.createElement('dd'); dd.textContent = value;
      if (label === 'Size') sizeValue = dd;
      dl.append(dt, dd);
    }
    ui.details.append(icon, title, dl);
    void renderFilePreview(entry);
    if (!entry.isDirectory || paneMode) return;

    const rename = document.createElement('button');
    rename.type = 'button';
    rename.className = 'folder-details-rename';
    rename.textContent = 'Rename';
    const sourceFrame = state.sharedSelectionFrame;
    rename.addEventListener('click', () => {
      if (sourceFrame) sourceFrame.postMessage({ type: 'morrow-rename-selection', path: entry.path }, '*');
      else openRename(entry);
    });
    const heading = document.createElement('h3');
    heading.textContent = 'Contents';
    const contents = document.createElement('div');
    contents.className = 'folder-details-contents';
    contents.setAttribute('aria-live', 'polite');
    contents.textContent = 'Reading folder…';
    ui.details.append(rename, folderIconPicker(entry, icon), heading, contents);

    folderDetailsTimer = setTimeout(async () => {
      try {
        const result = await api.inspectFolder(entry.path);
        if (!contents.isConnected) return;
        const partial = result.limited || result.incomplete;
        sizeValue.textContent = partial ? `At least ${formatSize(result.size)} (partial)` : formatSize(result.size);
        const list = document.createElement('ul');
        for (const child of result.children) {
          const item = document.createElement('li');
          item.textContent = child.isDirectory ? `${child.name} (folder)` : child.name;
          list.append(item);
        }
        contents.replaceChildren();
        if (list.childElementCount) contents.append(list);
        if (result.contentsLimited || !list.childElementCount) {
          const note = document.createElement('p');
          note.textContent = result.contentsLimited ? 'Only a preview of the contents is shown.' : 'This folder is empty.';
          contents.append(note);
        }
      } catch (error) {
        if (!contents.isConnected) return;
        sizeValue.textContent = 'Unavailable';
        contents.textContent = errorText(error, 'Folder contents could not be read.');
      }
    }, 200);
  }
  function renderPreviewData(container, preview) {
    container.replaceChildren();
    if (!preview) { container.textContent = 'Preview unavailable.'; return; }
    const addHeader = (label, note) => {
      const header = document.createElement('div'); header.className = 'preview-format-row';
      const badge = document.createElement('span'); badge.className = 'preview-format-badge'; badge.textContent = label;
      const detail = document.createElement('span'); detail.textContent = note || 'Local read-only preview';
      header.append(badge, detail); container.append(header);
    };
    const addPlatformThumbnail = (dataUrl, alt) => {
      if (!dataUrl) return false;
      const frame = document.createElement('div'); frame.className = 'document-thumbnail';
      const image = document.createElement('img'); image.src = dataUrl; image.alt = alt; frame.append(image); container.append(frame); return true;
    };
    if (preview.type === 'text') {
      addHeader('TEXT', preview.truncated ? 'First 1 MB · local read-only preview' : 'Local read-only preview');
      const pre = document.createElement('pre'); pre.textContent = preview.text || ''; container.append(pre);
      if (preview.truncated) { const note = document.createElement('p'); note.textContent = 'Preview limited to the first 1 MB.'; container.append(note); }
    } else if (preview.type === 'image') {
      addHeader(preview.format || 'IMAGE', preview.width && preview.height ? `${preview.width} × ${preview.height} pixels` : 'Local read-only preview');
      const controls = document.createElement('div'); controls.className = 'preview-controls';
      const zoomOut = document.createElement('button'); zoomOut.type = 'button'; zoomOut.textContent = '−'; zoomOut.setAttribute('aria-label', 'Zoom image out');
      const reset = document.createElement('button'); reset.type = 'button'; reset.textContent = 'Fit'; reset.setAttribute('aria-label', 'Fit image to preview');
      const zoomIn = document.createElement('button'); zoomIn.type = 'button'; zoomIn.textContent = '+'; zoomIn.setAttribute('aria-label', 'Zoom image in');
      controls.append(zoomOut, reset, zoomIn); container.append(controls);
      const stage = document.createElement('div'); stage.className = 'image-preview-stage';
      const image = document.createElement('img'); image.src = preview.dataUrl; image.alt = 'Selected image preview'; stage.append(image); container.append(stage);
      let zoom = 1;
      const applyZoom = () => { image.style.width = zoom === 1 ? '' : `${Math.round(zoom * 100)}%`; image.style.maxWidth = zoom === 1 ? '100%' : 'none'; reset.textContent = zoom === 1 ? 'Fit' : `${Math.round(zoom * 100)}%`; };
      zoomOut.addEventListener('click', () => { zoom = Math.max(.25, zoom - .25); applyZoom(); });
      zoomIn.addEventListener('click', () => { zoom = Math.min(4, zoom + .25); applyZoom(); });
      reset.addEventListener('click', () => { zoom = 1; applyZoom(); });
    } else if (preview.type === 'video') {
      addHeader(preview.format || 'VIDEO');
      const video = document.createElement('video'); video.src = preview.dataUrl; video.controls = true; video.preload = 'metadata'; container.append(video);
    } else if (preview.type === 'audio') {
      addHeader(preview.format || 'AUDIO');
      const audio = document.createElement('audio'); audio.src = preview.dataUrl; audio.controls = true; audio.preload = 'metadata'; container.append(audio);
    } else if (preview.type === 'pdf') {
      addHeader('PDF', 'Platform-generated first-page thumbnail · local and read-only');
      if (!addPlatformThumbnail(preview.thumbnailDataUrl, 'First-page PDF thumbnail')) {
        const message = document.createElement('p'); message.className = 'preview-message'; message.textContent = 'Sorlo recognized this PDF, but this system did not provide a safe first-page thumbnail. Use Open to view the complete document.'; container.append(message);
      }
      const note = document.createElement('p'); note.className = 'preview-fidelity'; note.textContent = 'This first implementation does not yet provide page navigation or text search.'; container.append(note);
    } else if (preview.type === 'document') {
      addHeader(preview.format, 'Reduced formatting · local read-only preview');
      addPlatformThumbnail(preview.thumbnailDataUrl, `${preview.format} document thumbnail`);
      if (preview.title || preview.author) { const meta = document.createElement('p'); meta.className = 'preview-document-meta'; meta.textContent = [preview.title, preview.author ? `by ${preview.author}` : ''].filter(Boolean).join(' · '); container.append(meta); }
      const article = document.createElement('article'); article.className = 'document-text-preview'; article.textContent = preview.text || 'No extractable document text was found.'; container.append(article);
      const note = document.createElement('p'); note.className = 'preview-fidelity'; note.textContent = `${preview.format} preview uses reduced formatting and disables active or remote content.${preview.truncated ? ' Extracted text was truncated.' : ''}`; container.append(note);
    } else if (preview.type === 'presentation') {
      addHeader(preview.format, `Reduced formatting · ${preview.slideCount} slide${preview.slideCount === 1 ? '' : 's'}`);
      addPlatformThumbnail(preview.thumbnailDataUrl, 'Presentation first-slide thumbnail');
      const slide = document.createElement('section'); slide.className = 'presentation-slide'; slide.setAttribute('aria-live', 'polite');
      const controls = document.createElement('div'); controls.className = 'preview-controls presentation-controls';
      const previous = document.createElement('button'); previous.type = 'button'; previous.textContent = '‹'; previous.setAttribute('aria-label', 'Previous slide');
      const position = document.createElement('span');
      const next = document.createElement('button'); next.type = 'button'; next.textContent = '›'; next.setAttribute('aria-label', 'Next slide');
      let index = 0;
      const renderSlide = () => { const current = preview.slides[index]; position.textContent = `Slide ${current.number} of ${preview.slideCount}`; slide.textContent = current.text; previous.disabled = index === 0; next.disabled = index === preview.slides.length - 1; };
      previous.addEventListener('click', () => { if (index > 0) { index--; renderSlide(); } });
      next.addEventListener('click', () => { if (index < preview.slides.length - 1) { index++; renderSlide(); } });
      controls.append(previous, position, next); container.append(controls, slide); renderSlide();
      const note = document.createElement('p'); note.className = 'preview-fidelity'; note.textContent = `Slide text is extracted locally. Animations, macros, embedded media, action links, and remote content do not run.${preview.truncated ? ' The bounded preview is incomplete.' : ''}`; container.append(note);
    } else if (preview.type === 'folder') {
      addHeader('FOLDER', 'Bounded local summary');
      const intro = document.createElement('p'); intro.textContent = `${preview.folders || 0} folders and ${preview.files || 0} files in the preview sample${preview.limited ? ' (limited)' : ''}.`;
      const list = document.createElement('ul'); list.className = 'folder-preview-list';
      for (const item of (preview.entries || []).slice(0, 12)) { const li = document.createElement('li'); li.textContent = `${item.isDirectory ? 'Folder' : item.kind || 'File'} · ${item.name}`; list.append(li); }
      container.append(intro, list);
    } else {
      addHeader(preview.format || (preview.type === 'error' ? 'PREVIEW ERROR' : 'UNSUPPORTED'));
      const message = document.createElement('p'); message.className = 'preview-message'; message.textContent = preview.message || preview.reason || 'This file type does not have an in-app preview yet.'; container.append(message);
    }
  }
  async function renderFilePreview(entry) {
    if (!prefs.get().previewEnabled) { state.previewId++; ui.filePreview.dataset.state = 'empty'; ui.filePreview.textContent = 'File previews are off in Settings.'; return; }
    const request = ++state.previewId; ui.filePreview.dataset.state = 'loading'; ui.filePreview.textContent = 'Loading preview…';
    try {
      const preview = await api.previewFile(entry.path); if (request !== state.previewId) return;
      ui.filePreview.dataset.state = preview?.type === 'error' ? 'error' : 'ready'; renderPreviewData(ui.filePreview, preview);
      if (preview?.type === 'error' && ['access-denied', 'missing'].includes(preview.code)) {
        const controls = document.createElement('div'); controls.className = 'preview-controls';
        const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Retry preview';
        retry.addEventListener('click', () => { if (state.assistantEntry?.path === entry.path) void renderFilePreview(entry); });
        controls.append(retry); ui.filePreview.append(controls);
      }
      if (!preview || ['unsupported', 'error'].includes(preview.type)) {
        const icon = document.createElement('div'); icon.className = `detail-icon ${iconOf(entry)}`; icon.setAttribute('aria-hidden', 'true'); icon.append(makeIcon(iconOf(entry))); ui.filePreview.prepend(icon);
      }
    } catch (error) { if (request === state.previewId) { ui.filePreview.dataset.state = 'empty'; ui.filePreview.textContent = errorText(error, 'Preview unavailable.'); } }
  }
  const summaryPermissionMessage = 'Sorlo doesn’t have permission to preview this item';
  function summaryPreviewError(error, fallback, prefix = '') {
    const message = errorText(error, fallback);
    return /\b(?:permission denied|access denied|operation not permitted|EACCES|EPERM)\b/i.test(message)
      ? summaryPermissionMessage
      : prefix + message;
  }
  function summaryFromPreview(entry, preview) {
    if (preview.type === 'folder') {
      const names = (preview.entries || []).slice(0, 6).map(item => item.name).join(', ');
      return `${entry.name} contains ${preview.folders || 0} folders and ${preview.files || 0} files in the local preview${preview.limited ? ', which was limited' : ''}.${names ? ` Visible items include ${names}.` : ''}`;
    }
    if (preview.type === 'text') {
      const clean = (preview.text || '').replace(/\s+/g, ' ').trim();
      const excerpt = clean.slice(0, 420);
      return excerpt ? `${entry.name} is a local ${kindOf(entry).toLocaleLowerCase()} file. Its opening text says: ${excerpt}${clean.length > excerpt.length ? '…' : ''}` : `${entry.name} is an empty or unreadable text file.`;
    }
    if (['image', 'video', 'audio'].includes(preview.type)) return `${entry.name} is a ${preview.type} file (${formatSize(entry.size)}), last modified ${formatDate(entry.modified)}. This local summary uses metadata only and does not perform visual or speech analysis.`;
    if (preview.type === 'document') { const clean = (preview.text || '').replace(/\s+/g, ' ').trim(); return `${entry.name} is a ${preview.format} document shown locally with reduced formatting.${clean ? ` Its opening text says: ${clean.slice(0, 420)}${clean.length > 420 ? '…' : ''}` : ' No extractable text was found.'}`; }
    if (preview.type === 'presentation') { const opening = preview.slides?.[0]?.text?.replace(/\s+/g, ' ').trim(); return `${entry.name} is a ${preview.format} presentation with ${preview.slideCount} slides. Sorlo extracted slide text locally with reduced formatting.${opening ? ` The first slide says: ${opening.slice(0, 320)}${opening.length > 320 ? '…' : ''}` : ''}`; }
    if (preview.type === 'pdf') return `${entry.name} is a PDF (${formatSize(entry.size)}). The quick preview shows file details.`;
    if (preview.type === 'error') return summaryPreviewError(preview.message, 'Preview unavailable.', `${entry.name} could not be previewed. `);
    return `${entry.name} is a ${kindOf(entry).toLocaleLowerCase()} item, ${formatSize(entry.size)}, last modified ${formatDate(entry.modified)}. ${preview.reason || 'No content summary is available for this format.'}`;
  }
  async function generateLocalSummary(entry, automatic = false) {
    if (!entry || automatic && !prefs.get().autoSummary) return;
    const id = ++state.summaryId;
    state.summaryPending = !automatic;
    ui.generateSummary.disabled = !automatic;
    ui.assistantSummary.textContent = automatic ? 'Loading quick preview…' : 'Generating a fuller summary on this device…';
    try {
      const result = automatic || entry.isDirectory || entry.isSymlink ? null : await api.localSummary(entry.path);
      if (id !== state.summaryId) return;
      if (result?.text) {
        const coverage = result.partial ? 'Local model summary · Partial text reviewed' : 'Local model summary';
        ui.assistantSummary.textContent = `${coverage}\n\n${result.text}\n\nSource · ${entry.name}`;
        const details = document.createElement('details');
        const heading = document.createElement('summary');
        heading.textContent = 'Review source excerpts';
        details.append(heading);
        for (const excerpt of result.evidence) {
          const label = document.createElement('strong');
          label.textContent = `[${excerpt.id}] ${excerpt.location}`;
          const text = document.createElement('p');
          text.textContent = excerpt.text;
          details.append(label, text);
        }
        ui.assistantSummary.append(details);
        return;
      }
      const preview = await api.previewFile(entry.path);
      if (id !== state.summaryId) return;
      const quickSummary = summaryFromPreview(entry, preview);
      ui.assistantSummary.textContent = result?.reason && quickSummary !== summaryPermissionMessage ? `${result.reason}\n\nQuick preview\n${quickSummary}` : quickSummary;
    } catch (error) {
      if (id === state.summaryId) ui.assistantSummary.textContent = summaryPreviewError(error, 'A local summary could not be created.');
    } finally {
      if (id === state.summaryId) {
        state.summaryPending = false;
        ui.generateSummary.disabled = false;
      }
    }
  }
  function updateAssistantEditor(entries) {
    const entry = entries.length === 1 ? entries[0] : null;
    if (entry?.path && entry.path === state.assistantEntry?.path) {
      state.assistantEntry = entry;
      return;
    }
    state.summaryId++;
    if (state.summaryPending) void api.localSummary(null).catch(() => {});
    state.summaryPending = false;
    state.assistantEntry = entry;
    ui.assistantNote.disabled = !entry; ui.saveNote.disabled = !entry; ui.generateSummary.disabled = !entry;
    ui.assistantNote.value = entry ? state.notes[entry.path] || '' : '';
    if (!entry) { ui.assistantSummary.textContent = entries.length > 1 ? 'Choose one item to create a summary.' : 'Select one item to create a summary.'; return; }
    if (state.notes[entry.path]) ui.assistantSummary.textContent = 'A personal note is saved for this item. You can still generate a separate local summary.';
    else if (prefs.get().autoSummary) void generateLocalSummary(entry, true);
    else ui.assistantSummary.textContent = 'Choose Generate local summary to create one.';
  }
  function showAssistantSelection(entries) {
    ui.selectionLabel.textContent = `SELECTED FILE${entries.length === 1 ? '' : 'S'} · ${entries.length}`;
    ui.assistantSelection.replaceChildren();
    ui.assistantSelection.classList.toggle('empty-selection', entries.length === 0);
    if (!entries.length) { ui.assistantSelection.textContent = 'Select files to see their context here.'; return; }
    for (const entry of entries.slice(0, 8)) {
      const line = document.createElement('div'); line.className = 'selected-card-line';
      const icon = document.createElement('span'); icon.className = `selected-card-icon ${iconOf(entry)}`; if (entry.isDirectory) icon.dataset.folderPath = entry.path; setEntryIcon(icon, entry);
      const body = document.createElement('div'); body.className = 'selected-card-text';
      const name = document.createElement('span'); name.className = 'selected-card-name'; name.textContent = entry.name;
      const meta = document.createElement('div'); meta.className = 'selected-card-meta'; meta.textContent = `${kindOf(entry)}${entry.isDirectory ? '' : ` · ${formatSize(entry.size)}`}`;
      body.append(name, meta); line.append(icon, body); ui.assistantSelection.append(line);
    }
    if (entries.length > 8) { const more = document.createElement('div'); more.className = 'selected-card-more'; more.textContent = `+${entries.length - 8} more`; ui.assistantSelection.append(more); }
  }
  function updateSelectionDetails() {
    ui.viewport.dataset.multiSelection = String(state.selectedPaths.length > 1);
    const selected = availableEntries().filter(entry => state.selectedPaths.includes(entry.path));
    updateCommandState();
    if (paneMode && document.hasFocus()) window.parent.postMessage({ type: 'morrow-pane-selection', entries: selected, folder: state.currentPath }, '*');
    if (!paneMode && document.hasFocus()) state.sharedSelectionFrame = null;
    renderSharedSelection(selected);
  }
  function renderSharedSelection(selected) {
    const files = selected.filter(entry => !entry.isDirectory).length;
    const folders = selected.length - files;
    $('widget-selection').textContent = `${files.toLocaleString()} ${files === 1 ? 'file' : 'files'} selected${folders ? ` · ${folders.toLocaleString()} ${folders === 1 ? 'folder' : 'folders'}` : ''}`;
    clearTimeout(folderDetailsTimer);
    state.previewId++;
    chat?.selection(selected);
    showAssistantSelection(selected);
    updateAssistantEditor(selected);
    if (selected.length <= 1) { showDetails(selected[0] || null); return; }
    state.previewId++; ui.filePreview.dataset.state = 'empty'; ui.filePreview.textContent = 'Select one item to preview it inside Sorlo.';
    ui.details.replaceChildren();
    const title = document.createElement('div'); title.className = 'multi-selection-title'; title.textContent = `${selected.length} items selected`;
    const size = selected.reduce((total, entry) => total + (Number(entry.size) || 0), 0);
    const detail = document.createElement('p'); detail.textContent = `${selected.filter(entry => entry.isDirectory).length} folders · ${selected.filter(entry => !entry.isDirectory).length} files${size ? ` · ${formatSize(size)}` : ''}`;
    ui.details.append(title, detail);
  }
  function showPane(pane) {
    const tabs = [[ui.assistantTab, 'assistant'], [ui.fileDetailsTab, 'details'], [$('assistant-notes-tab'), 'notes']];
    $('ask-chat').hidden = pane !== 'assistant';
    ui.assistantView.classList.toggle('hidden', pane !== 'notes');
    ui.assistantFooter.classList.toggle('hidden', pane !== 'notes');
    ui.fileDetailsView.classList.toggle('hidden', pane !== 'details');
    for (const [tab, name] of tabs) {
      tab.classList.toggle('active', pane === name);
      if (pane === name) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
  }
  function revealDetails() {
    ui.workspace.classList.remove('details-hidden');
    ui.toggleDetails.setAttribute('aria-expanded', 'true');
    syncAssistantRail();
    showPane('details');
  }
  function selectIndex(index, focus = false, options = {}) {
    if (index < 0 || index >= state.visible.length) return;
    const entry = state.visible[index];
    if (options.range) {
      let anchorIndex = state.visible.findIndex(item => item.path === state.selectionAnchorPath);
      if (anchorIndex < 0) anchorIndex = state.activeIndex >= 0 ? state.activeIndex : index;
      const range = state.visible.slice(Math.min(anchorIndex, index), Math.max(anchorIndex, index) + 1).map(item => item.path);
      state.selectedPaths = options.additive ? [...new Set([...state.selectedPaths, ...range])] : range;
    } else if (options.toggle) {
      state.selectedPaths = state.selectedPaths.includes(entry.path) ? state.selectedPaths.filter(item => item !== entry.path) : [...state.selectedPaths, entry.path];
      state.selectionAnchorPath = entry.path;
    } else {
      state.selectedPaths = [entry.path];
      state.selectionAnchorPath = entry.path;
    }
    state.activeIndex = index;
    state.selectedPath = entry.path;
    if (focus) ui.viewport.focus();
    updateSelectionDetails(); saveActiveTab();
    if (focus && entry.isDirectory && state.selectedPaths.length === 1 && state.selectedPaths[0] === entry.path && !paneMode) {
      revealDetails();
    }
    const metrics = layoutMetrics();
    const top = (metrics.treeOffset || 0) + Math.floor(index / metrics.columns) * metrics.rowHeight, bottom = top + metrics.rowHeight;
    if (top < ui.viewport.scrollTop) ui.viewport.scrollTop = top;
    else if (bottom > ui.viewport.scrollTop + ui.viewport.clientHeight) ui.viewport.scrollTop = bottom - ui.viewport.clientHeight;
    scheduleRender();
  }
  async function activate(entry) {
    if (!entry) return;
    rememberInteraction(entry.path);
    try {
      const result = await api.openPath(entry.path);
      if (result?.directory) navigate(result.path || entry.path);
    } catch (error) { state.error = errorText(error); updateStatus(); }
  }
  function enabledMenuItems() { return [...ui.contextMenu.querySelectorAll('[role="menuitem"]:not(:disabled):not([hidden])')]; }
  function filterContextMenu(query = '') {
    const normalized = query.trim().toLocaleLowerCase();
    const actions = [...ui.contextMenu.querySelectorAll('[data-menu-action]')];
    for (const action of actions) action.hidden = !!normalized && !action.textContent.toLocaleLowerCase().includes(normalized);
    const children = [...ui.contextMenu.children];
    for (const label of children.filter(child => child.classList.contains('context-menu-label'))) {
      const start = children.indexOf(label) + 1;
      const end = children.slice(start).findIndex(child => child.classList.contains('context-menu-label'));
      const group = children.slice(start, end < 0 ? children.length : start + end);
      label.hidden = !!normalized && !group.some(child => child.matches?.('[data-menu-action]:not([hidden])'));
    }
    for (const separator of children.filter(child => child.classList.contains('context-menu-separator'))) {
      const index = children.indexOf(separator);
      const before = children.slice(0, index).some(child => child.matches?.('[data-menu-action]:not([hidden])'));
      const after = children.slice(index + 1).some(child => child.matches?.('[data-menu-action]:not([hidden])'));
      separator.hidden = !!normalized && !(before && after);
    }
    ui.contextEmpty.hidden = actions.some(action => !action.hidden);
  }
  function closeContextMenu(restoreFocus = false) {
    clearTimeout(state.submenuCloseTimer); state.submenuCloseTimer = null;
    if (ui.contextMenu.hidden && ui.folderMenu.hidden && ui.layoutMenu.hidden && ui.zipMenu.hidden && ui.tabMenu.hidden && ui.sortMenu.hidden) return;
    ui.contextMenu.hidden = true; ui.folderMenu.hidden = true; ui.layoutMenu.hidden = true; ui.zipMenu.hidden = true; ui.tabMenu.hidden = true; ui.sortMenu.hidden = true; ui.folderMenu.querySelector('[data-folder-action="layout"]')?.setAttribute('aria-expanded', 'false'); ui.commandLayout?.setAttribute('aria-expanded', 'false'); ui.commandSort?.setAttribute('aria-expanded', 'false'); ui.contextMenu.querySelector('[data-menu-action="zip"]')?.setAttribute('aria-expanded', 'false'); state.contextEntry = null; state.contextTabId = null; state.contextDockTab = null; state.contextKeyboard = false;
    if (restoreFocus) ui.viewport.focus();
  }
  function openContextMenu(entry, x, y, keyboard = false) {
    if (!entry) return;
    closeContextMenu();
    state.contextEntry = entry; state.contextKeyboard = keyboard;
    const newTab = ui.contextMenu.querySelector('[data-menu-action="new-tab"]');
    const newWindow = ui.contextMenu.querySelector('[data-menu-action="new-window"]');
    ui.contextMenu.querySelector('[data-menu-action="trash"]').disabled = Boolean(entry.error || entry.isSymlink);
    const openWith = ui.contextMenu.querySelector('[data-menu-action="open-with"]');
    newTab.disabled = !entry.isDirectory || entry.isSymlink;
    newTab.title = newTab.disabled ? 'Available for folders' : '';
    newWindow.disabled = !entry.isDirectory || entry.isSymlink;
    newWindow.title = newWindow.disabled ? 'Available for folders' : '';
    openWith.disabled = entry.isDirectory;
    openWith.title = openWith.disabled ? 'Available for files' : '';
    ui.favoriteLabel.textContent = state.favorites.has(entry.path) ? 'Remove from Favorites' : 'Add to Favorites';
    ui.contextSearch.value = ''; filterContextMenu();
    ui.contextMenu.hidden = false;
    ui.contextMenu.style.left = '0px'; ui.contextMenu.style.top = '0px';
    const rect = ui.contextMenu.getBoundingClientRect();
    ui.contextMenu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 8))}px`;
    ui.contextMenu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 8))}px`;
    ui.contextSearch.focus();
  }
  function openFolderMenu(x, y, keyboard = false) {
    if (!state.currentPath) return;
    closeContextMenu();
    const selected = availableEntries().filter(entry => state.selectedPaths.includes(entry.path));
    const copy = ui.folderMenu.querySelector('[data-folder-copy]');
    const paste = ui.folderMenu.querySelector('[data-folder-paste]');
    copy.disabled = selected.length === 0;
    copy.title = selected.length ? '' : 'Select one or more items to copy';
    paste.disabled = state.clipboardEntries.length === 0;
    paste.title = paste.disabled ? 'Copy one or more items first' : '';
    ui.folderMenu.hidden = false;
    ui.folderMenu.style.left = '0px'; ui.folderMenu.style.top = '0px';
    const rect = ui.folderMenu.getBoundingClientRect();
    ui.folderMenu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 8))}px`;
    ui.folderMenu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 8))}px`;
    if (keyboard) ui.folderMenu.querySelector('[role="menuitem"]')?.focus();
  }
  function openTabMenu(tabId, x, y, keyboard = false) {
    const tab = state.tabs.find(candidate => candidate.id === tabId);
    if (!tab) return;
    closeContextMenu(); state.contextTabId = tabId;
    ui.tabMenu.querySelector('[data-tab-action="close-pane"]').hidden = !paneMode;
    ui.tabMenu.querySelector('[data-tab-action="close"]').disabled = state.tabs.length === 1 && !paneMode && !ui.workspace.querySelector('.pane-frame');
    ui.tabMenu.querySelector('[data-tab-action="close-right"]').disabled = state.tabs.findIndex(candidate => candidate.id === tabId) === state.tabs.length - 1;
    ui.tabMenu.hidden = false; ui.tabMenu.style.left = '0px'; ui.tabMenu.style.top = '0px';
    const rect = ui.tabMenu.getBoundingClientRect();
    ui.tabMenu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 8))}px`;
    ui.tabMenu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 8))}px`;
    if (keyboard) ui.tabMenu.querySelector('[role="menuitem"]:not(:disabled)')?.focus();
  }
  function openDockTabMenu(pane, tab, x, y) {
    closeContextMenu(); state.contextDockTab = { pane, tab };
    ui.tabMenu.querySelector('[data-tab-action="close-others"]').disabled = true; ui.tabMenu.querySelector('[data-tab-action="close-right"]').disabled = true;
    ui.tabMenu.hidden = false; ui.tabMenu.style.left = '0px'; ui.tabMenu.style.top = '0px'; const rect = ui.tabMenu.getBoundingClientRect();
    ui.tabMenu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 8))}px`; ui.tabMenu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 8))}px`;
  }
  function openLayoutMenu(anchor) {
    const source = anchor.getBoundingClientRect();
    ui.folderMenu.querySelector('[data-folder-action="layout"]')?.setAttribute('aria-expanded', 'true'); anchor.setAttribute('aria-expanded', 'true');
    ui.layoutMenu.hidden = false;
    ui.layoutMenu.style.left = `${Math.min(window.innerWidth - 230, source.right + 4)}px`;
    ui.layoutMenu.style.top = `${Math.min(window.innerHeight - 180, source.top)}px`;
    ui.layoutMenu.querySelectorAll('[data-layout-action]').forEach(item => item.setAttribute('aria-checked', String(item.dataset.layoutAction === state.layoutMode)));
  }
  function openSortMenu(anchor) {
    closeContextMenu();
    const source = anchor.getBoundingClientRect();
    anchor.setAttribute('aria-expanded', 'true'); ui.sortMenu.hidden = false;
    ui.sortMenu.style.left = `${Math.max(8, Math.min(window.innerWidth - 230, source.right - 180))}px`;
    ui.sortMenu.style.top = `${Math.min(window.innerHeight - 180, source.bottom + 4)}px`;
    ui.sortMenu.querySelectorAll('[data-command-sort]').forEach(item => item.setAttribute('aria-checked', String(item.dataset.commandSort === state.sortKey)));
  }
  function openZipMenu(anchor, entry) {
    const source = anchor.getBoundingClientRect();
    const archive = !!entry && !entry.isDirectory && ['zip', '7z', 'rar', 'tar', 'gz'].includes(entry.name.split('.').pop()?.toLocaleLowerCase());
    anchor.setAttribute('aria-expanded', 'true');
    ui.zipMenu.querySelector('[data-zip-action="open"]').disabled = !archive;
    ui.zipMenu.hidden = false;
    ui.zipMenu.style.left = `${Math.min(window.innerWidth - 230, source.right + 4)}px`;
    ui.zipMenu.style.top = `${Math.min(window.innerHeight - 120, source.top)}px`;
  }
  function clearSubmenuClose() { clearTimeout(state.submenuCloseTimer); state.submenuCloseTimer = null; }
  function scheduleSubmenuClose(menu, trigger) {
    clearSubmenuClose();
    state.submenuCloseTimer = setTimeout(() => {
      if (menu.matches(':hover') || trigger.matches(':hover')) return;
      menu.hidden = true; trigger.setAttribute('aria-expanded', 'false');
    }, 160);
  }
  function closeTabs(ids) {
    const keep = new Set(ids);
    if (!keep.size || keep.size >= state.tabs.length) return;
    const activeRemoved = keep.has(state.activeTabId);
    for (const tab of state.tabs.filter(candidate => keep.has(candidate.id))) {
      state.closedTabs.unshift({ ...tab, history: tab.history.slice(), selectedPaths: tab.selectedPaths.slice(), index: state.tabs.indexOf(tab) });
    }
    state.closedTabs.length = Math.min(state.closedTabs.length, 12); $('reopen-tab').disabled = false;
    state.tabs = state.tabs.filter(tab => !keep.has(tab.id));
    if (activeRemoved) switchTab(state.tabs[Math.min(state.tabs.length - 1, 0)].id);
    else renderTabs();
  }
  function openFolderTasks(entry) {
    const scope = entry?.isDirectory ? entry.path : entry ? parentPath(entry.path) : state.currentPath;
    const samples = entry && !entry.isDirectory && !entry.isSymlink ? [entry.path] : [];
    if (paneMode) window.parent.postMessage({ type: 'sorlo-open-tasks', scope, samples }, '*');
    else window.sorloTasks?.open({ scope, samples });
  }
  function openRename(entry) {
    if (!entry || entry.error) return;
    state.renameEntry = entry; state.renameReturnFocus = document.activeElement;
    ui.renameInput.value = entry.name; ui.renameError.hidden = true; ui.renameModal.hidden = false;
    ui.renameInput.focus(); ui.renameInput.select();
  }
  function openNewFolder() {
    if (!state.currentPath) return;
    state.newFolderPath = state.currentPath; state.renameEntry = null; state.renameReturnFocus = document.activeElement;
    $('rename-title').textContent = 'New folder'; document.querySelector('label[for="rename-input"]').textContent = 'Folder name'; ui.renameInput.value = 'New folder'; ui.renameError.hidden = true; ui.renameModal.hidden = false;
    ui.renameInput.focus(); ui.renameInput.select();
  }
  function closeRename() {
    ui.renameModal.hidden = true; state.renameEntry = null; state.newFolderPath = null; state.paneDialog = null; $('rename-title').textContent = 'Rename'; document.querySelector('label[for="rename-input"]').textContent = 'New name';
    if (state.renameReturnFocus?.isConnected) state.renameReturnFocus.focus(); else ui.viewport.focus();
  }
  async function confirmRename() {
    const entry = state.renameEntry;
    const destination = state.newFolderPath;
    const paneDialog = state.paneDialog;
    if (!entry && !destination) return;
    try {
      ui.renameConfirm.disabled = true;
      const result = destination ? await api.createFolder(destination, ui.renameInput.value) : await api.renameItem(entry.path, ui.renameInput.value);
      state.pendingSelectionPath = result.destination;
      ui.status.textContent = destination ? `Created “${basename(result.destination)}”.` : result.status === 'unchanged' ? 'Name is unchanged.' : `Renamed to “${basename(result.destination)}”.`;
      closeRename();
      if (paneDialog) { state.paneDialog = null; if (paneDialog.pane.tabs.some(tab => tab.id === paneDialog.pane.activeId && tab.path === paneDialog.path)) paneDialog.pane.load(paneDialog.path); }
      else scan(state.currentPath, true);
    } catch (error) { ui.renameError.textContent = errorText(error, destination ? 'The folder could not be created.' : 'The item could not be renamed.'); ui.renameError.hidden = false; ui.renameInput.focus(); }
    finally { ui.renameConfirm.disabled = false; }
  }
  function copyEntries(entries) {
    const copyable = entries.filter(entry => entry?.path && !entry.error).map(entry => ({ path: entry.path, name: entry.name, isDirectory: entry.isDirectory, isSymlink: entry.isSymlink }));
    if (!copyable.length) return;
    state.clipboardEntries = copyable;
    paneChannel?.postMessage({ type: 'clipboard', entries: copyable });
    updateCommandState();
    ui.status.textContent = copyable.length === 1 ? `Copied “${copyable[0].name}”. Choose Paste in a destination folder.` : `Copied ${copyable.length} items. Choose Paste in a destination folder.`;
  }
  async function pasteIntoCurrentFolder() {
    if (!state.currentPath || !state.clipboardEntries.length) return;
    const entries = state.clipboardEntries.slice();
    ui.status.textContent = entries.length === 1 ? `Copying “${entries[0].name}”…` : `Copying ${entries.length} items…`;
    try {
      const results = await api.copyItems(entries.map(entry => entry.path), state.currentPath);
      ui.status.textContent = results.length === 1 ? `Copied “${entries[0].name}”.` : `Copied ${results.length} items.`;
      scan(state.currentPath, true);
    } catch (error) { state.error = errorText(error, 'The items could not be copied.'); updateStatus(); }
  }
  paneChannel?.addEventListener('message', event => {
    if (event.data?.type === 'clipboard-request') { if (state.clipboardEntries.length) paneChannel.postMessage({ type: 'clipboard', entries: state.clipboardEntries }); return; }
    if (event.data?.type !== 'clipboard' || !Array.isArray(event.data.entries)) return;
    state.clipboardEntries = event.data.entries.filter(entry => typeof entry?.path === 'string').slice(0, 500);
    updateCommandState();
  });
  paneChannel?.postMessage({ type: 'clipboard-request' });
  async function runContextAction(action, entry) {
    if (!entry) return;
    if (action === 'zip') { openZipMenu(ui.contextMenu.querySelector('[data-menu-action="zip"]'), entry); return; }
    closeContextMenu();
    try {
      if (action === 'open') await activate(entry);
      else if (action === 'open-with' && !entry.isDirectory) { await api.openWith(entry.path); ui.status.textContent = `Choosing an app for “${entry.name}”.`; }
      else if (action === 'new-tab' && entry.isDirectory && !entry.isSymlink) createTab(entry.path, true);
      else if (action === 'new-window' && entry.isDirectory && !entry.isSymlink) { await api.openFolderWindow(entry.path); ui.status.textContent = `Opened “${entry.name}” in a new window.`; }
      else if (action === 'details') {
        if (paneMode) window.parent.postMessage({ type: 'morrow-show-details', entries: [entry] }, '*');
        else { if (ui.workspace.classList.contains('details-hidden')) { ui.workspace.classList.remove('details-hidden'); ui.commandDetails.setAttribute('aria-expanded', 'true'); syncAssistantRail(); } showPane('details'); showDetails(entry); }
      } else if (action === 'copy-path') {
        await api.copyPath(entry.path); ui.status.textContent = `Copied path for “${entry.name}”.`;
      } else if (action === 'copy') {
        const selected = availableEntries().filter(candidate => state.selectedPaths.includes(candidate.path));
        copyEntries(selected.length ? selected : [entry]);
      } else if (action === 'rename') {
        openRename(entry);
      } else if (action === 'trash') {
        const originalPath = state.currentPath;
        const result = await api.trashItem(entry.path);
        if (result === 'trashed' && state.currentPath === originalPath) {
          scan(originalPath, true);
        }
      } else if (action === 'favorite') {
        toggleFavorite(entry);
      } else if (action === 'reveal') {
        await api.revealPath(entry.path); ui.status.textContent = `Revealed “${entry.name}”.`;
      } else if (action === 'add-task') openFolderTasks(entry);
    } catch (error) { state.error = errorText(error, 'The action could not be completed.'); updateStatus(); }
  }
  function cancelCurrent() {
    clearTimeout(state.sortTimer); clearTimeout(state.watchTimer);
    cancelFolderSearch();
    if (typeof state.scanCancel === 'function') state.scanCancel();
    if (typeof state.watchCancel === 'function') state.watchCancel();
    state.scanCancel = state.watchCancel = null;
  }
  function scan(path, preserveSelection = false, retainView = preserveSelection) {
    const preservedScroll = retainView ? ui.viewport.scrollTop : 0;
    const preservedFocus = retainView && document.activeElement === ui.viewport;
    cancelCurrent();
    const generation = ++state.generation;
    let changedDuringScan = false;
    state.entries = []; state.visible = []; state.error = ''; state.watchError = ''; state.loading = true; state.total = null; state.truncated = false;
    if (!preserveSelection) { state.selectedPath = null; state.selectedPaths = []; state.selectionAnchorPath = null; state.activeIndex = -1; updateSelectionDetails(); ui.viewport.scrollTop = 0; }
    if (!retainView) rebuildVisible();
    try {
      try {
        state.watchCancel = api.watch(path, (notice) => {
          if (generation !== state.generation) return;
          if (notice.type === 'invalidate') {
            if (state.loading) changedDuringScan = true;
            else { clearTimeout(state.watchTimer); state.watchTimer = setTimeout(() => scan(path, true), 250); }
          } else if (notice.type === 'error') { state.watchError = errorText(notice.error); updateStatus(); }
        });
      } catch { /* A failed watcher does not block browsing. */ }
      const cancel = api.scan(path, (event) => {
        if (generation !== state.generation || path !== state.currentPath) return;
        if (event.type === 'start') { state.loading = true; rememberFolder(path); rememberInteraction(path); updateStatus(); updateEmpty(); }
        else if (event.type === 'chunk') { state.entries.push(...(event.entries || [])); if (!retainView) scheduleSort(); updateStatus(); }
        else if (event.type === 'end') {
          state.loading = false; state.total = event.total ?? state.entries.length; state.truncated = !!event.truncated;
          clearTimeout(state.sortTimer); if (ui.filter.value.trim()) void applyFilterControls(); else rebuildVisible();
          ui.viewport.scrollTop = state.pendingScrollTop || preservedScroll;
          state.pendingScrollTop = 0; scheduleRender();
          if (state.pendingSelectionPath) {
            const selectedIndex = state.visible.findIndex(entry => entry.path === state.pendingSelectionPath);
            state.pendingSelectionPath = null;
            if (selectedIndex >= 0) selectIndex(selectedIndex, false);
          }
          if (preservedFocus) ui.viewport.focus();
          if (changedDuringScan) { clearTimeout(state.watchTimer); state.watchTimer = setTimeout(() => scan(path, true), 250); }
        } else if (event.type === 'error') {
          state.loading = false; state.error = errorText(event.error); clearTimeout(state.sortTimer); rebuildVisible();
        }
      });
      state.scanCancel = typeof cancel === 'function' ? cancel : null;
    } catch (error) { state.loading = false; state.error = errorText(error); rebuildVisible(); }
  }
  function navigate(path, record = true) {
    if (!path) return;
    closeFolderSearch(false);
    closeContextMenu();
    if (record) { state.history = state.history.slice(0, state.historyIndex + 1); state.history.push(path); state.historyIndex = state.history.length - 1; }
    if (state.currentPath !== path) ui.filter.value = '';
    if (state.currentPath !== path) {
      state.currentPath = path;
      restoreFolderView(path);
    }
    escapeSafeText(ui.title, basename(path));
    ui.subtitle.textContent = 'Loading…'; ui.path.value = path;
    hidePathEditor();
    renderBreadcrumbs(path);
    state.treeChildren.clear(); state.treeExpanded.clear(); state.treeLoading.clear();
    ui.reviewStorage.hidden = !state.storagePaths.has(path);
    syncFilterControls();
    updateNavigation();
    saveActiveTab(); renderTabs();
    scan(path);
  }
  function revealChatSource(file) {
    const parent = parentPath(file);
    if (!parent) return;
    const index = state.currentPath === parent ? state.visible.findIndex(entry => entry.path === file) : -1;
    if (index >= 0) selectIndex(index, true);
    else {
      state.pendingSelectionPath = file;
      if (state.currentPath === parent) scan(parent, true);
      else navigate(parent);
    }
  }
  async function goToEnteredPath(path) {
    if (!path) return;
    try {
      const result = await api.openPath(path);
      if (result?.directory) navigate(result.path || path);
      hidePathEditor();
    } catch (error) { state.error = errorText(error); updateStatus(); ui.path.select(); }
  }
  let favoriteDragPath = null;
  let suppressFavoriteClickUntil = 0;
  function clearFavoriteDropMarker() {
    ui.places.querySelectorAll('.favorite-drop-before, .favorite-drop-after').forEach(item => item.classList.remove('favorite-drop-before', 'favorite-drop-after'));
  }
  async function reorderFavorite(source, target, after, restoreFocus = false) {
    try {
      const favorites = await api.reorderFavorite(source, target, after);
      applyFavorites(favorites); favoritesChannel?.postMessage(favorites);
      ui.status.textContent = 'Favorites order saved.';
      if (restoreFocus) [...ui.places.querySelectorAll('.favorite-place')].find(item => item.dataset.path === source)?.focus();
    } catch (error) {
      state.error = errorText(error, 'Favorites could not be reordered.'); updateStatus();
    }
  }
  function openSidebarLocation(action) {
    if (!window.sorloTasks?.closeForNavigation(action)) action();
  }
  function sortedFavorites() {
    const favorites = [...state.favorites];
    return favorites;
  }
  function favoriteGroup(path) { return sidebarPreferences.groups?.[path] || ''; }
  function renderPlaces(places) {
    displayedPlaces = places;
    syncSidebarSettings();
    const storage = places.find(place => place.group === 'Storage' && place.storage?.total > 0)?.storage;
    $('widget-storage').textContent = storage
      ? `${formatStorage(storage.free)} free of ${formatStorage(storage.total)}`
      : 'Storage information unavailable.';
    if (favoriteDragPath) return;
    const focusedFavorite = document.activeElement?.closest('.favorite-place')?.dataset.path;
    ui.places.replaceChildren();
    let previousGroup = null;
    let storageList = null;
    let favoritesRendered = false;
    const appendFavorites = () => {
      if (favoritesRendered) return; favoritesRendered = true;
      const heading = document.createElement('div'); heading.className = 'place-group sorlo-favorites-heading'; heading.textContent = 'Sorlo Favorites'; ui.places.append(heading);
      const favorites = sortedFavorites();
      if (!favorites.length) { const empty = document.createElement('div'); empty.className = 'favorite-empty'; empty.textContent = 'Use the star beside any item'; ui.places.append(empty); }
      const groups = new Map();
      for (const favorite of favorites) {
        const group = favoriteGroup(favorite);
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(favorite);
      }
      for (const [group, members] of groups) {
        if (group) {
          const label = document.createElement('div'); label.className = 'place-group favorite-group'; label.textContent = group; ui.places.append(label);
        }
        for (const favorite of members) {
          const button = document.createElement('button'); button.type = 'button'; button.className = 'place favorite-place'; button.dataset.path = favorite; button.title = favorite;
          const detail = state.favoriteDetails.get(favorite); const name = detail?.name || basename(favorite); const type = iconOf({ name, isDirectory: detail?.isDirectory, isSymlink: detail?.isSymlink });
          const entry = { path: favorite, name, isDirectory: Boolean(detail?.isDirectory), isSymlink: Boolean(detail?.isSymlink), kind: detail?.kind || 'Favorite', size: null, modified: null, error: detail?.available === false ? 'This favorite is currently unavailable.' : undefined };
          const icon = document.createElement('span'); icon.className = `favorite-type-icon file-icon ${type}`; icon.dataset.path = favorite; icon.append(makeIcon(type)); icon.setAttribute('aria-hidden', 'true');
          if (detail?.available && !detail.isDirectory && !detail.isSymlink) applySystemIcon({ ...detail, error: null }, icon);
          const label = document.createElement('span'); label.className = 'place-label'; label.textContent = name;
          const star = document.createElement('span'); star.className = 'favorite-reference-star'; star.textContent = '★'; star.setAttribute('aria-hidden', 'true');
          button.append(icon, label, star); button.setAttribute('aria-label', `${name}, ${detail?.kind || 'Favorite'}, Sorlo Favorite`);
          button.draggable = true;
          button.title = `${favorite}\nDrag to reorder; Alt+Up/Down to move`;
          button.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown');
          button.addEventListener('keydown', event => {
            if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault(); event.stopPropagation();
            const index = favorites.indexOf(favorite); const after = event.key === 'ArrowDown';
            const target = favorites[index + (after ? 1 : -1)];
            if (target) void reorderFavorite(favorite, target, after, true);
          });
          button.addEventListener('click', () => { if (Date.now() >= suppressFavoriteClickUntil) openSidebarLocation(() => { void activate(entry); }); });
          button.addEventListener('contextmenu', event => { event.preventDefault(); openContextMenu(entry, event.clientX, event.clientY); });
          ui.places.append(button);
        }
      }
    };
    for (const place of places) {
      if (!place?.path || sidebarPreferences.hidden?.includes(place.path)) continue;
      const group = place.group || 'Locations';
      if (group !== previousGroup) {
        if (previousGroup === 'This computer') appendFavorites();
        if (group === 'Storage') {
          const section = document.createElement('section'); section.className = 'storage-section';
          const heading = document.createElement('button'); heading.type = 'button'; heading.className = 'storage-heading'; heading.setAttribute('aria-expanded', String(state.storageExpanded));
          const icon = document.createElement('span'); icon.className = 'storage-heading-icon'; icon.textContent = '▰'; icon.setAttribute('aria-hidden', 'true');
          const label = document.createElement('span'); label.textContent = 'Storage';
          const chevron = document.createElement('span'); chevron.className = 'storage-chevron'; chevron.textContent = '⌄'; chevron.setAttribute('aria-hidden', 'true');
          heading.append(icon, label, chevron); heading.addEventListener('click', () => { state.storageExpanded = !state.storageExpanded; renderPlaces(places); updateNavigation(); });
          storageList = document.createElement('div'); storageList.className = 'storage-list'; storageList.hidden = !state.storageExpanded && !document.querySelector('.app-shell').classList.contains('sidebar-collapsed');
          section.append(heading, storageList); ui.places.append(section);
        } else { const heading = document.createElement('div'); heading.className = 'place-group'; heading.textContent = group; ui.places.append(heading); storageList = null; }
        previousGroup = group;
      }
      const isStorage = group === 'Storage';
      if (isStorage) state.storagePaths.add(place.path);
      const button = document.createElement('button'); button.type = 'button'; button.className = `place${isStorage ? ' storage-place' : ''}`; button.dataset.path = place.path; button.title = place.path;
      const icon = document.createElement('span'); icon.className = `place-icon ${place.icon || 'folder'}`; icon.setAttribute('aria-hidden', 'true');
      icon.append(makeIcon(['home', 'desktop', 'documents', 'downloads', 'pictures', 'music', 'videos', 'drive'].includes(place.icon) ? place.icon : 'folder'));
      if (isStorage && place.driveLetter) { const badge = document.createElement('span'); badge.className = 'drive-badge'; badge.textContent = place.driveLetter; icon.append(badge); }
      const label = document.createElement('span'); label.className = 'place-label'; label.textContent = place.name || basename(place.path); button.append(icon, label);
      button.setAttribute('aria-label', place.name || basename(place.path));
      if (isStorage && place.storage?.total > 0) {
        const used = Math.min(place.storage.total, Math.max(0, place.storage.used)); const percent = Math.round((used / place.storage.total) * 100);
        const meta = document.createElement('span'); meta.className = 'storage-meta'; meta.textContent = `${formatStorage(place.storage.free)} free of ${formatStorage(place.storage.total)}`;
        const meter = document.createElement('span'); meter.className = 'storage-meter'; meter.setAttribute('aria-hidden', 'true'); const fill = document.createElement('span'); fill.style.width = `${percent}%`; meter.append(fill);
        button.append(meta, meter); button.setAttribute('aria-label', `${place.name || basename(place.path)}, ${formatStorage(place.storage.free)} free of ${formatStorage(place.storage.total)}`);
      }
      button.addEventListener('click', () => openSidebarLocation(() => navigate(place.path))); (storageList || ui.places).append(button);
    }
    appendFavorites();
    if (focusedFavorite) [...ui.places.querySelectorAll('.favorite-place')].find(item => item.dataset.path === focusedFavorite)?.focus();
  }

  function removeTabInsertPreview() {
    const preview = ui.tabs.querySelector('.tab-insert-preview');
    if (!preview) { state.tabDropIndex = null; return; }
    preview.remove(); state.tabDropIndex = null;
  }
  function cancelTabHover() {
    clearTimeout(state.tabHoverTimer); state.tabHoverTimer = null; state.tabHoverId = null;
  }
  function scheduleTabHover(tabId) {
    if (!tabId || state.tabHoverId === tabId) return;
    cancelTabHover(); state.tabHoverId = tabId;
    if (tabId === state.activeTabId) return;
    state.tabHoverTimer = setTimeout(() => {
      state.tabHoverTimer = null;
      if (state.tabHoverId !== tabId || !state.dragEntries.length) return;
      const tab = state.tabs.find(candidate => candidate.id === tabId);
      if (!tab) return;
      switchTab(tabId);
      state.tabHoverId = tabId;
      ui.status.textContent = `Opened “${basename(tab.path)}” — keep dragging or release over the tab to move.`;
    }, 500);
  }
  function clearDropTargets() {
    cancelTabHover();
    document.querySelectorAll('.drop-target').forEach(element => element.classList.remove('drop-target'));
    ui.tabs.classList.remove('drop-ready');
    removeTabInsertPreview();
  }
  function showTabInsertPreview(event, folder) {
    const tabs = [...ui.tabs.querySelectorAll('.tab[data-tab-id]')];
    const pointerX = event.clientX;
    let index = tabs.findIndex(tab => pointerX < tab.getBoundingClientRect().left + tab.getBoundingClientRect().width / 2);
    if (index < 0) index = tabs.length;
    if (state.tabDropIndex === index && ui.tabs.querySelector('.tab-insert-preview')) return;
    ui.tabs.querySelector('.tab-insert-preview')?.remove();
    state.tabDropIndex = index;
    const preview = document.createElement('div'); preview.className = 'tab-insert-preview';
    preview.append(makeIcon('folder', 'tab-icon'));
    const label = document.createElement('span'); label.textContent = basename(folder.path); preview.append(label);
    const reference = tabs[index] || $('tab-drop-hint');
    ui.tabs.insertBefore(preview, reference);
  }
  function removeTabReorderPreview() {
    ui.tabs.querySelector('.tab-reorder-marker')?.remove(); state.tabDragIndex = null;
  }
  function showTabReorderPreview(pointerX) {
    if (!state.draggedTabId) return;
    let index = state.tabDragMetrics.findIndex(metric => pointerX < metric.midpoint);
    if (index < 0) index = state.tabDragMetrics.length;
    if (state.tabDragIndex === index && ui.tabs.querySelector('.tab-reorder-marker')) return;
    ui.tabs.querySelector('.tab-reorder-marker')?.remove(); state.tabDragIndex = index;
    const marker = document.createElement('div'); marker.className = 'tab-reorder-marker'; marker.setAttribute('aria-hidden', 'true');
    marker.dataset.index = String(index);
    const dragged = [...ui.tabs.querySelectorAll('.tab[data-tab-id]')].find(tab => tab.dataset.tabId === state.draggedTabId);
    marker.style.width = `${dragged?.getBoundingClientRect().width || 190}px`;
    const siblings = [...ui.tabs.querySelectorAll('.tab[data-tab-id]')].filter(tab => tab.dataset.tabId !== state.draggedTabId);
    ui.tabs.insertBefore(marker, siblings[index] || $('tab-drop-hint'));
  }
  function commitTabReorder() {
    const from = state.tabs.findIndex(tab => tab.id === state.draggedTabId);
    const to = state.tabDragIndex == null ? from : state.tabDragIndex;
    if (from >= 0 && to >= 0 && from !== to) { const [tab] = state.tabs.splice(from, 1); state.tabs.splice(to, 0, tab); }
  }
  function finishTabDrag() {
    if (!state.tabDragDropped && state.tabDragIndex != null && state.tabDragLastPoint) {
      const rect = ui.tabs.getBoundingClientRect();
      const point = state.tabDragLastPoint;
      if (point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom) commitTabReorder();
    }
    const dragged = ui.tabs.querySelector('.tab-dragging');
    dragged?.classList.remove('tab-dragging'); removeTabReorderPreview();
    state.suppressTabClickUntil = Date.now() + 180;
    state.draggedTabId = null; state.tabDragDropped = false; state.tabDragMetrics = []; state.tabDragLastPoint = null;
    renderTabs();
  }
  function removeDragGhost(clearPointer = true) {
    clearTimeout(state.dragGhostTimer); state.dragGhostTimer = null; state.dragPickupComplete = false; state.lastDragPoint = null;
    state.dragGhost?.remove(); state.dragGhost = null;
    state.nativeDragShim?.remove(); state.nativeDragShim = null;
    if (clearPointer) state.pointerPoint = null;
  }
  function positionDragGhost(clientX, clientY, immediate = false) {
    if (!state.dragGhost || !Number.isFinite(clientX) || !Number.isFinite(clientY) || clientX === 0 && clientY === 0) return;
    state.lastDragPoint = { x: clientX, y: clientY };
    state.dragGhost.style.left = `${clientX + 14}px`; state.dragGhost.style.top = `${clientY + 14}px`;
  }
  function showDragDestination(label, clientX, clientY) {
    if (!label) { ui.dragDestination.hidden = true; return; }
    ui.dragDestination.textContent = `Move to ${label}`;
    ui.dragDestination.style.left = `${clientX + 18}px`;
    ui.dragDestination.style.top = `${clientY - 30}px`;
    ui.dragDestination.hidden = false;
  }
  function clearDragDestination() { ui.dragDestination.hidden = true; ui.dragDestination.textContent = ''; }
  function createDragGhost(entries, row, event) {
    const grabPoint = state.pointerPoint; removeDragGhost(false);
    const first = entries[0];
    const ghost = document.createElement('div'); ghost.className = 'drag-ghost following'; ghost.style.visibility = 'hidden';
    const icon = document.createElement('span'); icon.className = `file-icon ${iconOf(first)}`; setEntryIcon(icon, first);
    const name = document.createElement('span'); name.className = 'drag-ghost-name'; name.textContent = first.name;
    ghost.append(icon, name);
    if (entries.length > 1) { const count = document.createElement('span'); count.className = 'drag-ghost-count'; count.textContent = String(entries.length); ghost.append(count); }
    document.body.append(ghost); state.dragGhost = ghost;
    ghost.style.width = 'max-content';
    const compactWidth = Math.min(320, Math.max(150, ghost.getBoundingClientRect().width));
    const source = row.getBoundingClientRect();
    const fallbackPoint = { x: source.left + Math.min(80, source.width / 3), y: source.top + source.height / 2 };
    const eventPoint = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : null;
    const point = grabPoint || eventPoint || fallbackPoint;
    state.lastDragPoint = point; state.dragPickupComplete = true;
    ghost.style.left = `${point.x + 14}px`; ghost.style.top = `${point.y + 14}px`; ghost.style.width = `${compactWidth}px`; ghost.style.height = '42px';
    ghost.style.visibility = 'visible';
    return ghost;
  }
  function startInternalDrag(candidate, event) {
    const { row, entry, index } = candidate;
    if (!entry || entry.error) return false;
    closeContextMenu();
    if (!state.selectedPaths.includes(entry.path)) {
      state.selectedPaths = [entry.path]; state.selectedPath = entry.path; state.selectionAnchorPath = entry.path; state.activeIndex = index;
      ui.rows.querySelectorAll('.file-row.selected').forEach(item => { item.classList.remove('selected'); item.setAttribute('aria-selected', 'false'); });
      row.classList.add('selected'); row.setAttribute('aria-selected', 'true'); updateSelectionDetails(); saveActiveTab();
    }
    state.dragEntries = availableEntries().filter(item => state.selectedPaths.includes(item.path)).map(item => ({ path: item.path, name: item.name, isDirectory: item.isDirectory, isSymlink: item.isSymlink }));
    state.draggedPrimary = { path: entry.path, name: entry.name, isDirectory: entry.isDirectory, isSymlink: entry.isSymlink };
    state.internalDragActive = true; state.dragSourceRow = row; state.internalDrop = null;
    row.classList.add('dragging'); ui.viewport.classList.add('internal-dragging'); createDragGhost(state.dragEntries, row, event);
    return true;
  }
  function updateInternalDrop(clientX, clientY) {
    positionDragGhost(clientX, clientY, true);
    document.querySelectorAll('.drop-target').forEach(element => element.classList.remove('drop-target'));
    const element = document.elementFromPoint(clientX, clientY);
    const tab = element?.closest('.tab[data-tab-id]');
    if (tab) {
      removeTabInsertPreview(); tab.classList.add('drop-target'); scheduleTabHover(tab.dataset.tabId);
      const target = state.tabs.find(candidate => candidate.id === tab.dataset.tabId);
      showDragDestination(basename(target?.path || ''), clientX, clientY);
      state.internalDrop = { kind: 'tab', tabId: tab.dataset.tabId }; return;
    }
    cancelTabHover();
    if (element && ui.tabs.contains(element) && state.draggedPrimary?.isDirectory && !state.draggedPrimary.isSymlink) {
      showTabInsertPreview({ clientX }, state.draggedPrimary);
      showDragDestination(`a new tab for ${state.draggedPrimary.name}`, clientX, clientY);
      state.internalDrop = { kind: 'new-tab', index: state.tabDropIndex }; return;
    }
    removeTabInsertPreview();
    const row = element?.closest('.file-row');
    const folder = row ? state.entries.find(item => item.path === row.dataset.path) : null;
    if (folder?.isDirectory && !folder.isSymlink && !state.dragEntries.some(entry => entry.path === folder.path)) {
      row.classList.add('drop-target'); showDragDestination(folder.name, clientX, clientY); state.internalDrop = { kind: 'folder', path: folder.path }; return;
    }
    const place = element?.closest('.place');
    if (place?.dataset.path) { place.classList.add('drop-target'); showDragDestination(place.querySelector('.place-label')?.textContent || basename(place.dataset.path), clientX, clientY); state.internalDrop = { kind: 'place', path: place.dataset.path }; return; }
    clearDragDestination(); state.internalDrop = null;
  }
  function finishInternalDrag(event, canceled = false) {
    const drop = canceled ? null : state.internalDrop;
    const entries = state.dragEntries.slice();
    const primary = state.draggedPrimary;
    state.dragSourceRow?.classList.remove('dragging'); state.dragSourceRow = null;
    state.pointerCandidate = null; state.internalDragActive = false; state.internalDrop = null; state.suppressRowClickUntil = Date.now() + 120;
    ui.viewport.classList.remove('internal-dragging');
    if (ui.viewport.hasPointerCapture?.(event.pointerId)) ui.viewport.releasePointerCapture(event.pointerId);
    clearDropTargets(); clearDragDestination(); removeDragGhost(); hideDockZones();
    if (drop?.kind === 'tab') {
      const target = state.tabs.find(tab => tab.id === drop.tabId);
      if (target) { if (target.id !== state.activeTabId) switchTab(target.id); void moveDraggedEntries(entries, target.path); return; }
    } else if ((drop?.kind === 'folder' || drop?.kind === 'place') && drop.path) {
      void moveDraggedEntries(entries, drop.path); return;
    } else if (drop?.kind === 'new-tab' && primary?.isDirectory && !primary.isSymlink) {
      state.dragEntries = []; state.draggedPrimary = null; createTab(primary.path, true, drop.index ?? state.tabs.length); return;
    }
    state.dragEntries = []; state.draggedPrimary = null; scheduleRender();
  }
  function draggedEntries(event) {
    if (state.dragEntries.length) return state.dragEntries;
    try {
      const value = JSON.parse(event.dataTransfer?.getData('application/x-morrow-entry') || '[]');
      return Array.isArray(value) ? value : [];
    } catch { return []; }
  }
  function draggedFolder(event) {
    if (state.draggedPrimary?.isDirectory && !state.draggedPrimary.isSymlink) return state.draggedPrimary;
    try {
      const value = JSON.parse(event.dataTransfer?.getData('application/x-morrow-folder') || 'null');
      return value?.isDirectory && !value.isSymlink ? value : null;
    } catch { return null; }
  }
  function rebaseOpenTabs(source, destination) {
    const windows = state.separator === '\\';
    const normalize = value => windows ? value.toLocaleLowerCase() : value;
    const sourceKey = normalize(source);
    for (const tab of state.tabs) {
      const tabKey = normalize(tab.path);
      if (tabKey === sourceKey || tabKey.startsWith(`${sourceKey}${state.separator}`)) {
        const suffix = tab.path.slice(source.length);
        tab.path = `${destination}${suffix}`;
        tab.history = tab.history.map(item => {
          const itemKey = normalize(item);
          return itemKey === sourceKey || itemKey.startsWith(`${sourceKey}${state.separator}`) ? `${destination}${item.slice(source.length)}` : item;
        });
      }
    }
  }
  async function moveDraggedEntries(entries, destinationDirectory) {
    if (!entries?.length || !destinationDirectory || entries.some(entry => entry.path === destinationDirectory)) return;
    clearDropTargets();
    ui.status.textContent = entries.length === 1 ? `Moving “${entries[0].name}”…` : `Moving ${entries.length} items…`;
    ui.status.classList.add('drag-operation');
    try {
      const results = await api.moveItems(entries.map(entry => entry.path), destinationDirectory);
      const moved = results.filter(result => result.status === 'moved');
      if (moved.length) {
        for (const result of moved) rebaseOpenTabs(result.source, result.destination);
        renderTabs();
        ui.status.textContent = moved.length === 1 ? `Moved “${entries[0].name}”.` : `Moved ${moved.length} items.`;
        scan(state.currentPath, true);
      } else ui.status.textContent = 'The selected items are already in that folder.';
    } catch (error) {
      state.error = errorText(error, 'The item could not be moved.');
      updateStatus();
    } finally {
      state.dragEntries = [];
      removeDragGhost();
      setTimeout(() => ui.status.classList.remove('drag-operation'), 1200);
    }
  }

  let basePlaces = [];
  let driveCheckPending = false;
  let lastDriveCheck = 0;
  async function refreshDrives(force = false) {
    if (!basePlaces.length || typeof api.getDrives !== 'function' || driveCheckPending) return;
    if (!force && Date.now() - lastDriveCheck < 5000) return;
    driveCheckPending = true;
    lastDriveCheck = Date.now();
    try {
      const drives = await api.getDrives();
      const nonDrives = basePlaces.filter(place => place.group !== 'Storage');
      renderPlaces(drives?.length ? [...nonDrives, ...drives] : basePlaces);
      updateNavigation();
    } catch { /* Keep the Home drive if discovery fails. */ }
    finally { driveCheckPending = false; }
  }

  function folderNavigationWidth() { return ui.navigationBar.parentElement.clientWidth; }
  function openFolderSearch() {
    ui.navigationBar.classList.add('search-open');
    ui.searchToggle.setAttribute('aria-expanded', String(folderNavigationWidth() <= 760));
    ui.filter.focus();
  }
  function closeFolderSearch(restoreFocus = true) {
    ui.navigationBar.classList.remove('search-open'); ui.searchToggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus && folderNavigationWidth() <= 760) ui.searchToggle.focus();
  }
  ui.searchToggle.addEventListener('click', openFolderSearch);
  ui.closeSearch.addEventListener('click', () => closeFolderSearch());
  ui.searchWrap.addEventListener('keydown', event => {
    if (event.key === 'Escape' && ui.navigationBar.classList.contains('search-open') && folderNavigationWidth() <= 760) {
      event.preventDefault(); event.stopPropagation(); closeFolderSearch();
    }
  });
  const searchResize = new ResizeObserver(() => {
    if (folderNavigationWidth() > 760) closeFolderSearch(false);
    else if (ui.searchWrap.contains(document.activeElement)) {
      ui.navigationBar.classList.add('search-open'); ui.searchToggle.setAttribute('aria-expanded', 'true');
    }
  });
  searchResize.observe(ui.main); searchResize.observe(ui.primaryBrowser);
  function showPathEditor() {
    closeFolderSearch(false);
    ui.pathDisplay.hidden = true;
    ui.pathForm.classList.remove('hidden');
    ui.path.focus(); ui.path.select();
  }
  function hidePathEditor() { ui.pathForm.classList.add('hidden'); ui.pathDisplay.hidden = false; }
  function renderBreadcrumbs(path) {
    ui.pathDisplay.replaceChildren();
    const segments = [];
    let current = path;
    while (current && segments.length < 5) { segments.unshift({ name: basename(current), path: current }); current = parentPath(current); }
    for (let index = 0; index < segments.length; index++) {
      const crumb = document.createElement('button'); crumb.type = 'button'; crumb.className = `crumb${index === segments.length - 1 ? ' current' : ''}`;
      crumb.textContent = segments[index].name; crumb.title = segments[index].path;
      crumb.addEventListener('click', () => index === segments.length - 1 ? showPathEditor() : navigate(segments[index].path));
      const children = document.createElement('button'); children.type = 'button'; children.className = 'crumb-children'; children.textContent = '›'; children.setAttribute('aria-expanded', 'false');
      children.title = `Browse folders in ${segments[index].name}`; children.setAttribute('aria-label', children.title);
      children.addEventListener('click', event => { event.stopPropagation(); openNavigation('children', segments[index].path, children); });
      ui.pathDisplay.append(crumb, children);
    }
    const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'edit-path'; edit.textContent = '✎'; edit.title = 'Edit full path'; edit.setAttribute('aria-label', 'Edit full path'); edit.addEventListener('click', showPathEditor); ui.pathDisplay.append(edit);
  }

  $('path-form').addEventListener('submit', (event) => { event.preventDefault(); goToEnteredPath(ui.path.value); });
  ui.path.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); ui.path.value = state.currentPath; hidePathEditor(); } });
  ui.back.addEventListener('click', () => { if (state.historyIndex > 0) navigate(state.history[--state.historyIndex], false); });
  ui.forward.addEventListener('click', () => { if (state.historyIndex < state.history.length - 1) navigate(state.history[++state.historyIndex], false); });
  ui.up.addEventListener('click', () => navigate(parentPath(state.currentPath)));
  ui.commandRefresh.addEventListener('click', () => { if (state.currentPath) scan(state.currentPath, true); void refreshDrives(true); });
  $('reopen-tab').addEventListener('click', reopenTab);
  ui.navigationInput.addEventListener('input', () => { ui.navigationError.hidden = true; void updateNavigationChoices(); });
  ui.navigationInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); closeNavigation(); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const length = state.navigationChoices.length;
      if (!length) return;
      state.navigationIndex = (state.navigationIndex + (event.key === 'ArrowDown' ? 1 : -1) + length) % length;
      [...ui.navigationResults.children].forEach((item, index) => item.setAttribute('aria-selected', String(index === state.navigationIndex)));
      ui.navigationInput.setAttribute('aria-activedescendant', `navigation-choice-${state.navigationIndex}`);
      ui.navigationResults.children[state.navigationIndex]?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') { event.preventDefault(); void chooseNavigation(state.navigationChoices[state.navigationIndex]); }
  });
  ui.navigationModal.addEventListener('pointerdown', event => { if (event.target === ui.navigationModal) closeNavigation(); });
  ui.navigationModal.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    event.preventDefault(); ui.navigationInput.focus();
  });
  ui.assistantTab.addEventListener('click', () => showPane('assistant'));
  $('assistant-notes-tab').addEventListener('click', () => showPane('notes'));
  ui.fileDetailsTab.addEventListener('click', () => showPane('details'));
  const sidebarToggle = $('toggle-sidebar');
  sidebarToggle.addEventListener('click', () => {
    const collapsed = document.querySelector('.app-shell').classList.toggle('sidebar-collapsed');
    sidebarToggle.setAttribute('aria-expanded', String(!collapsed)); sidebarToggle.setAttribute('aria-label', collapsed ? 'Expand locations sidebar' : 'Collapse locations sidebar'); sidebarToggle.title = sidebarToggle.getAttribute('aria-label'); sidebarToggle.textContent = collapsed ? '›' : '‹';
    const storage = ui.places.querySelector('.storage-list'); if (storage) storage.hidden = !collapsed && !state.storageExpanded;
    scheduleRender();
  });
  function syncAssistantRail() {
    if (paneMode) return;
    const hidden = ui.workspace.classList.contains('details-hidden');
    document.querySelector('.app-shell').classList.toggle('assistant-collapsed', hidden);
    const arrow = $('collapse-assistant'); arrow.textContent = hidden ? '‹' : '›'; arrow.setAttribute('aria-expanded', String(!hidden)); arrow.setAttribute('aria-label', hidden ? 'Expand assistant panel' : 'Collapse assistant panel'); arrow.title = arrow.getAttribute('aria-label');
    ui.commandDetails.setAttribute('aria-expanded', String(!hidden)); ui.commandDetails.setAttribute('aria-label', hidden ? 'Show assistant panel' : 'Collapse assistant panel'); ui.commandDetails.title = ui.commandDetails.getAttribute('aria-label');
  }
  $('collapse-assistant').addEventListener('click', () => ui.commandDetails.click());
  ui.commandDetails.addEventListener('click', () => {
    if (paneMode) { window.parent.postMessage({ type: 'morrow-toggle-details' }, '*'); return; }
    const hidden = ui.workspace.classList.toggle('details-hidden');
    ui.commandDetails.setAttribute('aria-expanded', String(!hidden)); syncAssistantRail(); scheduleRender();
  });
  ui.paneResizer.addEventListener('pointerdown', event => {
    if (ui.workspace.classList.contains('details-hidden') || window.innerWidth <= 800) return;
    event.preventDefault();
    state.paneResize = { pointerId: event.pointerId };
    try { ui.paneResizer.setPointerCapture(event.pointerId); } catch { /* Pointer capture is best effort. */ }
    document.body.classList.add('resizing-pane');
  });
  ui.paneResizer.addEventListener('pointermove', event => {
    if (!state.paneResize || state.paneResize.pointerId !== event.pointerId) return;
    if (state.splitOpen) setPrimaryPaneWidth(event.clientX - ui.workspace.getBoundingClientRect().left); else setDetailsWidth(window.innerWidth - event.clientX);
  });
  document.addEventListener('pointermove', event => {
    if (state.paneResize && state.paneResize.pointerId === event.pointerId) {
      if (state.splitOpen) setPrimaryPaneWidth(event.clientX - ui.workspace.getBoundingClientRect().left); else setDetailsWidth(window.innerWidth - event.clientX);
    }
  });
  const finishPaneResize = event => {
    if (!state.paneResize || (event?.pointerId != null && state.paneResize.pointerId !== event.pointerId)) return;
    if (ui.paneResizer.hasPointerCapture?.(state.paneResize.pointerId)) ui.paneResizer.releasePointerCapture(state.paneResize.pointerId);
    state.paneResize = null; document.body.classList.remove('resizing-pane'); scheduleRender();
  };
  ui.paneResizer.addEventListener('pointerup', finishPaneResize);
  ui.paneResizer.addEventListener('pointercancel', finishPaneResize);
  ui.paneResizer.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (state.splitOpen) {
      const current = ui.primaryBrowser.getBoundingClientRect().width;
      if (event.key === 'Home') setPrimaryPaneWidth(240);
      else if (event.key === 'End') setPrimaryPaneWidth(ui.workspace.getBoundingClientRect().width - 576);
      else setPrimaryPaneWidth(current + (event.key === 'ArrowRight' ? 16 : -16));
    } else {
      const current = Number.parseInt(getComputedStyle(ui.workspace).getPropertyValue('--details-width'), 10) || 336;
      if (event.key === 'Home') setDetailsWidth(240);
      else if (event.key === 'End') setDetailsWidth(Math.floor(window.innerWidth * 0.55));
      else setDetailsWidth(current + (event.key === 'ArrowLeft' ? 16 : -16));
    }
  });
  const assistantResizer = $('assistant-resizer');
  let resizingAssistant = false;
  assistantResizer.addEventListener('pointerdown', event => { if (event.button !== 0) return; event.preventDefault(); resizingAssistant = true; assistantResizer.setPointerCapture(event.pointerId); document.body.classList.add('resizing-pane'); });
  assistantResizer.addEventListener('pointermove', event => { if (resizingAssistant) setDetailsWidth(document.querySelector('.app-shell').getBoundingClientRect().right - event.clientX); });
  const stopAssistantResize = () => { resizingAssistant = false; document.body.classList.remove('resizing-pane'); };
  assistantResizer.addEventListener('pointerup', stopAssistantResize); assistantResizer.addEventListener('pointercancel', stopAssistantResize);
  assistantResizer.addEventListener('keydown', event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const width = Number.parseInt(getComputedStyle(ui.workspace).getPropertyValue('--details-width'), 10) || 336; setDetailsWidth(event.key === 'Home' ? 240 : event.key === 'End' ? window.innerWidth * .55 : width + (event.key === 'ArrowLeft' ? 16 : -16)); });
  ui.filter.addEventListener('input', () => {
    ui.viewport.scrollTop = 0;
    cancelFolderSearch(Boolean(ui.filter.value.trim() && state.currentPath));
    syncFilterControls();
    saveActiveTab();
    rebuildVisible();
    if (state.searchPending) state.folderSearchTimer = setTimeout(() => { void applyFilterControls(); }, 280);
  });
  ui.searchContents.addEventListener('click', () => {
    state.searchContents = !state.searchContents;
    void applyFilterControls();
    openFolderSearch();
  });
  ui.clearSearch.addEventListener('click', clearAllFilters);
  ui.clearFilters.addEventListener('click', clearAllFilters);
  ui.toggleFilters.addEventListener('click', () => { const open = ui.filterPanel.hidden; ui.filterPanel.hidden = !open; ui.toggleFilters.setAttribute('aria-expanded', String(open)); ui.toggleFilters.title = open ? 'Hide filters' : 'Show filters'; if (open) ui.filterFrom.focus(); });
  ui.applyFilters.addEventListener('click', () => { void applyFilterControls(true); });
  ui.filterPanel.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); void applyFilterControls(true); } });
  ui.saveNote.addEventListener('click', () => {
    const entry = state.assistantEntry; if (!entry) return;
    const note = ui.assistantNote.value.trim(); if (note) state.notes[entry.path] = note; else delete state.notes[entry.path];
    try { localStorage.setItem('sorlo.notes', JSON.stringify(state.notes)); } catch { /* Notes remain local and best effort. */ }
    ui.assistantSummary.textContent = note ? 'Personal note saved locally.' : 'Note removed. A local summary can be generated instead.';
  });
  ui.generateSummary.addEventListener('click', () => { void generateLocalSummary(state.assistantEntry); });
  async function reviewStorage() {
    if (!state.currentPath) return;
    ui.storageModal.hidden = false; ui.storageResults.textContent = 'Scanning locally…'; ui.storageSummary.textContent = `Reviewing ${state.currentPath}. Nothing will be deleted or moved.`;
    try {
      const result = await api.analyzeStorage(state.currentPath); ui.storageResults.replaceChildren();
      for (const file of result.files) {
        const row = document.createElement('button'); row.type = 'button'; row.className = 'storage-result'; row.title = 'Show this file in its folder';
        const name = document.createElement('span'); name.className = 'storage-result-name'; name.textContent = file.name;
        const pathText = document.createElement('small'); pathText.className = 'storage-result-path'; pathText.textContent = file.path; name.append(pathText);
        const size = document.createElement('span'); size.className = 'storage-result-meta'; size.textContent = formatSize(file.size);
        const date = document.createElement('span'); date.className = 'storage-result-meta'; date.textContent = state.interactions[file.path] ? `Viewed ${formatDate(state.interactions[file.path])}` : `Modified ${formatDate(file.modified)}`;
        row.append(name, size, date); row.addEventListener('click', () => { const parent = parentPath(file.path); if (parent) { state.pendingSelectionPath = file.path; navigate(parent); } ui.storageModal.hidden = true; }); ui.storageResults.append(row);
      }
      if (!result.files.length) ui.storageResults.textContent = 'No readable files were found in the bounded scan.';
      ui.storageSummary.textContent = `${result.inspected.toLocaleString()} items inspected locally${result.denied ? ` · ${result.denied} inaccessible` : ''}${result.limited ? ' · scan limit reached' : ''}. Listed largest first; review only—nothing is selected for deletion.`;
    } catch (error) { ui.storageResults.textContent = errorText(error, 'Storage analysis failed.'); }
  }
  ui.reviewStorage.addEventListener('click', () => { void reviewStorage(); });
  ui.closeStorage.addEventListener('click', () => { ui.storageModal.hidden = true; });
  ui.storageModal.addEventListener('pointerdown', event => { if (event.target === ui.storageModal) ui.storageModal.hidden = true; });
  function showTooltip(target) {
    const text = target?.getAttribute?.('title') || target?.getAttribute?.('aria-label'); if (!text || target.disabled) return;
    const rect = target.getBoundingClientRect(); ui.tooltip.textContent = text; ui.tooltip.hidden = false;
    const tip = ui.tooltip.getBoundingClientRect(); ui.tooltip.style.left = `${Math.max(6, Math.min(window.innerWidth - tip.width - 6, rect.left + rect.width / 2 - tip.width / 2))}px`; ui.tooltip.style.top = `${Math.min(window.innerHeight - tip.height - 6, rect.bottom + 6)}px`;
  }
  function hideTooltip() { ui.tooltip.hidden = true; }
  document.addEventListener('pointerover', event => { const target = event.target.closest('button[title]'); if (target) showTooltip(target); });
  document.addEventListener('pointerout', event => { if (event.target.closest?.('button[title]')) hideTooltip(); });
  document.addEventListener('focusin', event => { const target = event.target.closest?.('button[title]'); if (target) showTooltip(target); });
  document.addEventListener('focusout', hideTooltip);
  ui.viewport.addEventListener('scroll', () => { closeContextMenu(); scheduleRender(); }, { passive: true });
  ui.rows.addEventListener('click', (event) => {
    const access = event.target.closest('.ask-access-toggle');
    if (access) { event.preventDefault(); event.stopPropagation(); void toggleAskAccess(state.visible.find(entry => entry.path === access.dataset.askAccessPath)); return; }
    const favorite = event.target.closest('.favorite-toggle');
    if (favorite) { event.preventDefault(); event.stopPropagation(); void toggleFavorite(state.visible.find(entry => entry.path === favorite.dataset.favoritePath)); return; }
    const treeToggle = event.target.closest('.tree-toggle');
    if (treeToggle) { event.preventDefault(); event.stopPropagation(); void toggleTreeEntry(state.visible.find(entry => entry.path === treeToggle.dataset.treePath)); return; }
    if (Date.now() < state.suppressRowClickUntil) { state.suppressRowClickUntil = 0; event.preventDefault(); return; }
    const row = event.target.closest('.file-row');
    if (row) selectIndex(Number(row.dataset.index), true, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey, additive: event.shiftKey && (event.ctrlKey || event.metaKey) });
  });
  ui.viewport.addEventListener('click', (event) => {
    if (Date.now() < state.suppressRowClickUntil) { state.suppressRowClickUntil = 0; event.preventDefault(); return; }
    if (event.target.closest('.file-row')) return;
    state.selectedPaths = []; state.selectedPath = null; state.selectionAnchorPath = null; state.activeIndex = -1;
    updateSelectionDetails(); saveActiveTab(); scheduleRender();
  });
  ui.rows.addEventListener('dblclick', (event) => {
    if (event.target.closest('.favorite-toggle, .ask-access-toggle, .tree-toggle')) return;
    if (Date.now() < state.suppressDblClickUntil) return;
    const row = event.target.closest('.file-row');
    if (row) activate(state.visible.find(entry => entry.path === row.dataset.path));
  });
  ui.rows.addEventListener('contextmenu', (event) => {
    const row = event.target.closest('.file-row');
    const index = row ? Number(row.dataset.index) : -1;
    const entry = state.visible[index];
    if (!entry) return;
    event.preventDefault();
    if (!state.selectedPaths.includes(entry.path)) selectIndex(index, false);
    openContextMenu(entry, event.clientX, event.clientY);
  });
  ui.viewport.addEventListener('contextmenu', event => {
    if (event.target.closest('.file-row')) return;
    event.preventDefault(); openFolderMenu(event.clientX, event.clientY);
  });
  ui.rows.addEventListener('pointerdown', (event) => {
    if (event.target.closest('.favorite-toggle, .ask-access-toggle, .tree-toggle')) return;
    const row = event.target.closest('.file-row');
    const entry = row ? state.entries.find(item => item.path === row.dataset.path) : null;
    if (event.button !== 0 || !row || !entry || entry.error) return;
    state.pointerPoint = { x: event.clientX, y: event.clientY };
    state.pointerCandidate = { row, entry, index: Number(row.dataset.index), startX: event.clientX, startY: event.clientY, pointerId: event.pointerId };
    try { ui.viewport.setPointerCapture(event.pointerId); } catch { /* Pointer capture is best effort. */ }
  });
  ui.viewport.addEventListener('pointermove', (event) => {
    const candidate = state.pointerCandidate;
    if (!candidate || candidate.pointerId !== event.pointerId || !(event.buttons & 1)) return;
    if (!state.internalDragActive) {
      if (Math.hypot(event.clientX - candidate.startX, event.clientY - candidate.startY) < 6) return;
      if (!startInternalDrag(candidate, event)) return;
    }
    event.preventDefault(); updateInternalDrop(event.clientX, event.clientY);
  });
  document.addEventListener('pointermove', event => {
    if (state.internalDragActive && !ui.viewport.contains(event.target)) updateInternalDrop(event.clientX, event.clientY);
  });
  ui.viewport.addEventListener('pointerup', (event) => {
    if (state.internalDragActive) { event.preventDefault(); finishInternalDrag(event); }
    else {
      const candidate = state.pointerCandidate;
      state.pointerCandidate = null;
      if (ui.viewport.hasPointerCapture?.(event.pointerId)) ui.viewport.releasePointerCapture(event.pointerId);
      if (candidate) {
        const now = Date.now();
        const doubleClick = state.lastPointerClickPath === candidate.entry.path && now - state.lastPointerClickAt <= 450;
        state.lastPointerClickPath = doubleClick ? null : candidate.entry.path; state.lastPointerClickAt = doubleClick ? 0 : now;
        state.suppressRowClickUntil = Date.now() + 80;
        selectIndex(candidate.index, true, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey, additive: event.shiftKey && (event.ctrlKey || event.metaKey) });
        if (doubleClick) { state.suppressDblClickUntil = now + 250; void activate(candidate.entry); }
      }
    }
  });
  document.addEventListener('pointerup', event => { if (state.internalDragActive && !ui.viewport.contains(event.target)) finishInternalDrag(event); });
  ui.viewport.addEventListener('pointercancel', (event) => { if (state.internalDragActive) finishInternalDrag(event, true); else state.pointerCandidate = null; });
  ui.rows.addEventListener('dragstart', (event) => {
    closeContextMenu();
    const row = event.target.closest('.file-row');
    const entry = row ? state.entries.find(item => item.path === row.dataset.path) : null;
    if (!entry || entry.error) { event.preventDefault(); return; }
    if (!state.selectedPaths.includes(entry.path)) {
      state.selectedPaths = [entry.path]; state.selectedPath = entry.path; state.selectionAnchorPath = entry.path; state.activeIndex = Number(row.dataset.index);
      ui.rows.querySelectorAll('.file-row.selected').forEach(item => { item.classList.remove('selected'); item.setAttribute('aria-selected', 'false'); });
      row.classList.add('selected'); row.setAttribute('aria-selected', 'true');
      updateSelectionDetails(); saveActiveTab();
    }
    state.dragEntries = availableEntries().filter(item => state.selectedPaths.includes(item.path)).map(item => ({ path: item.path, name: item.name, isDirectory: item.isDirectory, isSymlink: item.isSymlink }));
    state.draggedPrimary = { path: entry.path, name: entry.name, isDirectory: entry.isDirectory, isSymlink: entry.isSymlink };
    event.dataTransfer.effectAllowed = 'all';
    event.dataTransfer.setData('application/x-morrow-entry', JSON.stringify(state.dragEntries));
    if (state.draggedPrimary.isDirectory && !state.draggedPrimary.isSymlink) event.dataTransfer.setData('application/x-morrow-folder', JSON.stringify(state.draggedPrimary));
    event.dataTransfer.setData('text/plain', entry.name);
    createDragGhost(state.dragEntries, row, event);
    const transparent = document.createElement('canvas'); transparent.width = 1; transparent.height = 1;
    Object.assign(transparent.style, { position: 'fixed', left: '0', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
    document.body.append(transparent);
    state.nativeDragShim = transparent;
    event.dataTransfer.setDragImage(transparent, 0, 0);
    row.classList.add('dragging');
  });
  ui.rows.addEventListener('drag', (event) => { if (event.clientX || event.clientY) positionDragGhost(event.clientX, event.clientY); });
  document.addEventListener('dragover', (event) => {
    if (event.clientX || event.clientY) {
      positionDragGhost(event.clientX, event.clientY);
      if (state.draggedTabId) state.tabDragLastPoint = { x: event.clientX, y: event.clientY };
    }
    if (state.dragEntries.length && !ui.tabs.contains(event.target) && (state.tabHoverId || state.tabDropIndex != null)) {
      cancelTabHover(); removeTabInsertPreview(); ui.tabs.querySelectorAll('.drop-target').forEach(tab => tab.classList.remove('drop-target'));
    }
  }, true);
  ui.rows.addEventListener('dragend', () => { state.dragEntries = []; state.draggedPrimary = null; clearDragDestination(); removeDragGhost(); clearDropTargets(); scheduleRender(); });
  ui.rows.addEventListener('dragover', (event) => {
    const row = event.target.closest('.file-row');
    const target = row ? state.entries.find(item => item.path === row.dataset.path) : null;
    clearDropTargets();
    if (!state.dragEntries.length || !target?.isDirectory || target.isSymlink || state.dragEntries.some(entry => target.path === entry.path)) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'move'; row.classList.add('drop-target'); showDragDestination(target.name, event.clientX, event.clientY);
  });
  ui.rows.addEventListener('drop', (event) => {
    const row = event.target.closest('.file-row');
    const target = row ? state.entries.find(item => item.path === row.dataset.path) : null;
    const entries = draggedEntries(event);
    if (!entries.length || !target?.isDirectory || target.isSymlink) return;
    event.preventDefault(); void moveDraggedEntries(entries, target.path);
  });
  ui.places.addEventListener('dragstart', event => {
    const favorite = event.target.closest('.favorite-place');
    if (!favorite) return;
    closeContextMenu(); favoriteDragPath = favorite.dataset.path;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-sorlo-favorite', favoriteDragPath);
  });
  ui.places.addEventListener('dragend', () => {
    if (!favoriteDragPath) return;
    favoriteDragPath = null; suppressFavoriteClickUntil = Date.now() + 200;
    clearFavoriteDropMarker(); renderPlaces(basePlaces); updateNavigation();
  });
  ui.places.addEventListener('dragleave', event => {
    if (!ui.places.contains(event.relatedTarget)) clearFavoriteDropMarker();
  });
  ui.places.addEventListener('dragover', (event) => {
    if (favoriteDragPath) {
      clearFavoriteDropMarker();
      const target = event.target.closest('.favorite-place');
      if (!target || target.dataset.path === favoriteDragPath) return;
      event.preventDefault(); event.dataTransfer.dropEffect = 'move';
      const rect = target.getBoundingClientRect();
      target.classList.add(event.clientY < rect.top + rect.height / 2 ? 'favorite-drop-before' : 'favorite-drop-after');
      return;
    }
    const place = event.target.closest('.place'); clearDropTargets();
    if (!place || !state.dragEntries.length) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'move'; place.classList.add('drop-target'); showDragDestination(place.querySelector('.place-label')?.textContent || basename(place.dataset.path), event.clientX, event.clientY);
  });
  ui.places.addEventListener('drop', (event) => {
    if (favoriteDragPath) {
      event.preventDefault(); event.stopPropagation();
      const target = event.target.closest('.favorite-place');
      const source = favoriteDragPath; favoriteDragPath = null;
      suppressFavoriteClickUntil = Date.now() + 200;
      clearFavoriteDropMarker();
      if (target && target.dataset.path !== source) {
        const rect = target.getBoundingClientRect();
        void reorderFavorite(source, target.dataset.path, event.clientY >= rect.top + rect.height / 2);
      } else { renderPlaces(basePlaces); updateNavigation(); }
      return;
    }
    const place = event.target.closest('.place');
    const entries = draggedEntries(event);
    if (!place || !entries.length) return;
    event.preventDefault(); void moveDraggedEntries(entries, place.dataset.path);
  });
  ui.tabs.addEventListener('dragstart', (event) => {
    const tab = event.target.closest('.tab[data-tab-id]');
    if (!tab || event.target.closest('.tab-close')) { event.preventDefault(); return; }
    cancelTabHover();
    state.draggedTabId = tab.dataset.tabId; state.tabDragDropped = false; state.tabDragIndex = null; state.tabDragLastPoint = null;
    state.tabDragMetrics = [...ui.tabs.querySelectorAll('.tab[data-tab-id]')]
      .filter(candidate => candidate !== tab)
      .map(candidate => { const rect = candidate.getBoundingClientRect(); return { id: candidate.dataset.tabId, midpoint: rect.left + rect.width / 2 }; });
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-morrow-tab', state.draggedTabId);
    saveActiveTab();
    const movingTab = state.tabs.find(item => item.id === state.draggedTabId);
    if (movingTab) event.dataTransfer.setData('application/x-morrow-pane-tab', JSON.stringify({ paneId, tab: movingTab }));
    if (paneMode) window.parent.postMessage({ type: 'morrow-dock-drag-start', paneId }, '*');
    showDockZones();
    requestAnimationFrame(() => tab.classList.add('tab-dragging'));
  });
  ui.tabs.addEventListener('dragend', (event) => {
    if (!event.target.closest('.tab[data-tab-id]') || !state.draggedTabId) return;
    if (paneMode) window.parent.postMessage({ type: 'morrow-dock-drag-end', paneId }, '*');
    hideDockZones();
    finishTabDrag();
  });
  ui.dockOverlay.addEventListener('dragover', event => {
    if (!state.draggedTabId && !event.dataTransfer.types.includes('application/x-morrow-pane-tab')) return;
    const zone = event.target.closest('[data-dock]'); if (!zone) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'move'; ui.dockOverlay.querySelectorAll('.active').forEach(item => item.classList.remove('active')); zone.classList.add('active');
  });
  ui.dockOverlay.addEventListener('drop', event => {
    const zone = event.target.closest('[data-dock]');
    let transfer; try { transfer = JSON.parse(event.dataTransfer.getData('application/x-morrow-pane-tab')); } catch { return; }
    if (!zone || typeof transfer?.tab?.path !== 'string') return;
    event.preventDefault(); event.stopPropagation(); makeDockedPane(transfer.tab.path, zone.dataset.dock, transfer.tab); state.tabDragDropped = true; state.tabDragIndex = null; hideDockZones();
    const message = { type: 'morrow-tab-moved', paneId: transfer.paneId, tabId: transfer.tab.id };
    if (paneMode) window.parent.postMessage(message, '*'); else window.postMessage(message, '*');
  });
  ui.tabs.addEventListener('dragover', (event) => {
    if (!state.draggedTabId && event.dataTransfer.types.includes('application/x-morrow-pane-tab')) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; return; }
    if (state.draggedTabId) {
      event.preventDefault(); event.dataTransfer.dropEffect = 'move'; showTabReorderPreview(event.clientX); return;
    }
    const targetTab = event.target.closest('.tab[data-tab-id]');
    if (targetTab && state.dragEntries.length) {
      event.preventDefault(); event.dataTransfer.dropEffect = 'move';
      document.querySelectorAll('.drop-target').forEach(element => element.classList.remove('drop-target'));
      removeTabInsertPreview(); targetTab.classList.add('drop-target'); scheduleTabHover(targetTab.dataset.tabId);
      showDragDestination(basename(state.tabs.find(tab => tab.id === targetTab.dataset.tabId)?.path || ''), event.clientX, event.clientY); return;
    }
    cancelTabHover();
    const folder = draggedFolder(event);
    if (!folder) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'link'; showTabInsertPreview(event, folder); showDragDestination(`a new tab for ${folder.name}`, event.clientX, event.clientY);
  });
  ui.tabs.addEventListener('dragleave', (event) => {
    if (ui.tabs.contains(event.relatedTarget)) return;
    if (!state.draggedTabId && !state.dragEntries.length) { clearDropTargets(); clearDragDestination(); }
  });
  ui.tabs.addEventListener('drop', (event) => {
    if (!state.draggedTabId) {
      const raw = event.dataTransfer.getData('application/x-morrow-pane-tab');
      if (raw) {
        event.preventDefault(); event.stopPropagation();
        try {
          const incoming = JSON.parse(raw);
          if (incoming.paneId !== paneId && typeof incoming.tab?.path === 'string' && Array.isArray(incoming.tab.history)) {
            hideDockZones();
            const tab = { ...incoming.tab, id: `tab-${state.nextTabId++}`, history: incoming.tab.history.slice(), selectedPaths: Array.isArray(incoming.tab.selectedPaths) ? incoming.tab.selectedPaths.slice() : [] };
            state.tabs.push(tab); renderTabs(); switchTab(tab.id);
            const message = { type: 'morrow-tab-moved', paneId: incoming.paneId, tabId: incoming.tab.id };
            if (paneMode) window.parent.postMessage(message, '*'); else window.postMessage(message, '*');
          }
        } catch { /* Ignore invalid drag data. */ }
        return;
      }
    }
    if (state.draggedTabId) {
      event.preventDefault(); event.stopPropagation();
      commitTabReorder();
      state.tabDragDropped = true; return;
    }
    const targetTab = event.target.closest('.tab[data-tab-id]');
    const entries = draggedEntries(event);
    if (targetTab && entries.length) {
      const targetId = targetTab.dataset.tabId;
      const destination = state.tabs.find(tab => tab.id === targetId)?.path;
      if (!destination) return;
      event.preventDefault(); event.stopPropagation(); cancelTabHover();
      if (targetId !== state.activeTabId) switchTab(targetId);
      void moveDraggedEntries(entries, destination); return;
    }
    const folder = draggedFolder(event);
    if (!folder) return;
    event.preventDefault(); event.stopPropagation();
    const insertion = state.tabDropIndex == null ? state.tabs.length : state.tabDropIndex;
    document.querySelectorAll('.drop-target').forEach(element => element.classList.remove('drop-target'));
    removeTabInsertPreview(false);
    createTab(folder.path, true, insertion);
    state.dragEntries = []; state.draggedPrimary = null; clearDragDestination(); removeDragGhost();
  });
  window.addEventListener('message', event => {
    const message = event.data;
    if (paneMode && event.source === window.parent && message?.type === 'morrow-rename-selection') {
      if (state.selectedPaths.length !== 1 || state.selectedPaths[0] !== message.path) return;
      ui.viewport.focus();
      openRename(state.entries.find(entry => entry.path === message.path));
      return;
    }
    if (paneMode && event.source === window.parent && message?.type === 'morrow-ask-reveal' && typeof message.file === 'string') {
      revealChatSource(message.file); return;
    }
    if (paneMode && event.source === window.parent && message?.type === 'morrow-import-tab' && typeof message.tab?.path === 'string' && Array.isArray(message.tab.history)) {
      const tab = { ...message.tab, id: `tab-${state.nextTabId++}`, history: message.tab.history.slice(), selectedPaths: Array.isArray(message.tab.selectedPaths) ? message.tab.selectedPaths.slice() : [] };
      state.tabs = [tab]; state.activeTabId = null; renderTabs(); switchTab(tab.id); return;
    }
    if (!message || message.type !== 'morrow-tab-moved' || typeof message.tabId !== 'string') return;
    if (!paneMode && event.source !== window && ![...ui.workspace.querySelectorAll('.pane-frame')].some(frame => frame.contentWindow === event.source)) return;
    if (paneMode && event.source !== window.parent) return;
    // Transferring a tab can detach its drag source before dragend bubbles.
    // Complete visual cleanup while the source frame is still available.
    hideDockZones();
    if (message.paneId === paneId) {
      if (state.draggedTabId === message.tabId) {
        state.tabDragDropped = true;
        finishTabDrag();
      }
      if (state.tabs.length > 1) closeTab(message.tabId);
      else if (paneMode && state.tabs[0]?.id === message.tabId) window.parent.postMessage({ type: 'morrow-close-pane', paneId }, '*');
      else if (!paneMode && state.tabs[0]?.id === message.tabId && ui.workspace.querySelector('.pane-frame')) { cancelCurrent(); ui.primaryBrowser.hidden = true; ui.paneResizer.hidden = true; }
    } else if (!paneMode) {
      for (const frame of ui.workspace.querySelectorAll('.pane-frame')) if (frame.contentWindow !== event.source) frame.contentWindow.postMessage(message, '*');
    }
  });
  if (paneMode) window.addEventListener('message', event => {
    if (event.source !== window.parent || event.data?.type !== 'sorlo-restore-tabs') return;
    pendingPaneTabs = event.data.tabs;
    if (workspaceReady) {
      state.tabs = [];
      state.activeTabId = null;
      restoreTabs(pendingPaneTabs, explicitLaunchPath || state.home);
      pendingPaneTabs = null;
    }
  });
  if (!paneMode) window.addEventListener('message', event => {
    const childFrame = [...ui.workspace.querySelectorAll('.pane-frame')].find(item => item.contentWindow === event.source);
    const trustedFrame = Boolean(childFrame);
    if (trustedFrame && event.data?.type === 'sorlo-workspace-tabs') {
      paneWorkspaces.set(childFrame, event.data.tabs);
      saveWorkspace();
      return;
    }
    if (trustedFrame && event.data?.type === 'sorlo-open-tasks' && typeof event.data.scope === 'string' && Array.isArray(event.data.samples)) {
      window.sorloTasks?.open({ scope: event.data.scope, samples: event.data.samples.filter(item => typeof item === 'string').slice(0, 100) });
      return;
    }
    if (trustedFrame && ['morrow-pane-selection', 'morrow-show-details'].includes(event.data?.type) && Array.isArray(event.data.entries)) {
      const entries = event.data.entries.filter(entry => typeof entry?.path === 'string' && typeof entry.name === 'string').slice(0, 500);
      state.sharedSelectionFrame = event.source;
      state.sharedSearchFolder = typeof event.data.folder === 'string' ? event.data.folder : null;
      renderSharedSelection(entries);
      if (event.data.type === 'morrow-show-details' || (entries.length === 1 && entries[0].isDirectory)) revealDetails();
      if (event.data.type === 'morrow-show-display') { setDisplayOpen(true, true); return; }
      return;
    }
    if (trustedFrame && event.data?.type === 'morrow-show-display') { setDisplayOpen(true, true); return; }
    if (trustedFrame && event.data?.type === 'morrow-toggle-details') { ui.commandDetails.click(); return; }
    if (trustedFrame && event.data?.type === 'morrow-dock-drag-start') { ui.dockOverlay.classList.add('visible'); return; }
    if (trustedFrame && event.data?.type === 'morrow-dock-drag-end') { hideDockZones(); return; }
    if (trustedFrame && event.data?.type === 'morrow-new-pane' && typeof event.data.tab?.path === 'string' && Array.isArray(event.data.tab.history)) {
      makeDockedPane(event.data.tab.path, 'right', event.data.tab);
      event.source.postMessage({ type: 'morrow-tab-moved', paneId: event.data.sourcePane, tabId: event.data.tab.id }, '*'); return;
    }
    if (event.data?.type !== 'morrow-close-pane') return;
    const frame = [...ui.workspace.querySelectorAll('.pane-frame')].find(item => item.contentWindow === event.source);
    if (!frame) return;
    if (state.sharedSelectionFrame === event.source) { state.sharedSelectionFrame = null; renderSharedSelection([]); }
    if (frame.parentElement === ui.secondaryBrowser) { frame.remove(); ui.secondaryBrowser.hidden = true; ui.paneResizer.hidden = true; }
    else state.dockedPanes.find(pane => pane.frame === frame)?.destroy();
    if (!ui.workspace.querySelector('.pane-frame')) { ui.primaryBrowser.hidden = false; ui.paneResizer.hidden = false; setSplitOpen(false); if (state.currentPath) scan(state.currentPath, true); }
    renderTabs();
  });
  ui.viewport.addEventListener('keydown', (event) => {
    if ((event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) && (state.activeIndex < 0 || !state.visible.length)) {
      event.preventDefault(); const rect = ui.viewport.getBoundingClientRect(); openFolderMenu(rect.left + 40, rect.top + 40, true); return;
    }
    if (!state.visible.length) return;
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      const index = state.activeIndex >= 0 ? state.activeIndex : 0;
      if (state.activeIndex < 0) selectIndex(index, false);
      const entry = state.visible[index];
      const row = $(`file-row-${index}`);
      const rect = row?.getBoundingClientRect();
      openContextMenu(entry, rect ? rect.left + 34 : window.innerWidth / 2, rect ? rect.top + 20 : window.innerHeight / 2, true);
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 'a') {
      event.preventDefault(); state.selectedPaths = state.visible.map(entry => entry.path); state.selectedPath = state.visible.at(-1)?.path || null; state.activeIndex = state.visible.length - 1; state.selectionAnchorPath = state.visible[0]?.path || null; updateSelectionDetails(); saveActiveTab(); scheduleRender(); return;
    }
    if (event.key === 'Escape') {
      event.preventDefault(); state.selectedPaths = []; state.selectedPath = null; state.selectionAnchorPath = null; updateSelectionDetails(); saveActiveTab(); scheduleRender(); return;
    }
    let next = state.activeIndex;
    if (event.key === 'ArrowDown') next = Math.min(state.visible.length - 1, next + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, next - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = state.visible.length - 1;
    else if (event.key === 'PageDown') next = Math.min(state.visible.length - 1, next + Math.max(1, Math.floor(ui.viewport.clientHeight / rowHeight())));
    else if (event.key === 'PageUp') next = Math.max(0, next - Math.max(1, Math.floor(ui.viewport.clientHeight / rowHeight())));
    else if (event.key === 'Enter') { event.preventDefault(); activate(state.visible[state.activeIndex]); return; }
    else return;
    event.preventDefault(); selectIndex(next, true, { range: event.shiftKey, additive: event.shiftKey && mod });
  });
  function setSort(key) {
    applySort(key, state.sortKey === key ? -state.sortDir : 1);
    if (!$('remember-folder-views').checked) savePreference('sorlo.default-sort', [state.sortKey, state.sortDir]);
    saveFolderView();
  }
  function applySort(key, direction) {
    state.sortDir = direction === -1 ? -1 : 1;
    state.sortKey = key;
    savePreferences({ sortKey: key, sortDirection: state.sortDir === 1 ? 'ascending' : 'descending' });
    syncSortIndicators(); scheduleSort(true);
  }
  function syncSortIndicators() {
    const key = state.sortKey;
    document.querySelectorAll('[data-sort]').forEach((other) => {
      const active = other.dataset.sort === key;
      other.querySelector('.sort-mark').textContent = active ? (state.sortDir === 1 ? '↑' : '↓') : '';
      other.setAttribute('aria-pressed', String(active));
      other.setAttribute('aria-label', `Sort by ${other.dataset.sort}`);
    });
    document.querySelector(`[data-sort="${key}"]`)?.setAttribute('aria-label', `Sort by ${key}, ${state.sortDir === 1 ? 'ascending' : 'descending'}`);
  }
  document.querySelectorAll('[data-sort]').forEach((button) => button.addEventListener('click', () => setSort(button.dataset.sort)));
  syncSortIndicators();
  ui.newFolder.addEventListener('click', openNewFolder);
  ui.commandCopy.addEventListener('click', () => copyEntries(availableEntries().filter(entry => state.selectedPaths.includes(entry.path))));
  ui.commandPaste.addEventListener('click', () => { void pasteIntoCurrentFolder(); });
  ui.commandRename.addEventListener('click', () => openRename(availableEntries().find(entry => entry.path === state.selectedPaths[0])));
  ui.toggleSplit.addEventListener('click', () => setSplitOpen(!state.splitOpen));
  ui.secondaryClose.addEventListener('click', () => setSplitOpen(false));
  ui.secondaryNewTab.addEventListener('click', () => createSecondaryTab(state.currentPath || secondaryTab()?.path || state.home, true));
  document.querySelector('.secondary-command').addEventListener('click', async event => {
    const action = event.target.closest('[data-secondary-action]')?.dataset.secondaryAction; const tab = secondaryTab();
    if (!action || !tab) return;
    const selected = state.secondary.entries.filter(entry => state.secondary.selectedPaths.includes(entry.path));
    try {
      if (action === 'new') { const name = window.prompt('New folder name', 'New folder'); if (!name) return; await api.createFolder(tab.path, name); scanSecondary(tab.path); }
      else if (action === 'copy' && selected.length) { state.clipboardEntries = selected.map(entry => ({ path: entry.path, name: entry.name, isDirectory: entry.isDirectory, isSymlink: entry.isSymlink })); ui.status.textContent = `Copied ${selected.length} item${selected.length === 1 ? '' : 's'}.`; }
      else if (action === 'paste' && state.clipboardEntries.length) { await api.copyItems(state.clipboardEntries.map(entry => entry.path), tab.path); scanSecondary(tab.path); }
      else if (action === 'rename' && selected.length === 1) { const name = window.prompt('Rename item', selected[0].name); if (!name) return; await api.renameItem(selected[0].path, name); scanSecondary(tab.path); }
    } catch (error) { state.secondary.error = errorText(error); renderSecondaryEntries(); }
  });
  ui.commandLayout.addEventListener('click', () => { if (ui.layoutMenu.hidden) openLayoutMenu(ui.commandLayout); else closeContextMenu(); });
  ui.commandSort.addEventListener('click', () => { if (ui.sortMenu.hidden) openSortMenu(ui.commandSort); else closeContextMenu(); });
  ui.sortMenu.addEventListener('click', event => {
    const key = event.target.closest('[data-command-sort]')?.dataset.commandSort;
    if (!key) return;
    closeContextMenu(); setSort(key);
  });
  ui.contextMenu.addEventListener('click', (event) => {
    const item = event.target.closest('[data-menu-action]');
    if (!item || item.disabled) return;
    const entry = state.contextEntry;
    void runContextAction(item.dataset.menuAction, entry);
  });
  ui.contextSearch.addEventListener('input', () => filterContextMenu(ui.contextSearch.value));
  ui.contextSearch.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeContextMenu(true); return; }
    if (event.key === 'ArrowDown') { event.preventDefault(); enabledMenuItems()[0]?.focus(); return; }
    if (event.key === 'Enter') { const first = enabledMenuItems()[0]; if (first) { event.preventDefault(); first.click(); } }
  });
  ui.contextMenu.addEventListener('keydown', (event) => {
    if (event.target === ui.contextSearch) return;
    const items = enabledMenuItems();
    const current = items.indexOf(document.activeElement);
    let next = current;
    if (event.key === 'ArrowDown') next = (current + 1 + items.length) % items.length;
    else if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeContextMenu(true); return; }
    else if (event.key === 'Tab') { event.preventDefault(); next = event.shiftKey ? (current - 1 + items.length) % items.length : (current + 1 + items.length) % items.length; }
    else return;
    event.preventDefault(); items[next]?.focus();
  });
  ui.folderMenu.addEventListener('click', event => {
    const action = event.target.closest('[data-folder-action]')?.dataset.folderAction;
    if (!action) return;
    if (action === 'layout') { openLayoutMenu(event.target.closest('[data-folder-action]')); return; }
    closeContextMenu();
    if (action === 'copy') copyEntries(availableEntries().filter(entry => state.selectedPaths.includes(entry.path)));
    else if (action === 'paste') void pasteIntoCurrentFolder();
    else if (action === 'copy-path') void api.copyPath(state.currentPath).then(() => { ui.status.textContent = 'Copied current folder path.'; }).catch(error => { state.error = errorText(error); updateStatus(); });
    else if (action === 'refresh') ui.commandRefresh.click();
    else if (action === 'goto') openNavigation();
    else if (action === 'toggle-details') ui.commandDetails.click();
  });
  ui.layoutMenu.addEventListener('click', event => {
    const mode = event.target.closest('[data-layout-action]')?.dataset.layoutAction;
    if (!mode) return;
    closeContextMenu(); setLayoutMode(mode);
  });
  ui.zipMenu.addEventListener('click', event => {
    const action = event.target.closest('[data-zip-action]')?.dataset.zipAction;
    const entry = state.contextEntry;
    if (!action || !entry || event.target.closest('[data-zip-action]')?.disabled) return;
    closeContextMenu();
    if (action === 'open') void activate(entry);
  });
  ui.zipMenu.addEventListener('keydown', event => {
    const items = [...ui.zipMenu.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); ui.zipMenu.hidden = true; ui.contextMenu.querySelector('[data-menu-action="zip"]')?.setAttribute('aria-expanded', 'false'); ui.contextMenu.querySelector('[data-menu-action="zip"]')?.focus(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Tab'].includes(event.key)) return;
    event.preventDefault(); const delta = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
    items[(index + delta + items.length) % items.length]?.focus();
  });
  const layoutTrigger = ui.folderMenu.querySelector('[data-folder-action="layout"]');
  layoutTrigger.addEventListener('pointerenter', () => openLayoutMenu(layoutTrigger));
  layoutTrigger.addEventListener('pointerleave', () => scheduleSubmenuClose(ui.layoutMenu, layoutTrigger));
  ui.layoutMenu.addEventListener('pointerenter', clearSubmenuClose);
  ui.layoutMenu.addEventListener('pointerleave', () => scheduleSubmenuClose(ui.layoutMenu, layoutTrigger));
  const zipTrigger = ui.contextMenu.querySelector('[data-menu-action="zip"]');
  zipTrigger.addEventListener('pointerenter', () => { if (state.contextEntry) openZipMenu(zipTrigger, state.contextEntry); });
  zipTrigger.addEventListener('pointerleave', () => scheduleSubmenuClose(ui.zipMenu, zipTrigger));
  ui.zipMenu.addEventListener('pointerenter', clearSubmenuClose);
  ui.zipMenu.addEventListener('pointerleave', () => scheduleSubmenuClose(ui.zipMenu, zipTrigger));
  ui.layoutMenu.addEventListener('keydown', event => {
    const items = [...ui.layoutMenu.querySelectorAll('[role="menuitemradio"]')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); ui.layoutMenu.hidden = true; ui.folderMenu.querySelector('[data-folder-action="layout"]').setAttribute('aria-expanded', 'false'); ui.folderMenu.querySelector('[data-folder-action="layout"]')?.focus(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Tab'].includes(event.key)) return;
    event.preventDefault(); const delta = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
    items[(index + delta + items.length) % items.length]?.focus();
  });
  ui.sortMenu.addEventListener('keydown', event => {
    const items = [...ui.sortMenu.querySelectorAll('[role="menuitemradio"]')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); closeContextMenu(); ui.commandSort.focus(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Tab'].includes(event.key)) return;
    event.preventDefault(); const delta = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
    items[(index + delta + items.length) % items.length]?.focus();
  });
  ui.folderMenu.addEventListener('keydown', event => {
    const items = [...ui.folderMenu.querySelectorAll('[role="menuitem"]')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); closeContextMenu(true); return; }
    if (!['ArrowDown', 'ArrowUp', 'Tab'].includes(event.key)) return;
    event.preventDefault();
    const delta = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
    items[(index + delta + items.length) % items.length]?.focus();
  });
  ui.tabMenu.addEventListener('click', event => {
    const action = event.target.closest('[data-tab-action]')?.dataset.tabAction;
    const dockContext = state.contextDockTab;
    if (dockContext && action) {
      const { pane, tab } = dockContext; state.contextDockTab = null; closeContextMenu();
      if (action === 'copy-path') void api.copyPath(tab.path);
      else if (action === 'duplicate') { const copy = { ...tab, id: `${pane.id}-tab-${pane.nextTab++}`, history: tab.history.slice() }; pane.tabs.push(copy); pane.activeId = copy.id; pane.load(copy.path); }
      else if (action === 'move-pane') { makeDockedPane(tab.path, 'right'); pane.tabs = pane.tabs.filter(item => item !== tab); if (pane.tabs.length) { pane.activeId = pane.tabs[0].id; pane.load(pane.tabs[0].path); } else pane.destroy(); }
      else if (action === 'close') { pane.tabs = pane.tabs.filter(item => item !== tab); if (pane.tabs.length) { pane.activeId = pane.tabs[0].id; pane.load(pane.tabs[0].path); } else pane.destroy(); }
      return;
    }
    const tabId = state.contextTabId;
    const tab = state.tabs.find(candidate => candidate.id === tabId);
    if (!action || !tab) return;
    closeContextMenu();
    if (action === 'duplicate') duplicateTab(tabId);
    else if (action === 'close-pane' && paneMode) window.parent.postMessage({ type: 'morrow-close-pane', paneId }, '*');
    else if (action === 'move-pane') {
      saveActiveTab();
      if (paneMode) window.parent.postMessage({ type: 'morrow-new-pane', sourcePane: paneId, tab }, '*');
      else { makeDockedPane(tab.path, 'right', tab); closeTab(tabId); }
    }
    else if (action === 'copy-path') void api.copyPath(tab.path).then(() => { ui.status.textContent = 'Copied tab folder path.'; });
    else if (action === 'close') closeTab(tabId);
    else if (action === 'close-others') closeTabs(state.tabs.filter(candidate => candidate.id !== tabId).map(candidate => candidate.id));
    else if (action === 'close-right') { const index = state.tabs.findIndex(candidate => candidate.id === tabId); closeTabs(state.tabs.slice(index + 1).map(candidate => candidate.id)); }
  });
  ui.tabMenu.addEventListener('keydown', event => {
    const items = [...ui.tabMenu.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); closeContextMenu(true); return; }
    if (!['ArrowDown', 'ArrowUp', 'Tab'].includes(event.key)) return;
    event.preventDefault(); const delta = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
    items[(index + delta + items.length) % items.length]?.focus();
  });
  ui.renameConfirm.addEventListener('click', () => { void confirmRename(); });
  ui.renameCancel.addEventListener('click', closeRename);
  ui.renameInput.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); void confirmRename(); } else if (event.key === 'Escape') { event.preventDefault(); closeRename(); } });
  ui.renameModal.addEventListener('pointerdown', event => { if (event.target === ui.renameModal) closeRename(); });
  document.addEventListener('pointerdown', (event) => { if ((!ui.contextMenu.hidden && !ui.contextMenu.contains(event.target) && !ui.zipMenu.contains(event.target)) || (!ui.folderMenu.hidden && !ui.folderMenu.contains(event.target) && !ui.layoutMenu.contains(event.target)) || (!ui.layoutMenu.hidden && !ui.layoutMenu.contains(event.target) && !ui.folderMenu.contains(event.target) && !ui.commandLayout.contains(event.target)) || (!ui.sortMenu.hidden && !ui.sortMenu.contains(event.target) && !ui.commandSort.contains(event.target)) || (!ui.zipMenu.hidden && !ui.zipMenu.contains(event.target) && !ui.contextMenu.contains(event.target)) || (!ui.tabMenu.hidden && !ui.tabMenu.contains(event.target))) closeContextMenu(); });
  $('folder-tasks').addEventListener('click', () => openFolderTasks());
  document.addEventListener('keydown', (event) => {
    if (document.querySelector('#folder-tasks-dialog[open]')) return;
    if (event.key === 'Escape' && state.internalDragActive) {
      event.preventDefault(); finishInternalDrag({ pointerId: state.pointerCandidate?.pointerId }, true); return;
    }
    if (!ui.navigationModal.hidden) return;
    const isMac = navigator.platform.toLowerCase().includes('mac');
    const mod = isMac ? event.metaKey : event.ctrlKey;
    const editable = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    if (!editable && mod && !event.shiftKey && event.key.toLowerCase() === 'c') {
      const selected = availableEntries().filter(entry => state.selectedPaths.includes(entry.path));
      if (selected.length) { event.preventDefault(); copyEntries(selected); }
    }
    if (!editable && mod && !event.shiftKey && event.key.toLowerCase() === 'v' && state.clipboardEntries.length) { event.preventDefault(); void pasteIntoCurrentFolder(); }
    if (!editable && event.key === 'F2') { const entry = availableEntries().find(candidate => candidate.path === state.selectedPath); if (entry) { event.preventDefault(); openRename(entry); } }
    if (mod && event.key.toLowerCase() === 'l') { event.preventDefault(); showPathEditor(); }
    if (mod && !event.shiftKey && event.key.toLowerCase() === 'f') { event.preventDefault(); openFolderSearch(); }
    if ((isMac && event.metaKey && event.shiftKey && event.key.toLowerCase() === 'g') || (!isMac && event.ctrlKey && event.key.toLowerCase() === 'g')) { event.preventDefault(); openNavigation(); }
    if (mod && event.shiftKey && event.key.toLowerCase() === 't') { event.preventDefault(); reopenTab(); }
    if (mod && event.shiftKey && event.key.toLowerCase() === 'd') { event.preventDefault(); duplicateTab(); }
    if (mod && event.shiftKey && event.key.toLowerCase() === 'f') { event.preventDefault(); openNavigation('tabs'); }
    if (mod && !event.shiftKey && event.key.toLowerCase() === 'w') {
      event.preventDefault();
      if (!$('display-panel').hidden) setDisplayOpen(false, true);
      else closeTab(state.activeTabId);
    }
    if ((!isMac && event.altKey && event.key === 'ArrowLeft') || (isMac && event.metaKey && event.key === '[')) { event.preventDefault(); ui.back.click(); }
    if ((!isMac && event.altKey && event.key === 'ArrowRight') || (isMac && event.metaKey && event.key === ']')) { event.preventDefault(); ui.forward.click(); }
    if ((!isMac && event.altKey && event.key === 'ArrowUp') || (isMac && event.metaKey && event.key === 'ArrowUp')) { event.preventDefault(); ui.up.click(); }
  });
  function setDisplayOpen(open, focus = false) {
    if (paneMode) {
      if (open) window.parent.postMessage({ type: 'morrow-show-display' }, '*');
      return;
    }
    $('display-panel').hidden = !open;
    $('command-display').setAttribute('aria-expanded', String(open));
    renderTabs();
    scheduleRender();
    if (focus) (open ? themeSelect : $('command-display')).focus();
  }

  $('command-display').addEventListener('click', () => setDisplayOpen($('display-panel').hidden, true));
  $('close-display').addEventListener('click', () => setDisplayOpen(false, true));
  $('display-panel').addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setDisplayOpen(false, true);
    }
  });
  bindAppearanceSelect($('font-size-select'), 'sorlo.font-size', 'default', value => {
    document.documentElement.dataset.fontSize = value;
    scheduleRender();
  });
  const backgroundSelect = $('background-select');
  const chooseBackground = $('choose-background');
  const resetBackground = $('reset-background');
  const backgroundStatus = $('background-status');
  const backgroundImageKey = 'sorlo.background-image';
  const backgroundVisibilityKey = 'sorlo.background-visibility';
  const backgroundVisibility = $('background-visibility');
  const visibilityControl = $('background-visibility-control');
  function applyBackgroundVisibility(value) {
    backgroundVisibility.value = value || '65';
    backgroundVisibility.setAttribute('aria-valuetext', `${backgroundVisibility.value}%`);
    document.documentElement.style.setProperty('--custom-file-tint-strength', `${100 - Number(backgroundVisibility.value)}%`);
  }
  try { applyBackgroundVisibility(localStorage.getItem(backgroundVisibilityKey)); }
  catch { applyBackgroundVisibility(null); }
  backgroundVisibility.addEventListener('input', () => applyBackgroundVisibility(backgroundVisibility.value));
  backgroundVisibility.addEventListener('change', () => {
    try { localStorage.setItem(backgroundVisibilityKey, backgroundVisibility.value); }
    catch { backgroundStatus.textContent = 'Sorlo could not save background visibility.'; }
  });
  let backgroundImage = '';
  function applyBackground() {
    const custom = Boolean(backgroundImage);
    backgroundSelect.querySelector('[value="custom"]').disabled = !custom;
    resetBackground.disabled = !custom && backgroundSelect.value === 'theme';
    visibilityControl.hidden = !custom || backgroundSelect.value !== 'custom';
    $('background-fit-control').hidden = visibilityControl.hidden;
    $('background-position-control').hidden = visibilityControl.hidden;
    document.documentElement.dataset.fileBackground = backgroundSelect.value === 'custom' && !custom ? 'theme' : backgroundSelect.value;
    if (custom) document.documentElement.style.setProperty('--custom-file-image', `url("${backgroundImage}")`);
    else document.documentElement.style.removeProperty('--custom-file-image');
  }
  function readBackgroundImage(value) {
    backgroundImage = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value || '') ? value : '';
    applyBackground();
  }
  try { readBackgroundImage(localStorage.getItem(backgroundImageKey)); } catch { /* Use the theme background. */ }
  bindAppearanceSelect(backgroundSelect, 'sorlo.background', 'theme', applyBackground);
  window.addEventListener('storage', event => {
    if (event.key === backgroundImageKey) readBackgroundImage(event.newValue);
    if (event.key === backgroundVisibilityKey) applyBackgroundVisibility(event.newValue);
  });
  chooseBackground.addEventListener('click', async () => {
    chooseBackground.disabled = true;
    backgroundStatus.textContent = '';
    try {
      const selected = await api.chooseBackground();
      if (!selected) return;
      localStorage.setItem(backgroundImageKey, selected);
      readBackgroundImage(selected);
      backgroundSelect.value = 'custom';
      backgroundSelect.dispatchEvent(new Event('change'));
      backgroundStatus.textContent = 'Custom background saved.';
    } catch (error) {
      backgroundStatus.textContent = error.name === 'QuotaExceededError'
        ? 'Sorlo could not save this background. Try a smaller image.'
        : errorText(error, 'The background image could not be loaded.').replace(/^Error invoking remote method '[^']+': Error: /, '');
    } finally { chooseBackground.disabled = false; }
  });
  resetBackground.addEventListener('click', () => {
    try {
      localStorage.removeItem(backgroundImageKey);
      readBackgroundImage('');
      backgroundSelect.value = 'theme';
      backgroundSelect.dispatchEvent(new Event('change'));
      backgroundStatus.textContent = 'Theme background restored.';
    } catch { backgroundStatus.textContent = 'Sorlo could not reset the saved background.'; }
  });
  bindAppearanceSelect($('background-fit'), 'sorlo.background-fit', 'fill', value => {
    document.documentElement.dataset.backgroundFit = value;
  });
  bindAppearanceSelect($('background-position'), 'sorlo.background-position', 'center', value => {
    document.documentElement.style.setProperty('--custom-file-position', value);
  });
  bindAppearanceSelect($('summary-style'), 'sorlo.summary-style', 'balanced', () => {});
  const savedModel = $('local-model-setting');
  try { savedModel.value = localStorage.getItem('sorlo.local-model') || ''; } catch { /* Use the launch model. */ }
  if (window.askSorlo) {
    void window.askSorlo.settings().then(settings => {
      if (settings.ollamaModel) savedModel.placeholder = settings.ollamaModel;
    }).catch(() => {});
  }
  $('save-local-model').addEventListener('click', () => {
    const value = savedModel.value.trim();
    const status = $('local-model-status');
    if (value && (!/^[\w./:-]{1,128}$/.test(value) || /cloud|https?:/i.test(value))) {
      status.textContent = 'Enter the name of an installed local Ollama model.';
      return;
    }
    try {
      if (value) localStorage.setItem('sorlo.local-model', value);
      else localStorage.removeItem('sorlo.local-model');
      status.textContent = value ? 'Local model saved.' : 'Using the launch setting.';
      window.dispatchEvent(new Event('sorlo-local-model-changed'));
    } catch { status.textContent = 'Sorlo could not save the model setting.'; }
  });
  const rememberViews = $('remember-folder-views');
  const columnSettings = [...document.querySelectorAll('[data-column-setting]')];
  function applyColumns(hidden = []) {
    for (const input of columnSettings) {
      input.checked = !hidden.includes(input.dataset.columnSetting);
      document.documentElement.toggleAttribute('data-hide-column-' + input.dataset.columnSetting, !input.checked);
    }
  }
  function hiddenColumns() {
    return columnSettings.filter(input => !input.checked).map(input => input.dataset.columnSetting);
  }
  function saveFolderView() {
    if (!state.currentPath || !rememberViews.checked) return;
    const views = new Map(readPreference(folderViewsKey, []));
    views.delete(state.currentPath);
    views.set(state.currentPath, { layout: state.layoutMode, sort: [state.sortKey, state.sortDir], hidden: hiddenColumns() });
    savePreference(folderViewsKey, [...views].slice(-300));
  }
  function restoreFolderView(path) {
    const view = rememberViews.checked ? new Map(readPreference(folderViewsKey, [])).get(path) : null;
    let layout;
    try { layout = localStorage.getItem('morrow.layoutMode'); } catch { /* Use the default layout. */ }
    const settings = prefs.get();
    const [sort, direction] = view?.sort || [settings.sortKey, settings.sortDirection === 'descending' ? -1 : 1];
    applyColumns(view?.hidden || readPreference('sorlo.hidden-columns', []));
    setLayoutMode(view?.layout || settings.layoutMode || layout || 'comfortable-list', false);
    applySort([...columns, 'name', 'recent', 'least'].includes(sort) ? sort : 'name', direction);
  }
  rememberViews.checked = readPreference('sorlo.remember-folder-views', false);
  rememberViews.addEventListener('change', () => {
    savePreference('sorlo.remember-folder-views', rememberViews.checked);
    if (rememberViews.checked) saveFolderView();
    else restoreFolderView(state.currentPath);
  });
  for (const input of columnSettings) input.addEventListener('change', () => {
    const hidden = hiddenColumns();
    applyColumns(hidden);
    if (rememberViews.checked) saveFolderView();
    else savePreference('sorlo.hidden-columns', hidden);
  });

  function syncSidebarSettings() {
    const location = $('sidebar-location');
    const oldLocation = location.value;
    location.replaceChildren(...displayedPlaces.map(place => new Option(place.name + (sidebarPreferences.hidden?.includes(place.path) ? ' (hidden)' : ''), place.path)));
    if ([...location.options].some(option => option.value === oldLocation)) location.value = oldLocation;
    $('toggle-sidebar-location').disabled = !location.value;
    $('toggle-sidebar-location').textContent = sidebarPreferences.hidden?.includes(location.value) ? 'Show location' : 'Hide location';
    const favorite = $('sidebar-favorite');
    const oldFavorite = favorite.value;
    favorite.replaceChildren(...sortedFavorites().map(path => new Option(state.favoriteDetails.get(path)?.name || basename(path), path)));
    if ([...favorite.options].some(option => option.value === oldFavorite)) favorite.value = oldFavorite;
    const members = sortedFavorites().filter(path => favoriteGroup(path) === favoriteGroup(favorite.value));
    const index = members.indexOf(favorite.value);
    $('favorite-group').value = favoriteGroup(favorite.value);
    $('save-favorite-group').disabled = !favorite.value;
    $('favorite-up').disabled = index <= 0;
    $('favorite-down').disabled = index < 0 || index === members.length - 1;
  }
  function saveSidebar(preferences) {
    if (!savePreference(sidebarKey, preferences)) return;
    sidebarPreferences = preferences;
    renderPlaces(displayedPlaces);
    updateNavigation();
  }
  $('sidebar-location').addEventListener('change', syncSidebarSettings);
  $('sidebar-favorite').addEventListener('change', syncSidebarSettings);
  $('toggle-sidebar-location').addEventListener('click', () => {
    const path = $('sidebar-location').value;
    const hidden = new Set(sidebarPreferences.hidden || []);
    if (hidden.has(path)) hidden.delete(path); else hidden.add(path);
    saveSidebar({ ...sidebarPreferences, hidden: [...hidden] });
  });
  $('save-favorite-group').addEventListener('click', () => {
    const path = $('sidebar-favorite').value;
    const groups = { ...sidebarPreferences.groups, [path]: $('favorite-group').value.trim() };
    if (!groups[path]) delete groups[path];
    saveSidebar({ ...sidebarPreferences, groups });
  });
  for (const [id, delta] of [['favorite-up', -1], ['favorite-down', 1]]) {
    $(id).addEventListener('click', () => {
      const path = $('sidebar-favorite').value;
      const order = sortedFavorites();
      const members = order.filter(item => favoriteGroup(item) === favoriteGroup(path));
      const next = members[members.indexOf(path) + delta];
      if (!next) return;
      void reorderFavorite(path, next, delta > 0);
    });
  }
  window.addEventListener('storage', event => {
    if (event.key !== sidebarKey) return;
    sidebarPreferences = readPreference(sidebarKey, {});
    renderPlaces(displayedPlaces);
    updateNavigation();
  });
  const startupFolderKey = 'sorlo.startup-folder';
  const restoreWorkspace = $('restore-workspace');
  restoreWorkspace.checked = readPreference(workspaceRestoreKey, false);
  function showStartupFolder(folder) {
    const cloudRoot = state.home + '/Library/Mobile Documents/com~apple~CloudDocs';
    $('startup-folder-path').textContent = folder.startsWith(cloudRoot + '/') ? 'iCloud Drive → ' + folder.slice(cloudRoot.length + 1) : folder || 'Home';
    $('startup-folder-path').title = folder;
  }
  function saveStartupFolder(folder) {
    if (!savePreference(startupFolderKey, folder)) {
      $('startup-status').textContent = 'Sorlo could not save the startup folder.';
      return;
    }
    showStartupFolder(folder);
    $('startup-status').textContent = 'Startup folder saved.';
  }
  $('choose-startup-folder').addEventListener('click', async () => {
    try {
      const folder = await api.chooseSetupFolder('startup');
      if (!folder) return;
      if (!await api.canOpenFolder(folder)) throw new Error('Sorlo could not access this folder.');
      saveStartupFolder(folder);
    } catch (error) { $('startup-status').textContent = errorText(error, 'Could not choose a startup folder.'); }
  });
  $('use-home-startup').addEventListener('click', () => saveStartupFolder(''));
  restoreWorkspace.addEventListener('change', () => {
    savePreference(workspaceRestoreKey, restoreWorkspace.checked);
    if (restoreWorkspace.checked) saveWorkspace();
  });
  function workspaceTabs() {
    return {
      paths: state.tabs.map(tab => tab.path).slice(0, 40),
      active: state.tabs.findIndex(tab => tab.id === state.activeTabId)
    };
  }
  function saveWorkspace() {
    if (paneMode) {
      if (state.tabs.length) window.parent.postMessage({ type: 'sorlo-workspace-tabs', tabs: workspaceTabs() }, '*');
      return;
    }
    if (!workspaceReady || explicitLaunchPath || !restoreWorkspace.checked || !state.tabs.length) return;
    const secondary = !ui.secondaryBrowser.hidden && ui.secondaryBrowser.querySelector('.pane-frame');
    const docked = state.dockedPanes.filter(pane => pane.frame && paneWorkspaces.has(pane.frame)).map(pane => ({
      position: pane.position, tabs: paneWorkspaces.get(pane.frame)
    }));
    savePreference(workspaceKey, {
      tabs: workspaceTabs(), split: Boolean(secondary), secondary: secondary ? paneWorkspaces.get(secondary) : null, docked
    });
  }
  async function availableWorkspaceTabs(snapshot) {
    if (!Array.isArray(snapshot?.paths)) return null;
    const candidates = snapshot.paths.slice(0, 40);
    const availability = await Promise.all(candidates.map(path => api.canOpenFolder(path)));
    const paths = candidates.filter((_, index) => availability[index]);
    return { paths, active: paths.indexOf(candidates[snapshot.active]) };
  }
  function restoreTabs(snapshot, fallback) {
    const paths = Array.isArray(snapshot?.paths) ? snapshot.paths.filter(path => typeof path === 'string' && path).slice(0, 40) : [];
    if (!paths.length) { createTab(fallback, true); return; }
    const tabs = paths.map(path => createTab(path, false, state.tabs.length, true));
    switchTab(tabs[snapshot.active]?.id || tabs[0].id);
  }
  function restorePaneTabs(frame, snapshot) {
    if (!snapshot?.paths?.length) return;
    // The child queues the snapshot if its initial folder is still loading.
    paneWorkspaces.set(frame, snapshot);
    frame.addEventListener('load', () => frame.contentWindow.postMessage({ type: 'sorlo-restore-tabs', tabs: snapshot }, '*'), { once: true });
  }

  bindAppearanceToggle($('storage-meters-setting'), 'storage-meters');
  bindAppearanceToggle($('item-count-setting'), 'item-count');
  bindAppearanceToggle($('status-bar-setting'), 'status-bar');
  bindAppearanceToggle($('storage-widget-setting'), 'storage-widget', false);
  bindAppearanceToggle($('recent-widget-setting'), 'recent-widget', false);
  bindAppearanceToggle($('selection-widget-setting'), 'selection-widget', false);
  renderRecentWidget();

  window.addEventListener('storage', event => {
    if (event.key?.startsWith(folderIconPrefix)) scheduleRender();
    if (event.key === 'morrow.recentFolders') {
      readRecentFolders(event.newValue);
      renderRecentWidget();
    }
  });
  window.addEventListener('resize', () => { closeContextMenu(); scheduleRender(); });
  window.addEventListener('blur', () => {
    closeContextMenu();
    if (state.internalDragActive) finishInternalDrag({ pointerId: state.pointerCandidate?.pointerId }, true);
  });
  window.addEventListener('focus', () => { void refreshDrives(); });
  favoritesChannel?.addEventListener('message', event => applyFavorites(event.data));
  window.addEventListener('beforeunload', () => { cancelCurrent(); paneChannel?.close(); favoritesChannel?.close(); });
  if (window.innerWidth <= 800) { ui.workspace.classList.add('details-hidden'); ui.commandDetails.setAttribute('aria-expanded', 'false'); }
  syncAssistantRail();

  let previousPreferences = prefs.get();
  showPane(previousPreferences.startPane);
  window.addEventListener('sorlo-settings-change', event => {
    const value = event.detail, previous = previousPreferences; previousPreferences = value;
    if (state.layoutMode !== value.layoutMode) setLayoutMode(value.layoutMode);
    if (value.detailsWidth !== previous.detailsWidth) setDetailsWidth(value.detailsWidth, false);
    if (value.sortKey !== state.sortKey || (value.sortDirection === 'descending' ? -1 : 1) !== state.sortDir) {
      state.sortKey = value.sortKey; state.sortDir = value.sortDirection === 'descending' ? -1 : 1; syncSortIndicators(); scheduleSort(true);
    }
    if (value.thumbnails !== previous.thumbnails) scheduleRender();
    if (value.previewEnabled !== previous.previewEnabled) {
      const selected = state.assistantEntry; if (selected) void renderFilePreview(selected);
    }
    if (value.autoSummary !== previous.autoSummary) updateAssistantEditor(state.assistantEntry ? [state.assistantEntry] : []);
  });
  if (!api) { state.error = 'Desktop file access is unavailable.'; updateStatus(); updateEmpty(); return; }
  if (window.askSorlo) {
    const request = ++state.askAccessRequest;
    void window.askSorlo.accessList().then(paths => {
      if (request !== state.askAccessRequest) return;
      state.askAllowed = new Set(paths); scheduleRender();
    }).catch(error => { state.error = errorText(error, 'Ask Sorlo access settings could not be loaded.'); updateStatus(); });
  }
  if (!paneMode && window.askSorlo) {
    chat = window.mountAskSorlo({
      folder: () => (state.sharedSelectionFrame && state.sharedSearchFolder) || state.currentPath,
      reveal: file => {
        const frame = ui.primaryBrowser.hidden && ui.workspace.querySelector('.pane-frame');
        if (frame) frame.contentWindow.postMessage({ type: 'morrow-ask-reveal', file }, '*');
        else revealChatSource(file);
      },
      openFolder: async folder => {
        const result = await api.openPath(folder);
        if (!result?.directory) throw new Error(result?.error || 'This folder is no longer available.');
        navigate(result.path || folder);
      }
    });
  }
  Promise.resolve(api.getPlaces()).then(async (data) => {
    state.home = data.home || '';
    state.separator = data.separator || '/';
    if (data.platform === 'win32') ui.contextMenu.querySelector('[data-menu-action="trash"]').textContent = 'Move to Recycle Bin…';
    ui.revealLabel.textContent = data.platform === 'darwin' ? 'Reveal in Finder' : 'Show in File Explorer';
    basePlaces = data.places || [];
    renderPlaces(basePlaces);
    void Promise.resolve(legacyFavorites.length ? api.importFavorites(legacyFavorites) : api.getFavorites()).then(favorites => {
      applyFavorites(favorites);
      try { localStorage.removeItem('sorlo.favorites'); } catch { /* Migration cleanup is optional. */ }
    }).catch(error => { state.error = errorText(error, 'Sorlo Favorites could not be loaded.'); updateStatus(); });
    let savedStartup = readPreference(startupFolderKey, null);
    if (!paneMode && !explicitLaunchPath && savedStartup === null && data.startupFolder && await api.canOpenFolder(data.startupFolder)) {
      savedStartup = data.startupFolder;
      savePreference(startupFolderKey, savedStartup);
    }
    showStartupFolder(savedStartup || '');
    const startup = !paneMode && !explicitLaunchPath && savedStartup && await api.canOpenFolder(savedStartup) ? savedStartup : '';
    if (!paneMode && !explicitLaunchPath && savedStartup && !startup) $('startup-status').textContent = 'Startup folder unavailable. Sorlo will use Home.';
    const fallback = explicitLaunchPath || startup || state.home || data.places?.[0]?.path;
    const saved = !paneMode && !explicitLaunchPath && restoreWorkspace.checked ? readPreference(workspaceKey, null) : null;
    if (saved?.tabs?.paths?.length) {
      const docked = (saved.docked || []).slice(0, 4);
      const [primary, secondary, ...dockTabs] = await Promise.all([
        availableWorkspaceTabs(saved.tabs), availableWorkspaceTabs(saved.secondary),
        ...docked.map(pane => availableWorkspaceTabs(pane.tabs))
      ]);
      restoreTabs(primary, fallback);
      if (saved.split) setSplitOpen(true, true, secondary);
      for (const [index, pane] of docked.entries()) {
        const tabs = dockTabs[index];
        const path = tabs?.paths[tabs.active] || tabs?.paths[0];
        if (path) makeDockedPane(path, pane.position, null, tabs);
      }
    } else restoreTabs(pendingPaneTabs, fallback);
    pendingPaneTabs = null;
    workspaceReady = true;
    saveWorkspace();
    void refreshDrives(true);
  }).catch((error) => { state.error = errorText(error); updateStatus(); updateEmpty(); });
})();
