# Sorlo Favorites handover

**Prepared:** 18 November 2026  
**Purpose:** Port the completed Sorlo Favorites feature to an older Sorlo codebase without applying the changes automatically.

## Outcome in the current prototype

The completed feature provides:

- A star button on every file and folder row.
- Add/remove through the row star or the normal file context menu.
- Durable, per-user storage in Electron's application-data directory.
- Atomic JSON replacement and serialized writes so concurrent updates do not lose favorites.
- One-time migration from the earlier `localStorage` list.
- Cross-window and cross-pane refresh through `BroadcastChannel`.
- A **Sorlo Favorites** section below **This Computer**.
- Folder icons for folders and native system file-type icons for files.
- A small trailing gold star as the favorite marker.
- Direct activation: clicking a favorite opens a folder in Sorlo or opens a file with its default application.
- The normal file action menu on right-click, including Open, Open With, Rename, Remove from Favorites, Copy Path, and Reveal.
- Unavailable references remain stored instead of being silently deleted.
- A 1,000-item safety limit and validation for malformed paths/storage files.

Favorites are references only. The implementation never copies, uploads, edits, or deletes the referenced item.

## Architecture

```text
renderer star/context action
        │
        ▼
typed preload API
        │ Electron IPC
        ▼
FavoritesStore in the main process
        │
        ▼
<Electron userData>/favorites.json
```

The backend is intentionally isolated in one transferable file: `app/favorites-service.js`. The remaining edits only connect that service to the existing UI.

## Files involved

| File | Required change |
| --- | --- |
| `app/favorites-service.js` | Add the complete backend below. |
| `app/main.js` | Register the backend IPC handlers after Electron is ready. |
| `app/preload.js` | Expose four narrowly scoped methods. |
| `app/api.d.ts` | Add the typed API declarations. |
| `app/renderer.js` | Load, display, toggle, activate, and synchronize favorites. |
| `app/index.html` | Add the context-menu Favorite command if the older UI lacks it. |
| `app/styles.css` | Add row-star and sidebar-favorite styling. |
| `test/favorites-service.test.js` | Add backend regression coverage. |
| `scripts/smoke-electron.js` | Optionally add the UI regression flow described below. |

## Recommended porting order

1. Copy `favorites-service.js` and run its tests.
2. Register the IPC handlers in `main.js`.
3. Add the preload and TypeScript declarations.
4. Add renderer state, loading, migration, and toggling.
5. Add the inline star while excluding it from row pointer capture.
6. Render the sidebar section and attach direct-open/context-menu behavior.
7. Add CSS without changing the older version's broader visual system.
8. Run the manual and automated checks at the end of this document.

---

## 1. Complete backend file

Create `app/favorites-service.js` with the following contents:

