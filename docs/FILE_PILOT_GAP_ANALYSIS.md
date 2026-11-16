# File Pilot comparison and Morrow gap analysis

Research date: 1 November 2026

## Scope and sources

This comparison uses File Pilot beta v0.8.5 as the current reference. The primary sources are File Pilot's [feature page](https://filepilot.tech/), [Starlog](https://filepilot.tech/starlog), [roadmap](https://filepilot.tech/roadmap), and [download/FAQ](https://filepilot.tech/download). Two hands-on references help distinguish advertised features from useful workflows: [Andrew Lock's review](https://andrewlock.net/windows-explorer-replacement-filepilot-is-awesome/) and [Windows Latest's hands-on](https://www.windowslatest.com/2025/02/24/hands-on-with-file-pilot-a-new-alternative-to-windows-11s-file-explorer/).

Morrow's baseline for this comparison is the current prototype documented in `README.md` and `PROJECT_PLAN.md`: tabs, history, mounted locations, list sorting/filtering, metadata details, Explorer-style selection, context menu basics, pointer-driven internal drag/drop, no-overwrite move operations, and a future-only AI/task preview.

## Highest-value gaps

| Priority | File Pilot behavior | Morrow gap | Why this small detail matters | Recommended Morrow slice |
| --- | --- | --- | --- | --- |
| P0 | Inspector toggled with Space; previews text, images, and folders | Metadata details only; no content preview or fast toggle | Eliminates repeated open/close cycles while triaging files | Add a read-only Space preview for bounded text, common images, and folder summaries. Keep unsupported types explicit and cap bytes/decoding work. |
| P0 | GoTo window with path autocomplete, common paths, and recent locations | Editable raw path but no completion or MRU | Navigation becomes recall-driven instead of tree hunting | Add a keyboard GoTo overlay backed by local recent folders, common locations, and prefix completion. No content indexing required. |
| P0 | Fuzzy filename search plus extension/type filtering | Current-folder substring filter only | A visible type filter answers common questions faster and prevents search-scope ambiguity | Add hidden-file toggle and type/extension chips first; then bounded fuzzy filename matching. Clearly label current-folder scope. |
| P0 | Reopen closed tab, duplicate tab, search tabs, close-left/right, middle-click tab affordances | Close and reorder only | These are tiny recovery and overflow tools that make tabs dependable | Keep a bounded closed-tab stack; add reopen, duplicate, middle-click close/open, tab search, and close-left/right commands. |
| P0 | Folder-specific and hierarchical view settings | One global list presentation | Users stop repeatedly correcting sort/view choices in photo, download, and work folders | Persist sort, density, visible columns, and view mode per folder; later allow inheritance by subtree. |
| P1 | Searchable command palette with discoverable and rebindable shortcuts | Commands are scattered across UI and hard-coded keys | Makes features self-teaching and keyboard access scalable | Start with a typed registry of existing safe actions, aliases, enabled state, and platform shortcut labels. Add rebinding only after conflict handling. |
| P1 | Searchable context menu with pinned actions and native extension entries | Small fixed custom menu | Frequent actions become one motion; rare actions remain discoverable | Add menu filtering and local pinning first. Native shell extensions require a platform adapter and should not enter the renderer directly. |
| P1 | Font size, spacing/density, themes, and one-click animation disable | Fixed 38 px rows and fixed theme; reduced-motion behavior is incomplete | Density and motion preferences materially change comfort and scanning speed | Add compact/comfortable rows, scalable text, and `prefers-reduced-motion` plus an explicit no-animation setting. Preserve contrast and system scaling. |
| P1 | Split panels and saved layouts | Single browser pane | Side-by-side source/destination removes tab switching during organization | Prototype two panels sharing the typed backend but keeping independent tab/history/selection state. Defer arbitrary layout graphs until two-pane safety is proven. |
| P1 | Batch rename with interactive preview and date/ID helpers | Rename is not implemented | Previewed bulk rename is high leverage and safer than repeated single changes | Build single-file rename and collision/undo behavior first, then a dry-run batch rename table. |
| P2 | Tree, List/column, grid, grouping, thumbnails | Details list only | Different folders need different visual density and grouping | Complete reliable list/grid and thumbnail loading before Tree/columns/group-by. Persist view choice per folder. |
| P2 | Flattened hierarchy/drive search with fuzzy matching | Current folder only, no index | Makes discovery fast across deep trees | Keep this behind the Stage 1 search/index architecture and explicit scope; do not imply content search. |
| P2 | Drag from external apps and archives; drop on executables/scripts | Internal paths only | Useful, but substantially expands security and platform behavior | Defer until internal copy/move, conflicts, progress, cancel, and recovery pass both-platform fixtures. |

## Micro-interactions worth copying deliberately

These are individually small but collectively make a file manager feel finished:

- Preserve focus, selection, and scroll position through refreshes and live updates.
- Do not scroll to the final item after Select All.
- Allow mouse-wheel/autoscroll while dragging and rectangular selecting.
- Support rectangle selection plus optional checkbox drag-selection for mouse-heavy workflows.
- Right-click blank file-canvas space to open the folder/background menu.
- Double-click blank space to go to the parent folder as an opt-in preference.
- Copy the current folder path when Copy Path is invoked with no selection.
- Show explicit “empty folder” versus “all items hidden/filtered” states.
- Make filter controls work while rename/navigation shortcuts remain available.
- Let users reorder detail columns, including Name, and provide harmless empty column space for background interactions.
- Use context-aware quoting when copying paths.
- Respect image EXIF orientation and decode previews to the displayed size rather than full resolution.
- Allow middle-click on New Tab and familiar tab close/reopen gestures.
- Restore the previous focus target after deletion or a disappearing live entry instead of jumping to the first row.

## What not to copy blindly

File Pilot is currently Windows-first. Its own roadmap still lists undo/redo, improved network shares, Unicode coverage, and broader platform work as incomplete. Its FAQ acknowledges Unicode and network-share limitations. Morrow should keep its cross-platform adapter boundary, Unicode-path tests, no-silent-overwrite rule, permission handling, and recovery gates ahead of feature count.

File Pilot's speed and small executable are product qualities rather than isolated features. Morrow should measure startup, folder navigation, search latency, memory, and input responsiveness with repeatable fixtures instead of claiming parity from UI presence.

## Suggested implementation sequence

1. **Navigation and recovery micro-pass:** recent folders, GoTo autocomplete, reopen/duplicate/search tabs, background menu, copy-current-folder-path, and focus/scroll preservation.
2. **Find and inspect micro-pass:** hidden/type filters, clear search scope, Space preview for bounded text/images/folder summaries, and unsupported-preview states.
3. **Discoverability/accessibility pass:** typed command registry and palette, compact/comfortable density, reduced motion, shortcut labels, and screen-reader verification.
4. **Workspace pass:** persistent per-folder view settings, then a two-panel prototype with independent state.
5. **Safe operations expansion:** rename with collision/undo evidence, followed by dry-run batch rename.

Each slice should retain Windows and macOS semantics, use the typed backend boundary, and update the stage evidence honestly.

## Navigation pass progress — 1 November 2026

Morrow now has GoTo with a 20-entry local recent-folder list, common/open-tab suggestions, and capped directory-prefix completion through preload IPC; a 12-entry closed-tab stack; tab duplicate/search controls; a blank-canvas menu with current-folder Copy Path; and refresh preservation for selection and scroll. Windows fixture and Electron smoke checks pass, including the pre-existing double-click and pointer drag-hover behavior. Close-left/right, middle-click folder opening, disappearing-selection recovery, macOS verification, and screen-reader review remain in the navigation pass. The stage gates have not changed.
