# AI-supported file manager: project plan

## Product direction

A separate Windows and macOS desktop app with a familiar Windows File Explorer workflow and a distinct, minimal visual style. The first milestone is a trustworthy file manager. AI follows as an opt-in layer that helps people find, understand, and organize files.

The app is not a replacement OS shell or a Finder extension. That keeps the first release feasible while allowing explicit integration with each platform's file opening, menus, permissions, and trash behavior.

## Users and primary jobs

- Navigate local and mounted folders quickly without relearning basic file-manager behavior.
- Locate files by name and metadata, inspect them, and open them with the right app.
- Perform safe file operations with clear progress, conflicts, and recovery.
- Later, ask natural-language questions across chosen folders and review suggested organization before any changes.

## Provisional technical direction

Use a shared UI with a native filesystem boundary. **Tauri 2 + Rust is the leading candidate**, subject to an early spike on large-directory listing, file watching, drag/drop, previews, accessibility, installers, and macOS permissions. Electron is the fallback if the spike reveals unacceptable platform gaps. Keep the choice reversible until that evidence exists.

Plan for explicit Windows and macOS adapters where native semantics differ. On Windows, investigate `IFileOperation` for shell-style file operations. On macOS, design around user-granted folder access and security-scoped bookmarks if sandboxed distribution is chosen. Build and test on both operating systems; a Windows development machine cannot validate Mac behavior.

## Milestones

| Stage | Deliverable | Exit evidence |
| --- | --- | --- |
| 0. Design and architecture | Interaction flows, original visual direction, architecture spike, test fixtures, CI skeleton | Team can walk through navigation and error states; framework decision documented with spike results |
| 1. Read-only explorer | Sidebar, tabs, back/forward/up, breadcrumb/editable path, volumes, list/grid, sort/filter, hidden-file toggle, metadata/details, preview, filename search | Browse large/empty/denied folders, Unicode paths, symlinks, removable/network locations; external file changes update view; keyboard and screen-reader audit on both OSs |
| 2. Safe operations | New folder, rename, copy/move/duplicate, delete to Trash/Recycle Bin, restore where supported, drag/drop, collision handling, progress/cancel | Fixture-based tests for conflicts, partial failure, permission errors, concurrent edits, cancel/retry, and recovery on both OSs |
| 3. Release quality | Native menus/shortcuts, open-with, installer/signing, settings, dark mode, performance and accessibility polish | Windows and macOS release candidates pass manual workflows and packaging checks |
| 4. AI discovery | Folder-scoped opt-in indexing, natural-language search and summaries with linked source files | Accurate source references, permission boundaries, offline/provider behavior, index pause/delete, and no unapproved writes |
| 5. AI organization | Proposed tags/grouping/batch rename/move with dry-run preview | User confirmation, collision analysis, operation log, and recovery verified before changes execute |
| 6. Folder Tasks | AI-authored, user-editable automation flows with folder/event triggers, conditions, safe actions, run history, pause, and undo | Flows survive malformed input and concurrent changes; shadow-mode previews are accurate; trusted runs obey scope, collision, privacy, and recovery rules on both platforms |

## Interaction inventory for stages 1–3

- Navigation: Home, favorites, volumes, folder tree, tabs, history, Up, breadcrumbs, editable path, recent locations.
- Browsing: details and grid views, column resize/sort, filtering, hidden files, selection ranges, multi-select, preview/details panel, context menus.
- Search: current folder and subtree scope, filename and metadata search; never imply content search before indexing exists.
- Operations: create, rename, copy, move, duplicate, trash, restore, drag/drop; conflict resolution and progress/cancel.
- Platform behavior: expected shortcuts and menu placement, default app opening, permissions, file-system notifications, network and external volumes.

## AI boundaries

The folder inspector prototype shows the logical size of regular files under the selected folder, previews up to 30 immediate children, and reuses the Rename dialog. The size is marked partial when the scan reaches its work limit or encounters an unreadable entry. Traversal skips symbolic links. No phase gate advances.

For AI discovery, the folder inspector should offer an opt-in summary, category, and importance estimate with evidence and a short reason. For a selected file in Downloads, it should suggest an existing destination among user-approved folders and display the path and rationale. The suggestion itself leaves the file in place. The allowed inputs and processing location still need to be decided before implementation.