```js
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const FORMAT_VERSION = 1;
const MAX_FAVORITES = 1000;

function normalizeFavorite(value) {
  if (typeof value !== 'string' || !value || value.length > 32767 || value.includes('\0')) {
    throw new Error('Invalid favorite path.');
  }
  return path.resolve(value);
}

function decodeFavorites(value) {
  if (!value || value.version !== FORMAT_VERSION || !Array.isArray(value.favorites)) {
    throw new Error('The Sorlo Favorites file has an unsupported format.');
  }
  const favorites = [];
  for (const item of value.favorites) {
    const candidate = typeof item === 'string' ? item : item?.path;
    try {
      const normalized = normalizeFavorite(candidate);
      if (!favorites.includes(normalized)) favorites.push(normalized);
    } catch { /* Keep valid references if one record is malformed. */ }
    if (favorites.length >= MAX_FAVORITES) break;
  }
  return favorites;
}

async function describeFavorite(location) {
  const name = path.basename(location) || location;
  try {
    const stat = await fs.promises.lstat(location);
    const extension = path.extname(name).slice(1).toLocaleUpperCase();
    return {
      path: location,
      name,
      isDirectory: stat.isDirectory(),
      isSymlink: stat.isSymbolicLink(),
      kind: stat.isDirectory() ? 'Folder' : extension || 'File',
      available: true
    };
  } catch {
    return {
      path: location,
      name,
      isDirectory: false,
      isSymlink: false,
      kind: 'Unavailable',
      available: false
    };
  }
}

class FavoritesStore {
  constructor(filePath) {
    if (typeof filePath !== 'string' || !filePath) {
      throw new Error('A favorites storage path is required.');
    }
    this.filePath = filePath;
    this.loaded = false;
    this.loading = null;
    this.favorites = [];
    this.pending = Promise.resolve();
  }

  async load() {
    if (this.loaded) return this.list();
    if (!this.loading) {
      this.loading = (async () => {
        try {
          const document = JSON.parse(await fs.promises.readFile(this.filePath, 'utf8'));
          this.favorites = decodeFavorites(document);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          this.favorites = [];
        }
        this.loaded = true;
      })().finally(() => { this.loading = null; });
    }
    await this.loading;
    return this.list();
  }

  list() {
    return this.favorites.slice();
  }

  async details() {
    await this.load();
    const details = new Array(this.favorites.length);
    let next = 0;

    async function worker() {
      while (true) {
        const index = next++;
        if (index >= details.length) return;
        details[index] = await describeFavorite(this.favorites[index]);
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(16, details.length) }, worker.bind(this))
    );
    return details;
  }

  async set(location, favorite) {
    const normalized = normalizeFavorite(location);
    if (typeof favorite !== 'boolean') {
      throw new Error('Favorite state must be true or false.');
    }

    return this.#enqueue(async () => {
      await this.load();
      const exists = this.favorites.includes(normalized);
      let next = this.list();

      if (favorite && !exists) {
        if (this.favorites.length >= MAX_FAVORITES) {
          throw new Error(`Sorlo Favorites is limited to ${MAX_FAVORITES} items.`);
        }
        next.push(normalized);
      } else if (!favorite && exists) {
        next = this.favorites.filter(item => item !== normalized);
      }

      if (exists !== favorite) {
        await this.#write(next);
        this.favorites = next;
      }
      return this.list();
    });
  }

  async import(paths) {
    if (!Array.isArray(paths)) {
      throw new Error('Favorites import must be a list of paths.');
    }

    return this.#enqueue(async () => {
      await this.load();
      const next = this.list();
      let changed = false;

      for (const value of paths) {
        let normalized;
        try { normalized = normalizeFavorite(value); } catch { continue; }
        if (!next.includes(normalized)) {
          if (next.length >= MAX_FAVORITES) break;
          next.push(normalized);
          changed = true;
        }
      }

      if (changed) {
        await this.#write(next);
        this.favorites = next;
      }
      return this.list();
    });
  }

  #enqueue(operation) {
    const result = this.pending.then(operation, operation);
    this.pending = result.catch(() => {});
    return result;
  }

  async #write(favorites) {
    const directory = path.dirname(this.filePath);
    const temporary = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    const document = `${JSON.stringify({
      version: FORMAT_VERSION,
      favorites: favorites.map(item => ({ path: item }))
    }, null, 2)}\n`;

    await fs.promises.mkdir(directory, { recursive: true });
    try {
      await fs.promises.writeFile(temporary, document, {
        encoding: 'utf8',
        mode: 0o600,
        flag: 'wx'
      });
      await fs.promises.rename(temporary, this.filePath);
    } catch (error) {
      try { await fs.promises.unlink(temporary); } catch { /* Nothing to clean up. */ }
      throw error;
    }
  }
}

function registerFavoritesHandlers(ipcMain, storagePath) {
  const store = new FavoritesStore(storagePath);
  ipcMain.handle('fm:favorites-list', () => store.pending.then(() => store.load()));
  ipcMain.handle('fm:favorites-details', () => store.pending.then(() => store.details()));
  ipcMain.handle('fm:favorites-set', (_event, location, favorite) => {
    return store.set(location, favorite);
  });
  ipcMain.handle('fm:favorites-import', (_event, paths) => store.import(paths));
  return store;
}

module.exports = {
  FavoritesStore,
  decodeFavorites,
  describeFavorite,
  normalizeFavorite,
  registerFavoritesHandlers
};
```

