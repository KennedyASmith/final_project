# Sorlo prototype

This desktop prototype follows the [earlier dark study with white text](design/concepts/morrow-dark-white-text.png) and now uses the selected [Sorlo Soft Tips mark](app/assets/sorlo-mark.svg). Sorlo is the working product name, pending formal clearance. The app provides a real local folder view, tabs, selection, and a narrow backend API. It is not ready for everyday file operations or release.

## Run

Install [Node.js](https://nodejs.org/) and run:

```powershell
npm install
npm start
```

The app opens at the current user's home folder. Use the sidebar or path field to navigate. `Ctrl+L`/`Cmd+L` focuses the path field; `Ctrl+F`/`Cmd+F` focuses the filename filter. Windows also supports `Alt+Left/Right/Up`; macOS has `Cmd+[/]` and `Cmd+Up`. Arrow keys, Home/End, Page Up/Down, and Enter work in the file list.

`Ctrl+G` on Windows or `Cmd+Shift+G` on macOS opens GoTo, with recent folders, common places, open tabs, and bounded directory-prefix completion. The tab-strip controls duplicate, search, and reopen tabs; `Ctrl/Cmd+Shift+D`, `Ctrl/Cmd+Shift+F`, and `Ctrl/Cmd+Shift+T` are their shortcuts. `Ctrl/Cmd+W` closes the active tab. Right-click blank file-canvas space for current-folder Copy Path, Refresh, and GoTo. These shortcuts and interactions have been smoke-tested on Windows only.

## AskSorlo chat

Open **Chat** in the right pane and ask about the folder already open in Sorlo; no scope setup is required. Select files and use the small **+** menu when a question needs explicit attachments. Press **Enter** to send or **Shift+Enter** for a new line; the send icon becomes a stop control while Sorlo is working. Each sourced response names the folder or reviewed files it searched. **Search filters & privacy** has file type, date, heading, and subfolder controls, while **Review files** lets you bound follow-ups to chosen results. Chats auto-save locally and are available from the back button beside the generated chat title.

- The local chat preview runs with `npm start` and needs no API key, Ollama, or internet connection. Questions, filenames, excerpts, and chat history stay on the device. The preview has no hosted request path, even if old provider environment variables are set.
- Try “Hello”, then attach two files and ask “Explain hypothesis testing”. Try “Explain the second one”, “Make it shorter”, or “Which of those were homework?” The preview uses rules for conversation and related terms, and assembles answers from real local excerpts with clickable sources.
- Searches for “hypothesis testing” require those words together in order, even without quotation marks. Put other phrases in quotation marks for the same behavior. The default search checks headings and body text and labels heading excerpts in results. To narrow a particular search, choose **Headings only** under **Search filters & privacy** or ask for the phrase “in the headings.” Sorlo detects Word and Markdown headings, uses the first line as the title in extracted PowerPoint slide text, and estimates headings in PDFs when searchable text is available.
- Try “Search for all files added between January of 2026 and May 2026” or “Find PDFs modified between 2026-01-01 and 2026-05-31.” Both endpoints are inclusive. Date-only searches use metadata, so files can match even when their contents are unsupported. “Modified” uses the last-modified time. “Added” uses Spotlight’s Date Added or download date when available on macOS, then falls back to the file’s recorded creation date. The fallback can differ from when a file entered the folder. **Review files** shows the date and its source.
- On macOS, run `npm run build:ask-sorlo-mac` with Apple Command Line Tools installed to enable local PDF text extraction and OCR. On Windows, configure the absolute executable paths `SORLO_PDFTOTEXT`, `SORLO_PDFTOPPM`, and `SORLO_TESSERACT` for the equivalent optional helpers. AskSorlo shows missing or partial extraction under **Unchecked Files**.

Search checks up to 300 files per request, with per-file input and extraction limits. The review reports incomplete coverage. Draft answers use a bounded set of matching excerpts. Folder creation, copying, moving, replacing, and onboarding are deferred in this prototype.

## Implemented foundation

- Read-only navigation with Back, Forward, Up, editable path, common locations, and mounted drive locations. Windows drive discovery runs a fixed, read-only `Get-PSDrive` command in a background PowerShell process; it does not pass user input to the command. The Home view loads first, then drives appear. Discovery runs again when the window regains focus or Refresh is used. macOS discovery reads `/Volumes` and remains untested.
- The two-tier navigation frame separates location from action: compact breadcrumbs and path entry stay above a grouped folder command bar. New Folder, Copy, Paste, Rename, Sort, View, Refresh, and details-pane controls reuse the same safe backend paths and selection state as the menus. New Folder requires an explicit name and refuses collisions; no delete, extract, or overwrite action is exposed.
- The sidebar has an expandable Storage group populated from mounted drives. Each volume shows its reported free capacity and a compact usage meter when the platform provides filesystem statistics.
- Split View uses the same explorer renderer in each pane, with independent tabs, navigation, selection, menus, filtering, and filesystem operations. Drag tabs between pane tab strips or onto the highlighted dock zones. Copy and Paste work between open panes using a session-only clipboard. The assistant remains visible, with a separate resize handle. Pane frames use the same isolated preload and typed backend boundary as the main explorer; scan and watch events are routed to their originating frame. Pane parity and cross-pane copying have Windows fixture coverage; macOS remains unverified.
- The workspace has one shared assistant and details panel. Selecting items in an active folder pane updates that panel; opening details from a pane targets the shared panel. The assistant expands to use remaining workspace width and remains resizable.
- Collapse the locations sidebar to an icon rail with drive-letter badges. The shared assistant sits outside the folder workspace and can be collapsed or reopened with its edge arrow; its own divider resizes it independently of folder panes.
- Folder tabs retain their own path, history, selection, and scroll state. Drag a folder to empty tab-strip space to open it at the marked position. While dragging files or folders, holding over an existing tab for 500 ms genuinely opens that tab; release over the tab to move there, or continue dragging into a subfolder in the opened view. Existing tabs can be dragged to reorder them, or moved with Ctrl/Cmd+Shift+Page Up/Page Down.
- A bounded 12-tab recovery stack reopens closed tabs with their history, selection, and scroll. Duplicate tabs have independent state, and tab search finds open tabs by name or path. Recent folders are stored locally, capped at 20, and added only after the backend confirms directory access. GoTo completion lists at most 12 directory paths and reads no file contents. Refresh and live rescans preserve selection and scroll until the new listing is ready.
- Each breadcrumb segment has one disclosure chevron. It opens a searchable contents popup with direct folders and files, including file-type icons; choosing a file returns to its containing folder, selects it, and scrolls it into view. The blank-canvas menu now includes a Layout submenu with large icons, medium icons, comfortable list, and compact list. The details pane can be resized with its divider or keyboard arrows, and tab context menus offer duplicate, copy path, close, close others, and close-right actions.
- File and folder-background menus include Copy and Paste. Copy records the selected paths in Morrow’s session clipboard; Paste copies them into the open folder through a preflighted backend operation that refuses collisions and leaves the sources intact. `Ctrl/Cmd+C` and `Ctrl/Cmd+V` use the same safe path while the file canvas has focus.
- Item menus also include Rename, with `F2` support. Rename validates a single filename, rejects collisions, copies to the new name before removing the source, then reselects the renamed item after refresh. The Zip submenu can open an archive with the system default app; creating or extracting archives remains unavailable until the typed, cross-platform archive adapter is built.
- File menus now group actions under muted section labels and open their Layout and Zip submenus on hover or click. Files offer Open With through the Windows native chooser; folders offer Open in New Window, which creates another Morrow window at that folder. macOS Open With remains unimplemented.
- The renderer requests a cached system file-type icon through the typed preload API when Electron provides one. Supported image and video files request bounded displayed-size thumbnails instead, including a larger source for Large Icons view. Video tiles use a distinct blue film frame and play badge, even when a native thumbnail is unavailable. Morrow icons remain for folders, links, unavailable entries, and failed icon or thumbnail requests.
- The File details pane now has local, read-only built-in previews. Raster images include bounded size/pixel checks, dimensions, and zoom controls. PDFs use a platform-generated first-page thumbnail where available. DOCX/RTF files expose bounded extracted text, and PPTX files expose bounded slide text with previous/next controls; Office previews are explicitly labeled reduced formatting. Legacy and macro-enabled Office files, active SVG, malformed packages, and unsupported or oversized content receive truthful fallback states. See [the preview handoff](docs/BUILT_IN_PREVIEW_HANDOFF.md) for exact limits and unverified areas.
- Icon layouts use tighter card padding so thumbnails and type icons occupy more of their selectable tile while filenames, selection, and keyboard focus remain readable.
- Right-click a file or folder for Open, Open in New Tab for folders, Show File Details, Copy Path, Reveal in File Explorer/Finder, and Add Task. The menu is keyboard accessible with Shift+F10 or the Menu key. Add Task currently opens a clearly labeled design preview and does not create automation or change files.
- The item menu starts with a focused action search. It filters the available commands by name; Down Arrow moves into matching actions, Enter runs the first match, and Escape closes the menu.
- Explorer-style selection: click selects one item, Ctrl/Cmd-click toggles, Shift-click selects a range, Ctrl/Cmd+A selects the visible filtered list, Shift+Arrow extends the selection, and Escape or clicking empty canvas clears it.
- Drag selected items onto a folder row or sidebar location to move them. A compact icon-and-name box appears immediately beside the pointer and follows it without positional animation; grouped moves include a count badge. The backend preflights the entire selection, refuses name collisions, refuses moving a folder inside itself, copies first, and removes sources only after each copy succeeds. No silent overwrite path is exposed.
- Streamed directory listing with 160-entry chunks and at most 16 concurrent metadata reads per chunk. The renderer keeps a virtual list, so it creates DOM rows only near the viewport.
- Current-folder filename filtering, sorting, selection details, empty/error states, refresh, and file opening through the OS default association.
- Best-effort live refresh: a watcher marks the current folder dirty and the app rescans it. Watch failures are reported. Watch notifications are not treated as a complete change log.
- The right pane contains AskSorlo Chat, Notes & Summary, and File Details. Notes and built-in summaries remain local.
- Electron renderer isolation (`sandbox`, `contextIsolation`, no Node integration), a small preload API, and a restrictive content security policy. No write/delete/upload IPC command exists.

## Current limits

- Rich preview remains incomplete: PDF page navigation/search, faithful Office layout, preview cancellation/cache, EXIF-orientation validation, and Windows/macOS parity are still open. No trash, restore, undo, or operation queue exists yet. Drag move currently handles up to 500 selected items and does not yet provide cancel or undo.
- File watching depends on `fs.watch`; disconnected or unsupported network volumes may need manual Refresh. A robust native watcher adapter remains a later spike.
- Windows path access is direct. macOS App Sandbox grants and persistent security-scoped bookmarks are not implemented, so Mac App Store distribution is unresolved.
- No signed installer, macOS build, screen-reader audit, or release performance assessment. The choice of Electron for this runnable prototype does **not** settle the provisional Tauri-versus-Electron decision.

## Checks

```powershell
npm run check
npm test
npm run smoke
npm audit --audit-level=high
```

`npm run smoke` launches Electron against disposable local fixtures; checks navigation, breadcrumb contents selection, GoTo prefix completion and recent folders, tab duplicate/search/reopen and context actions, background Copy Path and Layout choices, pane resizing, filtering, multi-selection, blank-canvas deselection, the file context menu and task preview, clipboard path copying, keyboard menu access, pointer-locked drag feedback and destination cues, 500 ms drag-hover tab opening, drop-to-tab moves, folder-to-tab creation, existing-tab reordering, grouped drag move, and details. It also verifies selection and scroll through refresh and a live change in a 5,000-item virtualized folder, and writes a platform-named screenshot of a **synthetic 16-item folder** to `docs/`. These checks were run on **Windows only** as of 1 November 2026. Run them on macOS and complete the stage gates in [PROJECT_PLAN.md](PROJECT_PLAN.md) before claiming parity or advancing phases.