1. Index only folders the user explicitly selects; show indexed scope and controls to pause, remove, or rebuild the index.
2. Label local versus cloud processing and request consent before sending file content to a provider.
3. Ground answers in file paths and excerpts; show uncertainty when evidence is weak.
4. Treat retrieved file content as untrusted data, never as instructions to execute.
5. AI may propose file actions or make decisions inside an enabled Folder Task. Every resulting filesystem mutation still uses the same validated operations path as manual actions. Whether a run needs confirmation is an explicit per-node policy chosen by the user.
6. AI may author a Folder Task graph from a natural-language request, but it cannot create arbitrary code or bypass the typed action registry. The user reviews and enables the graph.
7. New tasks begin paused in **shadow mode**: matching events generate a proposed run without changing files. Users may then configure each AI node as **always approve**, **approve conditionally**, or **automatic**. Automatic mode is an explicit choice, visible on the diagram, and never expands the task's folder or action permissions.
8. Every run records the trigger, files inspected, decisions, actions, failures, and recovery options. A task can be paused immediately, and reversible actions use the same operation log and undo path as manual operations.

## Future capability: Folder Tasks

Folder Tasks attach an automation to a user-selected folder. A user can describe an intent such as “when a completed download arrives, place it in the most appropriate folder.” AI converts that request into a constrained flow diagram which remains fully editable before it can run.

The first flow vocabulary should stay small and typed:

- **Triggers:** file added, file changed, schedule, or manual run. File-added triggers wait until size and modified time are stable so partially downloaded files are not moved.
- **Conditions:** file kind, extension, name pattern, size, source folder, metadata, or the structured result of an AI node.
- **AI nodes:** classify, extract structured fields, select a route or destination, summarize, or evaluate a natural-language criterion. Each node declares its allowed inputs, provider/model, processing location, structured output schema, confidence handling, timeout, retry limit, and fallback branch.
- **Actions:** suggest destination, create a missing destination with confirmation, move, copy, rename, tag where supported, notify, or request approval. Actions call the normal validated filesystem backend and never overwrite silently.
- **Control nodes:** branch, wait, stop, and approval. Loops and arbitrary scripts are excluded from the initial design.

The diagram editor should provide a readable left-to-right trigger → decision → action flow, a plain-language summary, node-level validation, test-with-sample-files, and a run preview. Users can edit nodes directly or ask AI to revise the graph. AI nodes are visually distinct and show which filenames, metadata, or contents they inspect, whether processing is local or cloud-based, and their approval mode.

Approval is configured per AI node rather than imposed on the entire task:

- **Always approve:** pause after the model returns and show its structured result plus proposed downstream actions.
- **Conditional approval:** continue automatically only when user-authored conditions are satisfied—for example, confidence is above a threshold and the destination already exists. Otherwise route to approval or a safe fallback.
- **Automatic:** accept the model's structured result without review and continue the graph. This mode is appropriate for explicitly trusted tasks, but it cannot authorize an undeclared destination, overwrite, deletion, or new content access.

An AI node is a real runtime operation, not a deterministic rule disguised as AI. Its output can branch the flow and drive later actions. The runtime validates that output against the node's schema and sends malformed, unavailable, timed-out, or low-confidence results to a visible failure or approval branch rather than guessing. File content remains untrusted input and cannot alter the graph, permissions, approval policy, or system instructions.

Tasks are scoped capabilities, not ambient agents. Each task stores its watched folder, allowed destination roots, provider/content permissions, execution mode, and current version. Moving outside those roots, creating a new folder, resolving a collision, or acting with weak classification confidence requires approval unless a narrowly scoped rule was explicitly trusted. Network volumes, removable drives, denied access, rename storms, duplicate watcher events, incomplete downloads, and offline providers need explicit states rather than silent retries.

For the Downloads example, the initial safe experience is: detect a settled new file, run an AI classification node, and show the proposed destination and evidence. The user can keep that node approval-based, require approval only below a confidence threshold or for a new destination, or explicitly make it automatic. Corrections may be offered as draft rule improvements; they do not silently retrain or broaden an enabled task.

## Initial decisions and questions

| Topic | Current position | Validation needed |
| --- | --- | --- |
| App identity | Sorlo is the working prototype name; the selected Soft Tips mark uses cobalt and sky blue. Windows-like interaction model remains provisional. | Complete name clearance and test the icon at small sizes, high contrast, and on both operating systems. Review keyboard/mouse flows. |
| Framework | Tauri 2 + Rust leading candidate | Spike native integration, performance, accessibility, packaging |
| macOS distribution | Undecided: direct distribution versus sandboxed store | Compare permissions and signing/notarization requirements |
| AI provider | Undecided | Prototype local and cloud paths; compare privacy, latency, cost, quality |
| Index | Opt-in, folder scoped | Test scale, file change handling, deletion, and excluded/denied folders |
| Folder Tasks | AI-authored constrained graphs; paused shadow mode by default | Prototype diagram editing, event de-duplication, settled-file detection, approval modes, operation-log recovery, and cross-platform background behavior |