### Storage document

The backend writes a versioned document such as:

```json
{
  "version": 1,
  "favorites": [
    { "path": "/Users/example/Documents/Report.pdf" }
  ]
}
```

Do not store the list beside user files. Use Electron's per-user `userData` directory as shown below.

## 2. Main-process registration

In `app/main.js`, add the import:

```js
const { registerFavoritesHandlers } = require('./favorites-service');
```

Inside the existing `app.whenReady().then(...)` callback, register the handlers once:

```js
app.whenReady().then(() => {
  registerFavoritesHandlers(
    ipcMain,
    path.join(app.getPath('userData'), 'favorites.json')
  );

  // Existing IPC registration and window creation follow.
});
```

Required existing imports:

```js
const { app, ipcMain } = require('electron');
const path = require('node:path');
```

Do not register these handlers once per window. Electron rejects duplicate handlers.

## 3. Preload API

Add these methods to the object exposed through `contextBridge` in `app/preload.js`:

```js
getFavorites: () => ipcRenderer.invoke('fm:favorites-list'),
getFavoriteDetails: () => ipcRenderer.invoke('fm:favorites-details'),
setFavorite: (location, favorite) => {
  return ipcRenderer.invoke('fm:favorites-set', location, favorite);
},
importFavorites: locations => {
  return ipcRenderer.invoke('fm:favorites-import', locations);
},
```

No raw filesystem or general IPC primitive should be exposed to the renderer.

## 4. Typed API declarations

Add the following to the renderer API interface in `app/api.d.ts`:

```ts
getFavorites(): Promise<string[]>;

getFavoriteDetails(): Promise<Array<{
  path: string;
  name: string;
  isDirectory: boolean;
  isSymlink: boolean;
  kind: string;
  available: boolean;
}>>;

setFavorite(path: string, favorite: boolean): Promise<string[]>;
importFavorites(paths: string[]): Promise<string[]>;
```

## 5. Renderer integration

The snippets below assume the older renderer already has equivalents of:

- `api` — the exposed preload object.
- `basePlaces` and `renderPlaces(...)`.
- `rebuildVisible()` and `updateSelectionDetails()`.
- `activate(entry)` — opens a file through `api.openPath` or navigates into a directory.
- `openContextMenu(entry, x, y)`.
- `iconOf(entry)`, `makeIcon(type)`, and optionally `applySystemIcon(entry, element)`.
- `updateNavigation()` and `updateStatus()`.

If the older version uses different names, adapt the calls rather than duplicating those systems.

### 5.1 Cross-window channel

Near renderer initialization:

```js
const favoritesChannel = typeof BroadcastChannel === 'function'
  ? new BroadcastChannel('sorlo-favorites')
  : null;
```

During teardown:

```js
favoritesChannel?.close();
```

### 5.2 State

Add:

```js
favorites: new Set(),
favoriteDetails: new Map(),
favoriteDetailsRequest: 0,
```

### 5.3 Legacy migration and state functions

```js
let legacyFavorites = [];
try {
  legacyFavorites = JSON.parse(
    localStorage.getItem('sorlo.favorites') || '[]'
  ).filter(value => typeof value === 'string');
} catch {
  legacyFavorites = [];
}

function applyFavorites(favorites) {
  state.favorites = new Set(Array.isArray(favorites) ? favorites : []);
  renderPlaces(basePlaces);
  updateNavigation();
  rebuildVisible();
  updateSelectionDetails();
  void refreshFavoriteDetails();
}

async function refreshFavoriteDetails() {
  if (typeof api?.getFavoriteDetails !== 'function') return;
  const request = ++state.favoriteDetailsRequest;
  try {
    const details = await api.getFavoriteDetails();
    if (request !== state.favoriteDetailsRequest) return;
    state.favoriteDetails = new Map(
      details.map(detail => [detail.path, detail])
    );
    renderPlaces(basePlaces);
    updateNavigation();
  } catch {
    // A type lookup failure must not hide saved favorites.
  }
}

async function toggleFavorite(entry) {
  if (!entry?.path) return;
  const favorite = !state.favorites.has(entry.path);
  try {
    const favorites = await api.setFavorite(entry.path, favorite);
    applyFavorites(favorites);
    favoritesChannel?.postMessage(favorites);
    try { localStorage.removeItem('sorlo.favorites'); } catch {}
    ui.status.textContent = favorite
      ? `Added “${entry.name}” to Sorlo Favorites.`
      : `Removed “${entry.name}” from Sorlo Favorites.`;
  } catch (error) {
    state.error = error?.message || 'Sorlo Favorites could not be saved.';
    updateStatus();
  }
}
```