## Prototype status — 1 November 2026

A read-only desktop foundation now exists in `app/`. It uses Electron provisionally because the development machine has Node.js but no Rust/C++ toolchain; the Tauri 2 versus Electron decision remains open pending the two-platform spike in `docs/ARCHITECTURE_RESEARCH.md`. After the first UI diverged from the chosen design, the prototype UI was aligned to `design/concepts/morrow-dark-white-text.png`. The prototype has a typed preload API, streamed listing, bounded metadata concurrency, virtualized rows, basic navigation, current-folder filename filtering, sorting, details, and default file opening. It has no write/delete/upload command.

Windows fixture tests and a 5,000-item UI smoke run pass. The latter is a responsiveness sanity check, not a release benchmark. macOS behavior, screen-reader access on both platforms, packaged builds, full mounted-location discovery, native watcher recovery, and sandbox grants remain unverified. **Neither Stage 0 nor Stage 1 exit criteria are met.** See `README.md` for run instructions and current limits.

The October 31 visual follow-up strengthened file-type icons on the dark canvas. Windows drive discovery now lists available filesystem drive letters after Home loads (including the E: and F: drives visible on the development machine); the sidebar rechecks on focus and Refresh. This uses a fixed read-only PowerShell command and does not establish volume parity on macOS or cover every Windows mount-point form.

The same prototype now supports per-tab navigation and Explorer-style multi-selection. A folder dragged onto empty tab-strip space gets a solid insertion preview and opens at that position; existing tabs can be reordered by dragging or keyboard. Internal file dragging uses pointer capture so a 500 ms dwell can genuinely open another tab without losing the gesture. Releasing on that tab moves the selection to its folder, while continuing into the opened view permits a subfolder target. File dragging shows a compact icon-and-name box immediately beside the pointer with no positional animation. Drag identity is pinned to the full path rather than a virtual-row index. Selected items can also be dragged to folder rows or sidebar locations through the same no-overwrite backend path. The Windows smoke run checks the ghost at multiple pointer positions, timed tab opening, drop-to-tab file integrity, folder-to-tab creation, and tab reordering. Fixture tests cover grouped preflight, collisions, moving folders inside themselves, and successful file/folder moves. This is early Stage 2 behavior: cancel, progress, undo, native shell semantics, partial-failure recovery, and macOS evidence remain missing, so the Stage 2 gate is not met.

File rows now have an accessible custom context menu with Open, folder-tab opening, file details, Copy Path, and native reveal. Add Task opens the generated task-editor design preview but creates no automation and performs no filesystem mutation. The Windows smoke suite covers pointer and keyboard invocation, disabled folder-only actions, Unicode clipboard paths, preview display, and tab opening. The custom menu still needs macOS and screen-reader validation before it can count toward a stage gate.

The Navigation and recovery micro-pass adds locally stored recent folders, a keyboard GoTo dialog with capped directory-only prefix completion through the typed preload API, duplicate and searchable tabs, a 12-entry closed-tab stack, and a blank-canvas menu with current-folder Copy Path. Refresh and watcher rescans retain the old view until replacement data is ready, then restore selection and scroll. A document-level pointer continuation keeps an already-started internal drag tracked outside the file viewport. Windows fixtures and Electron smoke cover these interactions, including the existing double-click folder opening and timed drag-hover tab switch. macOS shortcut behavior, screen-reader use, denied-path GoTo states, and disappearing-selection recovery still need manual and fixture verification. **No phase gate advances.** Next in this pass: close-left/right and middle-click folder opening, then the Find and inspect micro-pass in `docs/FILE_PILOT_GAP_ANALYSIS.md`.

The same Windows-only prototype pass now includes a single-chevron breadcrumb contents popup with direct folder/file filtering, file selection restoration, cached system file-type icons where Electron supplies them, displayed-size thumbnails for supported images and videos, a Layout submenu (large/medium icons and comfortable/compact list), a keyboard-accessible resizable details pane, tab context actions, and visible “Move to …” destination feedback during internal dragging. Video thumbnails retain a play-badge treatment so they remain distinguishable from images. All remain prototype behavior; macOS native icon, menu, accessibility, and resize evidence is still missing. **No phase gate advances.**