Listen for changes made by another pane/window:

```js
favoritesChannel?.addEventListener('message', event => {
  applyFavorites(event.data);
});
```

After places have loaded and `basePlaces` has been set:

```js
Promise.resolve(
  legacyFavorites.length
    ? api.importFavorites(legacyFavorites)
    : api.getFavorites()
).then(favorites => {
  applyFavorites(favorites);
  try { localStorage.removeItem('sorlo.favorites'); } catch {}
}).catch(error => {
  state.error = error?.message || 'Sorlo Favorites could not be loaded.';
  updateStatus();
});
```

### 5.4 Inline row star

When rendering each file row, append a real button inside the file-name cell:

```js
const isFavorite = state.favorites.has(entry.path);
const favorite = document.createElement('button');
favorite.type = 'button';
favorite.className = `favorite-toggle${isFavorite ? ' active' : ''}`;
favorite.dataset.favoritePath = entry.path;
favorite.setAttribute(
  'aria-label',
  `${isFavorite ? 'Remove' : 'Add'} ${entry.name} ` +
  `${isFavorite ? 'from' : 'to'} Sorlo Favorites`
);
favorite.title = favorite.getAttribute('aria-label');
favorite.textContent = isFavorite ? '★' : '☆';

nameCell.append(fileIcon, nameLabel, favorite);
```

Delegate the click from the rows container:

```js
rowsContainer.addEventListener('click', event => {
  const favorite = event.target.closest('.favorite-toggle');
  if (favorite) {
    event.preventDefault();
    event.stopPropagation();
    void toggleFavorite(
      state.visible.find(entry => entry.path === favorite.dataset.favoritePath)
    );
    return;
  }

  // Existing row-selection logic follows.
});
```

### Important pointer-capture fix

If the older row implementation starts drag/selection from `pointerdown`, exclude the nested star before the row captures the pointer:

```js
rowsContainer.addEventListener('pointerdown', event => {
  if (event.target.closest('.favorite-toggle, .tree-toggle')) return;

  // Existing row pointer/drag setup follows.
});
```

Also prevent double-click activation from leaking through the button:

```js
rowsContainer.addEventListener('dblclick', event => {
  if (event.target.closest('.favorite-toggle, .tree-toggle')) return;

  // Existing double-click activation follows.
});
```

The favorite and tree-toggle checks must occur before any temporary `suppressRowClick` guard. Otherwise the row handler consumes the button's generated click.

### 5.5 Sidebar Favorites section

Add this helper inside or alongside the older version's place-rendering function:

```js
function appendFavorites() {
  const heading = document.createElement('div');
  heading.className = 'place-group sorlo-favorites-heading';
  heading.textContent = 'Sorlo Favorites';
  ui.places.append(heading);

  const favorites = [...state.favorites];
  if (!favorites.length) {
    const empty = document.createElement('div');
    empty.className = 'favorite-empty';
    empty.textContent = 'Use the star beside any item';
    ui.places.append(empty);
    return;
  }

  for (const favorite of favorites.slice(0, 20)) {
    const detail = state.favoriteDetails.get(favorite);
    const name = detail?.name || basename(favorite);
    const type = iconOf({
      name,
      isDirectory: detail?.isDirectory,
      isSymlink: detail?.isSymlink
    });

    const entry = {
      path: favorite,
      name,
      isDirectory: Boolean(detail?.isDirectory),
      isSymlink: Boolean(detail?.isSymlink),
      kind: detail?.kind || 'Favorite',
      size: null,
      modified: null,
      error: detail?.available === false
        ? 'This favorite is currently unavailable.'
        : undefined
    };

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'place favorite-place';
    button.dataset.path = favorite;
    button.title = favorite;
    button.setAttribute(
      'aria-label',
      `${name}, ${detail?.kind || 'Favorite'}, Sorlo Favorite`
    );

    const icon = document.createElement('span');
    icon.className = `favorite-type-icon file-icon ${type}`;
    icon.dataset.path = favorite;
    icon.append(makeIcon(type));
    icon.setAttribute('aria-hidden', 'true');

    if (
      typeof applySystemIcon === 'function' &&
      detail?.available &&
      !detail.isDirectory &&
      !detail.isSymlink
    ) {
      applySystemIcon({ ...detail, error: null }, icon);
    }

    const label = document.createElement('span');
    label.className = 'place-label';
    label.textContent = name;

    const star = document.createElement('span');
    star.className = 'favorite-reference-star';
    star.textContent = '★';
    star.setAttribute('aria-hidden', 'true');

    button.append(icon, label, star);

    // Direct activation: folders navigate; files open with the default app.
    button.addEventListener('click', () => {
      void activate(entry);
    });

    // Reuse the normal file-list action menu.
    button.addEventListener('contextmenu', event => {
      event.preventDefault();
      openContextMenu(entry, event.clientX, event.clientY);
    });

    ui.places.append(button);
  }
}
```

Call `appendFavorites()` immediately after rendering the **This Computer** group and before Storage. Guard against rendering it twice if the older loop can revisit group boundaries.

### 5.6 Context-menu action

If missing from `app/index.html`, add this to the file action menu:

```html
<button type="button" role="menuitem" data-menu-action="favorite">
  <span id="favorite-label">Add to Favorites</span>
  <span aria-hidden="true">★</span>
</button>
```

When opening the menu:

```js
ui.favoriteLabel.textContent = state.favorites.has(entry.path)
  ? 'Remove from Favorites'
  : 'Add to Favorites';
```

In the existing menu action dispatcher:

```js
if (action === 'favorite') {
  void toggleFavorite(entry);
}
```

The sidebar right-click handler deliberately calls the same `openContextMenu(...)` function, so there is only one action definition to maintain.

## 6. CSS

Merge these rules into the older stylesheet. Token values may be replaced with that version's equivalent colors.

```css
.sorlo-favorites-heading {
  color: #ffd56a;
}

.favorite-empty {
  padding: 4px 12px;
  color: #8598a4;
  font-size: 10px;
}

.favorite-toggle {
  flex: none;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  margin-left: auto;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #8ea0ab;
  font-size: 16px;
  line-height: 1;
  opacity: .65;
}

.file-row:hover .favorite-toggle,
.favorite-toggle:focus-visible,
.favorite-toggle.active {
  opacity: 1;
}

.favorite-toggle:hover {
  background: #43505a;
  color: #ffe08a;
}

.favorite-toggle.active {
  color: #ffd15c;
}

.favorite-place .favorite-type-icon {
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  flex: none;
  color: #cbe5f7;
}

.favorite-place .favorite-type-icon svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.favorite-place .favorite-type-icon.folder {
  color: #ffbd4f;
}

.favorite-place .favorite-type-icon.folder svg {
  fill: currentColor;
  stroke: none;
}

.favorite-place .favorite-type-icon.image { color: #58bdff; }
.favorite-place .favorite-type-icon.table { color: #45d7a6; }
.favorite-place .favorite-type-icon.archive { color: #ffa56a; }
.favorite-place .favorite-type-icon.link { color: #c99aff; }

.favorite-place .favorite-type-icon.system-icon img {
  width: 18px;
  height: 18px;
}

.favorite-reference-star {
  margin-left: auto;
  color: #ffd56a;
  font-size: 9px;
  line-height: 1;
}

.sidebar-collapsed .favorite-reference-star {
  display: none;
}
```

For icon/grid row layouts, the current prototype also pins the row star to the top-right corner:

```css
html[data-layout=icons] .favorite-toggle {
  position: absolute;
  right: 5px;
  top: 5px;
  background: #202a31cc;
}

html[data-layout=icons] .file-name {
  position: relative;
}
```

## 7. Backend test file

Create `test/favorites-service.test.js`:

```js
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FavoritesStore } = require('../app/favorites-service');

function fixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sorlo-favorites-'));
  return { directory, file: path.join(directory, 'favorites.json') };
}

test('favorites persist without changing target files', async () => {
  const { directory, file } = fixture();
  const target = path.join(directory, 'Résumé 🗂.txt');
  fs.writeFileSync(target, 'unchanged');
  try {
    const store = new FavoritesStore(file);
    assert.deepEqual(await store.set(target, true), [target]);
    assert.equal(fs.readFileSync(target, 'utf8'), 'unchanged');
    assert.deepEqual(await new FavoritesStore(file).load(), [target]);
    assert.deepEqual(await store.set(target, false), []);
    assert.equal(fs.readFileSync(target, 'utf8'), 'unchanged');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('legacy import retains unavailable references and de-duplicates', async () => {
  const { directory, file } = fixture();
  const missing = path.join(directory, 'disconnected-volume', 'Report.pdf');
  const second = path.join(directory, 'Folder');
  try {
    const store = new FavoritesStore(file);
    assert.deepEqual(
      await store.import([missing, missing, '', second]),
      [missing, second]
    );
    assert.deepEqual(await store.import([second]), [missing, second]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('details distinguish folder, file type, and unavailable reference', async () => {
  const { directory, file } = fixture();
  const folder = path.join(directory, 'Folder');
  const image = path.join(directory, 'photo.PNG');
  const missing = path.join(directory, 'missing.txt');
  fs.mkdirSync(folder);
  fs.writeFileSync(image, 'image fixture');
  try {
    const store = new FavoritesStore(file);
    await store.import([folder, image, missing]);
    const details = await store.details();
    assert.deepEqual(
      details.map(item => ({
        name: item.name,
        isDirectory: item.isDirectory,
        kind: item.kind,
        available: item.available
      })),
      [
        { name: 'Folder', isDirectory: true, kind: 'Folder', available: true },
        { name: 'photo.PNG', isDirectory: false, kind: 'PNG', available: true },
        { name: 'missing.txt', isDirectory: false, kind: 'Unavailable', available: false }
      ]
    );
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('serialized updates do not lose favorites', async () => {
  const { directory, file } = fixture();
  try {
    const store = new FavoritesStore(file);
    const targets = Array.from(
      { length: 20 },
      (_, index) => path.join(directory, `item-${index}.txt`)
    );
    await Promise.all(targets.map(target => store.set(target, true)));
    assert.deepEqual((await store.load()).sort(), targets.sort());
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('corrupt storage is reported instead of overwritten', async () => {
  const { directory, file } = fixture();
  try {
    fs.writeFileSync(file, '{not-json');
    await assert.rejects(new FavoritesStore(file).load(), SyntaxError);
    assert.equal(fs.readFileSync(file, 'utf8'), '{not-json');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('failed save leaves in-memory state unchanged', async () => {
  const { directory } = fixture();
  const storageDirectory = path.join(directory, 'storage');
  const file = path.join(storageDirectory, 'favorites.json');
  fs.mkdirSync(storageDirectory);
  try {
    const store = new FavoritesStore(file);
    assert.deepEqual(await store.load(), []);
    fs.rmdirSync(storageDirectory);
    fs.writeFileSync(storageDirectory, 'blocks directory creation');
    await assert.rejects(
      store.set(path.join(directory, 'item.txt'), true)
    );
    assert.deepEqual(store.list(), []);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
```