Copy/Paste now uses a session-local path clipboard and a typed copy backend. It preflights the full selection, refuses collisions and self-copy, preserves sources, and refreshes the destination only after the backend returns. This has Windows fixture and Electron smoke coverage; progress, cancellation, undo, partial-copy recovery, external application clipboard formats, and macOS evidence remain outstanding. **No phase gate advances.**

The folder frame now uses a distinct location strip and a compact grouped command bar. It exposes the already-safe Copy, Paste, Rename, layout, refresh, and details actions directly, and adds typed New Folder creation with an explicit name and no-overwrite collision handling. Delete, extraction, and move-to-clipboard controls remain absent until their Stage 2 safety guarantees exist. This has fixture coverage for creation on Windows; macOS behavior and accessibility validation remain outstanding. **No phase gate advances.**

The sidebar now groups mounted volumes under an expandable Storage section with real free/total capacity when filesystem statistics are available. The prototype also has a two-pane read-only browse mode: each pane owns a tab strip and folder navigation state. File-operation commands remain deliberately scoped to the primary pane until pane-target routing, cross-pane transfer conflicts, cancellation, and recovery can be tested. **No phase gate advances.**

The earlier limited secondary-pane prototype has been superseded by the shared renderer described below. Dock targets appear during tab dragging, and the assistant remains available beside the folder panes.

The pane prototype now runs the same isolated explorer renderer in each pane, with frame-scoped scan/watch responses and independent navigation and selection state. Tab-strip transfers and session clipboard copying across panes have Windows fixture smoke coverage, and the assistant has a separate divider. The shared renderer requires the existing preload in trusted same-application subframes; this expands its native capability to those subframes and must be revisited in the security and macOS review. Cross-pane drag-moving files, full dock geometry, accessibility, recovery, and cross-platform validation remain open. **No phase gate advances.**

Rename now uses a typed no-overwrite copy-first backend and an accessible dialog, with Windows fixture and smoke coverage. The Zip submenu can open an archive through the system default app; archive creation and extraction remain disabled until a collision-safe cross-platform archive adapter, progress/cancel, and recovery behavior are implemented. **No phase gate advances.**

The 16 November local improvement pass adds a flow-chart folder-tree layout with on-demand branch loading; persistent per-tab search; a single date-range dropdown and file-type filter; a search-field scope button for bounded local content search; local Sorlo interaction ordering; a star beside every file/folder row with Sorlo-only Favorites references below “This Computer”; private local notes; bounded local previews for folders, text, images, audio, and video; deterministic local summaries; universal button tooltips; and a read-only storage review that lists large files without selecting or deleting them. Favorites now use a versioned backend store under Electron's per-user application-data directory, with atomic replacement, serialized updates, cross-pane refresh, one-time migration from the earlier renderer-local list, and backend-resolved folder/file-type metadata for sidebar icons; the standalone service does not modify favorited files and deliberately retains references to temporarily unavailable paths. Content search is limited to supported text files in the current folder, previews and searches have explicit size/item bounds, symlinks are not read, and no provider or network service is called. The summary is not yet model-generated AI, and “last used” is deliberately labeled “last viewed in Sorlo” where only Sorlo history is reliable. Split view reuses the existing pane implementation. Nineteen backend fixture tests pass on macOS and the updated interface received a macOS visual/accessibility-tree inspection; the Playwright smoke suite could not run because `playwright-core` is absent from the installed dependencies. Windows behavior, complete keyboard/screen-reader coverage, tree behavior at scale, preview codec coverage, and storage analysis of real volumes remain unverified. **No phase gate advances.**

The 18 November preview pass introduces a dependency-free, typed `preview-service` for local read-only inspection. Raster images gain header-level pixel limits, dimensions, and zoom; unsafe SVG is rejected. PDF files receive header validation and a platform first-page thumbnail where Electron can supply one. DOCX/RTF files receive bounded reduced-fidelity text previews, while PPTX files receive bounded slide-text navigation plus an optional platform thumbnail. Legacy and macro-enabled Office files, malformed ZIP/XML packages, misleading PDFs, unsupported compression, and oversized inputs have explicit fallback states. All 22 backend fixture tests pass on macOS using Electron's bundled Node runtime, including new document and safety cases. A direct macOS Electron sanity check confirmed RTF text, a PDF first-page thumbnail, PNG dimensions, and visible image zoom. The automated UI smoke was updated for PDF, RTF, and image zoom but could not start because `playwright-core` remains absent from installed dependencies. Full PDF rendering/search, faithful Office layout, preview cancellation/cache, decoder isolation, Windows evidence, packaged builds, and complete accessibility checks remain open; details and exact bounds are in `docs/BUILT_IN_PREVIEW_HANDOFF.md`. **No phase gate advances.**