## 8. Package scripts

Ensure the new backend is covered by syntax validation:

```json
{
  "scripts": {
    "check": "node --check app/main.js && node --check app/file-service.js && node --check app/favorites-service.js && node --check app/preload.js && node --check app/renderer.js",
    "test": "node --test test/*.test.js"
  }
}
```

## 9. UI smoke coverage to add

The smoke flow should use disposable fixture paths and clean up each favorite it creates:

1. Click a row's empty star.
2. Wait for a matching `.favorite-place[data-path="..."]` in the sidebar.
3. Confirm the row button changes to “Remove … from Sorlo Favorites.”
4. Right-click the sidebar file favorite and confirm the shared file context menu opens.
5. Confirm **Open With** is enabled for the file favorite.
6. Remove the file favorite with the row star.
7. Favorite a fixture folder.
8. Click the sidebar folder favorite.
9. Confirm Sorlo navigates into the folder rather than selecting it in its parent.
10. Navigate back and remove the fixture favorite.
11. Restart the Electron process and confirm any intentionally retained favorite remains.

## 10. Manual acceptance checklist

### Persistence and safety

- [ ] Star a Unicode-named file and restart Sorlo; it remains listed.
- [ ] Unstar it; the reference disappears after restart.
- [ ] The referenced file contents and timestamps do not change.
- [ ] A missing or disconnected favorite remains stored and reports an error when opened.
- [ ] A corrupt `favorites.json` is reported and not silently replaced.
- [ ] Concurrent adds from two panes do not lose either favorite.

### Interaction

- [ ] Clicking the inline star adds/removes the reference without selecting or dragging the row.
- [ ] The file context menu's Favorite command mirrors the inline star.
- [ ] Clicking a favorite folder navigates directly into it.
- [ ] Clicking a favorite file opens it through the operating system's default application.
- [ ] Right-clicking a favorite opens the shared file action menu.
- [ ] File-only and folder-only context actions are enabled appropriately.

### Presentation and accessibility

- [ ] Folder favorites use a folder icon.
- [ ] File favorites use the platform's file-type icon where available.
- [ ] The gold favorite star is a small secondary marker.
- [ ] Long names truncate without hiding the star.
- [ ] Screen readers announce name, type, and “Sorlo Favorite.”
- [ ] The star button has Add/Remove, filename, and Sorlo Favorites in its accessible name.
- [ ] Keyboard activation works for both row stars and sidebar favorites.

### Cross-platform evidence

- [ ] Run backend fixtures on Windows.
- [ ] Run backend fixtures on macOS.
- [ ] Verify the native file icon lookup on both platforms.
- [ ] Verify default file opening and Open With behavior on both platforms.
- [ ] Verify inaccessible, removable, and network-volume favorites.

## 11. Known limits

- The sidebar currently displays the first 20 favorites, although the backend stores up to 1,000.
- Favorites track paths, not stable filesystem identities. A rename or move creates a broken reference until a future relink feature is implemented.
- Unavailable references are retained, but the current UI does not yet provide a dedicated “Locate again” flow.
- The native Open With chooser remains platform-dependent; the existing Sorlo prototype only implements the Windows chooser.
- macOS backend tests and visual inspection passed in the current prototype. That does not establish Windows parity.
- The Playwright smoke file contains coverage for the inline and sidebar behaviors, but it could not be executed in the recorded environment because `playwright-core` was absent from installed dependencies.

## 12. Current validation evidence

- All 19 backend fixture tests passed on macOS after the Favorites changes.
- Syntax checks passed for the backend, preload, main process, renderer, and smoke script.
- Manual verification in the running app confirmed:
  - inline star add/remove;
  - persistence across a full Electron restart;
  - folder and native file-type icons;
  - a smaller trailing star;
  - direct navigation into a favorite folder;
  - the shared context menu on a favorite file with Open and Open With.

This handover is documentation only. Applying it to an older Sorlo version should be done as a separate, reviewed change with the older version's own tests and platform checks.