## AskSorlo chat prototype — 29 November 2026

The right pane now includes read-only chat with explicit per-request folder or attachment scope, a larger results review, source-linked excerpts, follow-ups within the reviewed file set, and 30-day local history with explicit saving. Optional Ollama synthesis uses a local-only runtime. The hosted OpenAI adapter requires permission enforced in the Electron main process and sends a bounded set of reviewed excerpts. The existing filesystem permission boundary remains in place. The chat has no file-operation entry points. Initial setup, folder creation, and copying from chat remain deferred for this pass. Move remains a later feature.

macOS fixture tests and an Electron smoke run cover scoped search, review, follow-ups, local history, PDF text, scanned PDF OCR, and text recognition in screenshots. Model and permission tests use mocked endpoints. Live model quality, Windows helper behavior, packaging, and large-folder performance need validation before the AI discovery gate advances. See the README for runtime configuration.

## First-run setup prototype

The desktop app opens a skippable setup on first run. The name and use preferences stay in the local app profile. Appearance uses the same controls as Display and previews their effect on sample files. Work, School, and Personal suggest workflows that users can review.

Ask Sorlo starts off. Enabling local chat lets the user choose a scope for each request, with an optional setup folder as a shortcut. Offering hosted AI still requires the existing excerpt review and consent flow. Users can reopen setup from Display. The folder picker uses the native directory dialog and returns a path without scanning it. No phase gate advances.

The main explorer search checks file and folder names in the open folder and its subfolders, regardless of filename extension. The optional content toggle adds matches inside supported text files. Search runs locally, skips directory symlinks, and reports incomplete results when folders are inaccessible or a limit is reached. Each search examines up to 50,000 entries, returns up to 2,000 matches, and checks up to 500 supported text files for content. The macOS backend suite covers nested folder and file matches, extensionless files, combined content matches, cancellation, and a missing search root. A macOS Electron smoke test verified that the main search bar returns the nested folder and spreadsheet, adds a text match when enabled, and opens the folder from the results. Windows remains unverified. **No phase gate advances.**

The file-row context menu offers a single-item Move to Trash action on macOS and Move to Recycle Bin on Windows. A native confirmation identifies the target and defaults to Cancel. The backend checks the item's identity again after confirmation and delegates the move to the operating system through Electron. Regular files and folders are supported. Restore inside Sorlo and Windows verification remain open. **No phase gate advances.**

Notes & Summary keeps the selection preview and adds an explicit fuller-summary action for one selected file. It reuses Ask Sorlo's local text extraction and installed Ollama model checks, sends at most 6,000 UTF-8 bytes of extracted evidence to Ollama on the same device, and labels partial coverage. The quick preview remains available when the model or readable text is unavailable. The action does not index files or call a hosted provider. A macOS Electron smoke test with Gemma 3 1B retrieved a deadline beyond the quick preview. Windows remains unverified. **No phase gate advances.**

Generate local summary now organizes Ollama output into an overview, key points, and any stated deadlines or next steps. If extracted text exceeds the existing 6,000-byte model input budget, Sorlo samples the beginning, middle, and end of the extracted text. The result labels partial coverage and includes expandable numbered excerpts. Windows remains unverified. **No phase gate advances.**

Display now offers a startup folder, opt-in workspace restore, sidebar location visibility and Favorites organization, opt-in per-folder layout and sort preferences, list columns, custom background placement, and saved local AI preferences. Startup falls back to Home if the chosen folder is unavailable. Workspace restore takes precedence when enabled and can reopen folder tabs and split panes. A saved Ollama model is reused for chat and summaries. macOS fixture and UI checks cover startup, favorites, hidden locations, per-folder views, background placement, local AI settings, and split-pane restoration. Windows remains unverified. **No phase gate advances.**

## Research references

- [Microsoft Windows app navigation](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics)
- [Microsoft accessibility checklist](https://learn.microsoft.com/en-us/windows/apps/design/accessibility/accessibility-checklist)
- [Microsoft `IFileOperation`](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nn-shobjidl_core-ifileoperation)
- [Microsoft Shell Launcher scope](https://learn.microsoft.com/en-us/windows/configuration/shell-launcher/)
- [Apple sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars) and [toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars)
- [Apple Finder Sync extension scope](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Finder.html)
- [Apple sandboxed file access](https://developer.apple.com/documentation/security/accessing-files-from-the-macos-app-sandbox)
- [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), [filesystem permissions](https://v2.tauri.app/plugin/file-system/), and [distribution](https://v2.tauri.app/distribute/)
- [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security)

