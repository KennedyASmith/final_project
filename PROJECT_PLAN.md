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

## Folder Tasks planning — 29 November 2026

The researched [Folder Tasks implementation plan](docs/FOLDER_TASKS_PLAN.md) now inventories deterministic and AI nodes, editor flows, scoped permissions, the local execution harness, durable approvals/recovery, test fixtures, and staged delivery. Its recommended first implementation is an editable deterministic task with persisted paused drafts and manual shadow previews. Runtime/library choices remain provisional; no task runtime was added in this planning pass.

Code review identified a prerequisite for automated writes: current move/rename error handling can remove the destination after source removal has partially failed. Harden the shared operation adapter with fault-injection fixtures, durable per-item receipts, execution-time identity/scope checks, and recovery that preserves complete copies before connecting tasks to live mutations. This is a review finding, not a newly reproduced failure. Watcher reconciliation and task-specific provider/content grants are also required; existing chat permission does not authorize automation. **No phase gate advances.**

## Folder Tasks manual preview prototype — 29 November 2026

The static Add Task image is replaced by a real editor and saved-draft library, accessible from the Tasks command or an item's Add Task menu. Ordered extension rules (including wildcard), copy/move proposals, and literal rename prefixes run through a bounded metadata-only backend. Sample files must be direct regular-file children of the canonical scope. Previews show exact paths and per-file proposed, skipped, unchanged, conflict, or error outcomes. Saving creates a versioned paused shadow draft; neither preview nor saving executes user-file operations, starts a watcher, or calls a model.

This first slice uses ordered rules rather than a general graph. Drafts use bounded, versioned, atomically replaced JSON with serialized optimistic revisions across windows sharing one backend. SQLite, durable run history, cross-process ownership, graph ports, background triggers, AI nodes and live actions remain planned. Existing symlink paths/ancestors are rejected; native folder selection resolves aliases. No native dependency or OS permission was added beyond existing local metadata access and explicit folder/file pickers. A window-close cleanup bug found by the smoke test was fixed by retaining the WebContents reference before destruction.

Validation on macOS: `npm run check`, all 33 `npm test` cases (including eight task fixtures), and `env -u ELECTRON_RUN_AS_NODE npm run smoke:tasks` pass. The task smoke covers command/menu entry points, sample seeding, proposed/collision/skipped results, save/edit/reopen revisions, rapid close/reopen, unsaved-change protection, keyboard shortcut isolation and unchanged fixture bytes. The editor preview received screenshot inspection. Chromium emitted cache/teardown diagnostics in the disposable-profile smoke; the final smoke exited successfully without the earlier destroyed-window exception. Windows, native picker interaction, complete keyboard/screen-reader auditing, packaging and safe automated operations remain unverified. **No phase gate advances.**

## Folder Tasks flow canvas — 29 November 2026

The task editor now follows the original flow concept: a dotted pan/scroll canvas, curved SVG branch connections, port markers, compact colored node cards, and a selected-node inspector. Manual sample input flows into deterministic extension routing, destination/filename nodes and proposed operation nodes; Otherwise keeps unmatched files in place. Branch creation, ordering, removal, copy/move/rename fields, saving and previewing remain connected to the existing typed backend. Nodes can be repositioned with pointer dragging or Alt+Arrow keys, and zoom/Fit/Arrange controls navigate the canvas. A Steps view exposes the same flow without requiring drag interaction. The saved-draft library is collapsible, and preview results open in a drawer beside the graph.

This is a graph presentation of the supported first-match rule model, not an arbitrary-edge workflow runtime. Node positions are session-only and automatically arranged on reopening; existing draft records remain compatible. AI classification, wait/watch triggers and live execution are not represented as working nodes. Desktop notifications remain removed at the user's request. The task smoke now exercises graph selection, branch creation, keyboard positioning, the alternate Steps view, and the existing preview/save/reopen safety checks. Windows and full screen-reader coverage remain outstanding. **No phase gate advances.**

## Favorites ordering — 5 December 2026

Favorites references can now be reordered by dragging above/below another favorite, with an insertion indicator, or by Alt+Up/Down with focus retained. The full saved list is shown rather than truncating it to 20 entries. A typed relative-reorder endpoint serializes changes through the existing atomic store, preserves concurrent additions/removals, and updates the interface only after saving. Referenced files are not moved. macOS validation: eight Favorites backend fixtures, `npm run check`, and `node scripts/smoke-favorites.js` cover real pointer dragging, keyboard ordering/focus, reload persistence, cancellation, and unchanged target files. Windows and full screen-reader validation remain outstanding. **No phase gate advances.**

## Tab transfer cleanup — 5 December 2026

Completed tab transfers now clear dock targets at the destination and in the parent message router, and finish the source tab's drag state before removing it. Cleanup no longer depends on a delegated `dragend` event reaching a tab bar after the dragged tab or its frame is detached. macOS validation: `npm run check` and `node scripts/smoke-tab-transfer.js` pass, covering real pointer transfers from secondary to primary and between added panes, source final-tab closure, and a transfer deliberately completed without `dragend`. The broader pane smoke stopped at its earlier assistant-selection visibility check before reaching the drag assertions. Windows remains unverified. **No phase gate advances.**

## Offline AskSorlo draft — 30 November 2026

The current draft uses local rules for greetings, scope clarification, source references, and short follow-ups. It searches scoped files locally and assembles linked answers from excerpts. Related-term matching uses a small vocabulary for the statistics interview scenario. The hosted request path and provider permissions were removed from the prototype to keep questions, filenames, excerpts, and file bytes on the device. General language-model behavior and semantic retrieval across arbitrary topics remain unevaluated.

All 25 automated tests and the macOS Electron smoke with text fixtures pass. The separate OCR smoke did not recognize the screenshot fixture on this run. Windows coverage for this pass is pending. The AI discovery gate remains open.

## AskSorlo UI/UX refinement — 30 November 2026

The chat prototype now treats the open explorer folder as the initial search scope, while reviewed-file follow-ups remain restricted to the reviewed set. Responses expose the folder or files actually searched. The composer sends with Enter, preserves Shift+Enter for line breaks, moves attachment selection behind a compact plus menu, and changes the send control into a stop control during work. Chat history auto-saves locally and is reached through a title-and-back header instead of a conversation dropdown or manual save state. Message presentation now uses fitted soft-green user bubbles and unboxed assistant responses.

This is a UI and interaction refinement only. It does not change the local-only processing boundary, introduce file mutations, or advance the AI discovery gate. All 26 fixture tests and the focused macOS Electron smoke with text fixtures pass. OCR coverage, Windows validation, and cross-platform accessibility review are still required.

The offline chat also accepts inclusive date ranges in the prompt. Metadata-only searches skip content extraction. “Modified” uses the filesystem modification time. “Added” prefers macOS Date Added or download metadata and labels the filesystem creation-time fallback in Review files. All 27 fixture tests and the macOS text smoke pass. Windows date behavior still needs validation.

## First-run setup prototype

The desktop app opens a skippable setup on first run. The name and use preferences stay in the local app profile. Appearance uses the same controls as Display and previews their effect on sample files. Work, School, and Personal suggest workflows that users can review.

After integration, onboarding explains the existing Settings provider connections and explicit attachment permissions; it does not enable chat or change account settings. Read-only messages keep main’s direct-send behavior, and file changes retain individual approval. Users can reopen setup from Display. The folder picker uses the native directory dialog and returns a path without scanning it. No phase gate advances.

The main explorer search checks file and folder names in the open folder and its subfolders, regardless of filename extension. The optional content toggle adds matches inside supported text files. Search runs locally, skips directory symlinks, and reports incomplete results when folders are inaccessible or a limit is reached. Each search examines up to 50,000 entries, returns up to 2,000 matches, and checks up to 500 supported text files for content. The macOS backend suite covers nested folder and file matches, extensionless files, combined content matches, cancellation, and a missing search root. A macOS Electron smoke test verified that the main search bar returns the nested folder and spreadsheet, adds a text match when enabled, and opens the folder from the results. Windows remains unverified. **No phase gate advances.**

The file-row context menu offers a single-item Move to Trash action on macOS and Move to Recycle Bin on Windows. A native confirmation identifies the target and defaults to Cancel. The backend checks the item's identity again after confirmation and delegates the move to the operating system through Electron. Regular files and folders are supported. Restore inside Sorlo and Windows verification remain open. **No phase gate advances.**

Notes & Summary keeps the selection preview and adds an explicit fuller-summary action for one selected file. It reuses Ask Sorlo's local text extraction and installed Ollama model checks, sends at most 6,000 UTF-8 bytes of extracted evidence to Ollama on the same device, and labels partial coverage. The quick preview remains available when the model or readable text is unavailable. The action does not index files or call a hosted provider. A macOS Electron smoke test with Gemma 3 1B retrieved a deadline beyond the quick preview. Windows remains unverified. **No phase gate advances.**

Generate local summary now organizes Ollama output into an overview, key points, and any stated deadlines or next steps. If extracted text exceeds the existing 6,000-byte model input budget, Sorlo samples the beginning, middle, and end of the extracted text. The result labels partial coverage and includes expandable numbered excerpts. Windows remains unverified. **No phase gate advances.**

Display now offers a startup folder, opt-in workspace restore, sidebar location visibility and Favorites organization, opt-in per-folder layout and sort preferences, list columns, custom background placement, and saved local AI preferences. Startup falls back to Home if the chosen folder is unavailable. Workspace restore takes precedence when enabled and can reopen folder tabs and split panes. Display’s saved Ollama model is used for Notes summaries; chat retains its independent provider/model selection in Settings. macOS fixture and UI checks cover startup, favorites, hidden locations, per-folder views, background placement, local AI settings, and split-pane restoration. Windows remains unverified. **No phase gate advances.**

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


## Folder-scoped task panes and starting events — 5 December 2026

Tasks now opens as a nonmodal workspace pane inside the main explorer frame, preserving the Places sidebar and assistant. The current-folder command and folder Add Task context menu use the chosen folder's scope, open its most recently updated saved flow, and show only that folder's saved flows. New folders start with a folder-specific title and a selected starting-event node; New flow supports multiple flows per folder. Switching scope through these entry points protects unsaved edits. Back to files returns to the existing explorer view; covered explorer controls are inert while the pane is open.

Starting-event draft settings now include Folder added (a direct child folder), File added, File changed, Computer starts up, a daily time with an explicit IANA time zone, a minute interval, and Manual run. Daily defaults to noon in America/Chicago and interval defaults to 30 minutes. The backend validates the typed event settings and persists them with paused shadow drafts; legacy records without a trigger retain manual semantics. These are authoring controls only: no boot registration, scheduler, watcher, folder-operation runtime, or live filesystem execution was added. Manual sample previews still evaluate only the downstream file rules and do not simulate starting events. A general graph runtime remains future work.

Validation on macOS: syntax checks, all existing 33 backend tests, the additional starting-event validation/persistence fixture, and the updated Electron task smoke pass. The smoke covers current-folder and real folder-context-menu entry points, same-folder reopening, multiple saved flows, folder isolation, daily/interval persistence, unsaved scope-switch protection, graph editing, previews, and unchanged fixture bytes. Screenshots of the in-frame canvas and event inspector were reviewed. Windows, real boot/schedule execution, and full accessibility auditing remain unverified. **No phase gate advances.**

## Empty task canvas and node toolbox — 5 December 2026

Fresh folder tasks and New flow now start with zero nodes, connections, rules, or starting events. A collapsible toolbox in the inspector adds exactly one selected event, condition, or action per click. Copy/move/rename nodes include their own destination/filename settings; adding one does not insert routing, destination, fallback, or event nodes. Nodes can be removed back to an empty canvas. Connections still reflect the supported first-match rule model; arbitrary graph wiring remains future work.

Drafts now optionally persist an explicit node inventory, including empty and unfinished flows. Legacy drafts retain their existing derived nodes. Empty destination settings may be saved while authoring, and incomplete explicit flows are rejected before preview reads metadata. No task execution capability was added. macOS validation: syntax checks, ten Folder Tasks backend fixtures, and Electron task smoke pass, including zero-node fresh/New flow states, one-node insertion, removal, empty save/reopen, scoped reopening, and existing preview safety. Windows and full accessibility coverage remain outstanding. **No phase gate advances.**

## Multiple flows on one folder canvas — 5 December 2026

The folder pane now renders all of its saved and session draft flows together on a shared canvas, with named sections and separate connections. New flow adds an empty section while retaining the other flows and their unsaved edits. Selecting a section, its node, or its library entry changes the active inspector and toolbox target. Samples, selected nodes, and session arrangement stay scoped to each flow. The Steps view identifies each node's owning flow.

Save flow and Run preview operate on the selected flow. Other flows remain independently paused and their pending edits remain visible; leaving the pane or changing folders checks for unsaved changes across every open flow. The folder scope is fixed for this pane. Existing task records remain separate versioned drafts in the current store; no multi-flow execution, shared data edges, or background runtime was added. Session node arrangement still resets on reopening.

Validation on macOS: syntax checks and the Electron Folder Tasks smoke pass. The smoke exercises two simultaneously visible flows with independent events and rules, empty section creation, switching through canvas nodes/section labels, retention of unfinished edits, separate saving and reopening, protection of unsaved inactive flows, and unchanged file fixtures. The shared-canvas screenshot was inspected. Windows and full accessibility review remain outstanding. **No phase gate advances.**

## Toolbox organization — 5 December 2026

The node toolbox is now a compact categorized browser with Events, Conditions, and Actions, aligned icon/name rows, category counts, search, and a visible target-flow label. Search includes names, descriptions, and synonyms such as clock/boot/filter; no-match feedback is explicit. Category expansion choices persist during editing and restore after search. Search focus is retained across result updates. Existing-node states explain why an item cannot be added, and only the selected starting event is marked as added. Fresh canvases, one-node insertion, and independent flow editing are preserved.

Validation on macOS: renderer syntax and whitespace checks plus the Electron task smoke pass, including search results, no results, retained focus/category expansion, zero-node fresh state, and the existing multi-flow editing and fixture-integrity checks. Toolbox screenshots were inspected. Windows and full screen-reader auditing remain unverified. **No phase gate advances.**

## Output-edge branch insertion — 5 December 2026

Every nonterminal node now has a small output-edge + control. It opens an inline picker to add and connect one supported downstream node or connect an eligible unconnected node in the same flow. Connected outputs keep their + so additional branches can be added; starting events remain roots and Keep in place remains terminal. Invoking + on an inactive flow first targets its owning flow. Controls retain a fixed screen size during canvas zoom, and keyboard users can focus them, navigate the picker, and dismiss it with Escape.

Connections are now optionally explicit typed draft data. Existing implicit rule diagrams retain their previous connections until edited through +. Explicit graphs automatically arrange by connection depth, survive save/reopen, and remove incident connections when a node is removed. Backend validation rejects missing/cross-flow endpoints, invalid ports, duplicate edges, and cycles. The editor retains its existing single event/router/fallback vocabulary per flow; repeated copy/move/rename action nodes are supported. A general condition-node registry remains future work.

The current metadata preview still evaluates only the supported first-match rule shape. An explicit graph that differs from that shape is rejected before metadata is inspected; it is never silently flattened into ordered rules. Custom chains remain paused authoring drafts, with no live operations or scheduler added. This supersedes the earlier statement that all connections were implicit, but does not establish an arbitrary graph runtime.

Validation on macOS: syntax checks, eleven Folder Tasks backend fixtures, and the expanded Electron smoke pass. Coverage includes output-plus pointer/keyboard behavior, new and existing-node connections, multiple branches, action-to-action chains, owning-flow routing, save/reopen, incident-edge cleanup, unsupported-preview rejection, and unchanged fixture bytes. The inline-picker screenshot was reviewed. Windows and complete accessibility coverage remain unverified. **No phase gate advances.**

## Choosing conditional outcomes from + — 5 December 2026

The file-type condition's output + picker now configures the outcome and its next action together. Choose When file type matches with extensions such as pdf/docx, or Otherwise, then choose copy, move, rename, or (for Otherwise) Keep in place. The existing-node connector applies the same outcome settings. Invalid extensions are reported inline without adding a node. Connections show file-type labels or Otherwise and persist explicit match/otherwise metadata.

There is at most one Otherwise connection per condition. Choosing a replacement preserves the old node but disconnects its previous fallback connection. Unconnected action drafts still need to be connected or removed before the limited preview can evaluate the full graph. Otherwise action extensions are retained as a wildcard internally, hidden in its inspector, and evaluated only after matching branches regardless of saved rule order. New match actions are placed before the fallback. Backend validation rejects invalid outcome names, outcomes attached to nonconditions, duplicate fallbacks, and non-wildcard Otherwise actions. The scope remains file-type conditions; general predicates, event waiting, and live execution are not added.

Validation on macOS: syntax checks, twelve backend task fixtures, and the Electron smoke pass. Coverage includes outcome selection, inline invalid-input handling without node creation, persisted match/fallback labels, save/reopen, and actual metadata preview selection for matching and unmatched fixture files without file changes. The conditional picker screenshot was inspected. Windows and full accessibility auditing remain unverified. **No phase gate advances.**

## Bottom toolbox with node-type tabs — 5 December 2026

The toolbox is now docked beneath the folder task pane rather than embedded above the inspector. Starting events, Conditions, and Actions are labeled icon tabs with counts. Each type presents node cards with distinct SVG icons, names, short descriptions, and add/availability indicators. The tab list supports Left/Right and Home/End navigation with proper tab/panel associations and one keyboard tab stop. Search still spans node types, selects a type containing results when needed, retains input focus, and restores the prior type after clearing. The selected tab persists during flow/node editing. The canvas toolbar can collapse the dock to recover canvas space.

This is a presentation change; empty drafts, independent flows, edge + insertion, conditional outcomes, and task-runtime limitations are preserved. Validation on macOS: renderer/smoke syntax and whitespace checks plus the expanded Electron task smoke pass, including dock placement, icon/tab labels, keyboard type selection, search, collapsing the dock, a narrower window's dock bounds, and the existing editing/file-integrity checks. Normal and narrow toolbox screenshots were reviewed. Windows and full screen-reader coverage remain outstanding. **No phase gate advances.**

The output + refinement reduces each control to a 14px circle with an 11px glyph and centers it directly on the node's right border, replacing the detached position. Initial layout and dragging use the same edge anchor, including at different zoom levels. The task smoke checks rendered size and edge alignment before/after zooming and verifies actual pointer activation. macOS syntax/whitespace checks and the task smoke pass; Windows remains unverified. No phase gate advances.

## Conditions as rows inside their node — 5 December 2026

The Conditions node now owns independent, persisted condition rows. Add condition creates a row without inserting an action. Clicking a row or its edge + opens a next-action picker for that row; the pencil and inspector edit its predicate. Match rows use file extensions, and Otherwise remains a distinct fallback. Rows can be reordered or removed, with incident connections removed while downstream nodes are retained. Each connection stores its condition ID, and wires originate at the corresponding row. The node grows with its rows, uses a separate drag header, and keeps embedded controls keyboard accessible. Closely spaced row ports scale with their rows to avoid overlap at low zoom.

The renderer converts legacy rule/edge conditions to explicit rows when loading, preserving existing predicates and connections. Paused drafts can save unconnected conditions. Metadata preview evaluates the node's condition predicates, rather than the action's legacy extension field; an unconnected matching row is reported as skipped and does not fall through to Otherwise. Unsupported fan-out or custom chains remain authoring drafts and are rejected before inspection. No live runtime or native capability was added.

Validation before the user's instruction to stop automated test windows: all fourteen Folder Tasks backend fixtures passed. An earlier UI run reached the condition-row pointer scenario but did not complete; the latest UI run was terminated at the user's request. Existing captured canvas imagery was reviewed, and final renderer/backend/smoke-script syntax and whitespace checks were used without launching an app. Full condition-row pointer/save/reopen UI coverage and Windows behavior remain unverified. No phase gate advances.

The user's workflow preference is recorded in AGENTS.md: do not automatically launch Sorlo/Electron smoke or shadow test windows after changes; run those only on an explicit request.

## Grid camera panning — 5 December 2026

Dragging empty grid space now translates the camera in either direction, independently of native scroll limits, so panning works even when the graph fits inside the viewport. Middle-drag pans from anywhere in the canvas. The grid background follows the scene, while node/header dragging and condition controls retain their own interactions. Pointer capture, cancellation, lost capture, and window blur clean up the gesture. Focused-grid arrows offer keyboard panning, with Shift for larger steps and Home to fit.

After manual panning or zooming, edits and flow selection retain the camera rather than automatically fitting it again. Fit, Arrange, or opening a folder task pane reset the view. Camera movement does not modify a task or perform file operations. Validation: renderer syntax and whitespace checks only. No app or automated test windows were launched, per the user's preference; pointer behavior and cross-platform UI coverage remain unverified. No phase gate advances.

## Node context menus — 5 December 2026

Canvas nodes now have a right-click menu with Edit node and Delete node; Conditions nodes also offer Add condition. Right-clicking an embedded condition row targets that row with Edit condition/Delete condition. Menus activate the owning flow, support Shift+F10/Menu key, arrow navigation and Escape focus return, and dismiss on outside interaction, panning, scrolling, blur, or view changes. Inspector removal and context deletion share the same draft-editing functions.

Deleting a node removes its incident connections and only removes its rule record when no associated action/destination node remains. Legacy destination settings can remain as an unfinished paused draft after deleting their paired action; metadata preview explicitly rejects such missing-action states before inspection. Other nodes and user files are preserved. Deleting a condition removes its connections while retaining downstream nodes. Changes persist only through Save flow. No native capability or live operation was added.

Validation: renderer/backend syntax and whitespace checks only. No test runs or app windows were launched, per the user's preference. Interactive menu behavior, deletion persistence, accessibility, and Windows/macOS UI coverage remain unverified. No phase gate advances.

## Data inputs and AI Response authoring — 5 December 2026

The bottom toolbox now includes a Data tab with an AI Response node. Its inspector stores a user-supplied prompt and data-source name. Rename actions expose a Filename input selector, with the existing literal-prefix mode retained, plus an Add AI Response shortcut. An AI Response output + can bind an existing Rename or add a new Rename action. Data bindings are drawn as separate dotted connections to a labeled filename input; they are not execution edges and do not change condition routing.

The typed draft schema persists up to 20 data nodes per flow, bounded names/prompts, and same-flow text bindings for Rename with an explicit preserve-extension policy. Execution edges cannot target data producers. Removing a data source leaves dependent inputs explicitly disconnected instead of silently reverting to a prefix. The backend rejects AI-dependent or disconnected filename previews before metadata inspection; the pure planner also refuses unresolved data inputs. Ask Sorlo integration, model invocation, response validation, and live actions remain future work. This pass does not read file content for prompts, send provider requests, add native permissions, or execute renames.

Validation: static review, renderer/backend/smoke-script syntax checks, and whitespace checks only. No app windows or test runs were launched, per the user's preference. Interactive data binding, persistence round trips, cross-platform UI, accessibility, and AI execution remain unverified. No phase gate advances.

## Logic and Variables authoring — 5 December 2026

The bottom toolbox now has six icon tabs: Starting events, Conditions, Actions, Logic, Variables, and Data. Logic adds bounded For each file and Repeat nodes, editable limits, and distinct body/after-loop output rows and edge + controls. Conditional outcomes can lead into loops. Saved graph edges identify loop ports; feedback cycles remain rejected. Variables include file count, folder name/path, and current file name/stem/extension/path, sharing reusable Rename input bindings with AI Response. File count describes direct regular files, excluding subfolders and links; current-file values require execution context.

This is draft authoring only. Loops block metadata preview before filesystem reads; variable-bound Rename also blocks preview with an explicit pending-resolution message. No runtime values are fabricated and no file operations or AI calls are added. Validation: JavaScript syntax and whitespace checks only; no Electron, shadow, or smoke windows launched. Visual interaction and platform coverage remain unverified for this change. No phase gate advances.

## Rename text harnesses — 5 December 2026

Rename data bindings now store a selectable text harness. Clean words is the backward-compatible default; other presets provide letters/numbers only, lowercase hyphenated names, and lowercase underscored names. All preserve Unicode letters and numbers, normalize compatibility characters, remove symbols/punctuation, and reject empty, reserved device, or oversized results. Preset changes remain attached to a Rename input when reconnecting a source. A local sample-text preview uses a shared pure formatter; it does not read files or call AI. Original extensions remain outside the formatter. Final filename portability, extension length, collisions, and operation approval still belong at the execution boundary. AI/variable resolution is still deferred; no phase gate advances.

Validation: three focused in-memory Node tests passed for Unicode/formatting, invalid names and limits, and schema persistence/defaulting/rejection. Syntax and whitespace checks passed. No Electron or shadow test windows launched; GUI and cross-platform interaction coverage remain outstanding.

## Branch selection through the toolbox — 5 December 2026

Node output + controls now target the shared bottom toolbox instead of opening a floating picker. Selecting an output expands and highlights the dock, selects Actions, clears stale search, and labels the source plus condition or loop port. Choosing a compatible toolbox node adds and connects it to that output, then clears branch mode. Search and tab changes retain the target; incompatible entries explain their disabled state. Existing unconnected-node choices and data-output-to-Rename bindings are available within the dock. Cancel branch, Escape, changing flow, or clicking outside the toolbox/output controls clears the target. The selected + has a pressed state.

Validation: renderer and updated smoke-script syntax checks plus whitespace checks passed. The smoke script was updated for the new dock interaction but was not run. No Electron or shadow windows launched; GUI interaction and platform coverage remain unverified. No phase gate advances.

## Dragging connections between existing nodes — 5 December 2026

Output + controls and visible output ports now support pointer dragging to input ports. A temporary wire follows the pointer in canvas coordinates, respecting camera/zoom. Compatible inputs highlight and hovered invalid targets are distinct. Data outputs bind Rename's separate filename input and preserve its text harness. Flow connections retain condition IDs and loop ports; invalid types, cross-flow connections, duplicates, self-links, and cycles are rejected. Empty drops, Escape, pointer cancellation, lost capture, blur, busy state, and graph rerender cancel transient drag state. A short click still selects the toolbox branch workflow; the existing toolbox/inspector path remains the keyboard alternative. No runtime or file operation capabilities are added.

Validation: renderer syntax and whitespace checks only; no Electron or shadow test windows launched. Pointer behavior, camera interaction, and Windows/macOS GUI coverage remain unverified. No phase gate advances.

## Per-node AI permissions and AI Action — 5 December 2026

AI Response nodes now store independent Read/Write booleans, defaulting to false for new and older drafts. The inspector explains folder-scoped future read access and proposed writes that retain preview/confirmation requirements. Actions now includes AI Action, with its own instructions and Read/Write settings. It uses ordinary action ports and condition/loop branches, supports toolbox insertion and direct wiring, and saves as a typed action. Changing away from AI Action removes its AI settings. Strict validation rejects malformed/unknown permissions, oversized prompts, and AI settings attached to deterministic actions. Draft saving checks destination directories only for Copy/Move actions.

Permission controls are authored intent, not an implemented access grant: no AI runtime is connected. AI Actions fail preview before calling readers or planners, so they cannot fall through to deterministic file proposals. Future execution must enforce per-node folder scope, provider consent, and confirmed operation sets. Validation: six in-memory Node tests passed across AI settings and text harnesses, including independent persistence, default-deny migration, invalid input, and no reader/planner access for AI Actions. JavaScript syntax and whitespace checks passed. No Electron or shadow windows launched. GUI and cross-platform interaction remain unverified; no phase gate advances.

## Quieter node settings — 5 December 2026

The inspector now uses a single compact icon/title/delete header, removing the overline, oversized badge, introductory paragraph, and duplicate bottom deletion control. Essential settings remain visible with tighter consistent spacing. Secondary connections, text-harness examples, and folder/sample preview setup use native details disclosures. AI permissions remain visible; repeated status prose is shorter. Controls distinguish primary branch selection, dashed insertion, quiet text navigation, condition-selection pills, and destructive deletion. Disabled rule-order controls are omitted when explicit conditions own routing. Run preview expands sample setup when samples are missing.

Validation: renderer and adjusted smoke-script syntax checks plus whitespace checks only. No application or test windows launched; visual review and platform interaction coverage remain outstanding. No phase gate advances.

## Toolbox navigation row — 5 December 2026

Removed the visible toolbox title and total count. Search now shares one row with the node-type tabs; tabs scroll while search remains alongside them at narrow dock widths. Branch target and Cancel branch appear in a compact separate row only during branch selection. Accessible names, category counts, search behavior, and branch context remain intact. Validation: renderer syntax and whitespace checks only; no app/test windows launched. Visual coverage remains unverified. No phase gate advances.

## Compact flow header — 5 December 2026

The task pane header now contains only the editable flow title and New Flow / Your Tasks buttons. Removed the Sorlo/Folder Tasks overline, folder subtitle, draft-status line, and Back to files button. Folder context remains in Preview setup and as a header tooltip; save/paused feedback remains in the footer. Escape still closes the pane through the existing unsaved-changes check. Reduced header padding and title size, keeping the two actions on the same row. Validation: renderer/smoke-script syntax and whitespace checks only; no app or test windows launched. Visual coverage remains unverified. No phase gate advances.

## Floating canvas tools and pinch zoom — 5 December 2026

The Flow/Steps, Toolbox, and zoom/layout controls now float over the workspace with no toolbar background, border, or button chrome. Empty space between controls passes pointer gestures to the grid. The Steps list reserves space beneath the overlay. Pinch zoom is handled as a canvas-local, nonpassive Ctrl+wheel listener, following [MDN's documented trackpad zoom events](https://developer.mozilla.org/en-US/docs/Web/API/Element/wheel_event). It normalizes wheel units, uses bounded exponential scale changes, and adjusts the camera after stage layout so the gesture's world point remains anchored. Ordinary wheel scrolling is left intact; pinch during node wiring/panning or busy state is consumed without changing scale. Existing zoom limits and Fit remain.

Validation: renderer syntax and whitespace checks passed. No Electron, smoke, or shadow windows launched. Physical Mac trackpad behavior, overlay appearance, and platform coverage remain unverified. No phase gate advances.

## Returning from tasks to files — 5 December 2026

Added an accessible back arrow immediately before the editable task title. Sidebar location and favorite activation now close the task pane before navigation/opening, through the existing cross-flow unsaved-changes guard. Keep editing retains the pane and cancels the pending navigation; Discard closes then continues to the selected destination. Busy task operations retain the existing navigation guard. Escape remains available. Validation: task editor and explorer renderer syntax plus whitespace checks passed; no app or test windows launched. GUI behavior remains unverified. No phase gate advances.

## Typed file/folder ports — 5 December 2026

File Added and File Changed now expose two labeled output rows: the event file and its containing folder. Each has its own edge + and draggable output; connections persist a file/folder port ID. Folder Added and other starting events expose folder context for new connections. Node headers and toolbox choices identify accepted input types. For each file accepts only folders, emits files from its body, and returns folder context from After loop. File-type Conditions and deterministic Copy/Move/Rename actions accept only files. Repeat and AI Action accept both and forward the actual incoming types; merged inputs retain all possible types. Keep in place accepts either. Text-to-filename bindings remain separate.

A dependency-free shared port contract is used by the UI and saved-draft schema. It checks the full prospective graph, so a connection through Repeat/AI Action cannot bypass downstream restrictions. Toolbox insertion, existing-target choices, dragged wires, event/action changes, and saved graph validation use these rules. Event changes that remove a connected output are rejected without deleting edges. Older untyped starting-event edges retain sample-file semantics for compatibility; all newly authored event edges identify their port. No event, loop, file, or AI runtime capabilities are added.

Validation: ten focused in-memory Node tests passed, covering port persistence, type mismatch rejection, loop output types, downstream propagation, legacy compatibility, AI settings, and text harnesses. Renderer, shared modules, schema, and adjusted smoke-script syntax plus whitespace checks passed. Smoke windows were not launched. Visual port layout and Windows/macOS interaction remain unverified. No phase gate advances.

## Folder-based task title — 5 December 2026

The pane heading now reads Task: {folder path}, with long paths visually truncated and available in the title tooltip and accessible heading. Flow-name editing remains available inside Your Tasks rather than occupying the page title. Switching flows keeps the folder heading stable; header back navigation remains alongside it. Validation: renderer syntax and whitespace checks passed; no app/test windows launched.

## Compact file-view commands — 5 December 2026

The New folder / Copy / Paste / Rename / Tasks / view-command bar now uses tighter spacing, a shorter neutral bar, and consistent line icons for Paste, Tasks, Split, and Details. A named inline-size container on the file pane switches labeled actions to compact icon buttons below 760px of available pane width, independently of window width. All commands stay available; removed viewport-based rules that hid Sort/View or the Paste icon. Extremely narrow panes retain horizontal overflow instead of dropping commands. Every command has an explicit accessible name and tooltip; keyboard focus remains visible.

Validation: static HTML inspection verified ten labeled/titled command buttons, unique IDs, and valid local SVG references; whitespace checks passed. No application, smoke, or shadow windows launched. Responsive visual layout and Windows/macOS GUI coverage remain unverified. No phase gate advances.

## Removed folder summary row — 5 December 2026

Removed the redundant folder-name/count/Refresh/Details row above the file list, including the secondary placeholder pane's title row. Kept folder headings and subtitle metadata screen-reader accessible without occupying visual space. Existing compact command-bar Refresh and Details controls now directly own their handlers, including context-menu, keyboard/assistant, and embedded-pane forwarding. The storage-only Review unused files action moved to that command group and stays hidden outside storage locations. Footer status/count remains. Validation: renderer and adjusted smoke-script syntax, static HTML structure/ID checks, and whitespace checks passed. No app or test windows launched; visual coverage remains unverified.

## Expandable compact folder search — 5 December 2026

Below 760px of available file-pane width, folder search becomes one labeled icon button. Activating it expands search across the navigation row and hides Back/Forward/Up, the divider, and path controls. A back arrow inside search or Escape restores navigation without clearing the query. Ctrl/Cmd+F opens the compact field before focusing it; Shift+Ctrl/Cmd+F retains tab search. Wide panes retain the full field and normal navigation. A pane ResizeObserver synchronizes expansion/focus with width changes. Folder navigation and path editing exit the expanded state.

Validation: renderer syntax, static HTML control/ID/accessible-label checks, and whitespace checks passed. No app, smoke, or shadow windows launched. Visual and platform interaction coverage remains unverified. No phase gate advances.

## Split-pane command sizing correction — 5 December 2026

Corrected the compact command bar's container target: when navigation/commands move into the primary browser during split view, that pane now carries the file-pane container name, so label/icon breakpoints measure the pane rather than the full main area. Search expansion also measures its current parent and observes primary-pane resize. Removed a legacy narrow-secondary rule that hid Copy/Paste/Rename entirely. Secondary/docked action buttons now use the same SVG symbols and explicit sizes as primary commands, with accessible names and overflow rather than dropped controls. Command SVG viewports are explicit.

Validation: renderer syntax, static container/visibility/HTML label/ID/SVG-reference checks, and whitespace checks passed. No application, smoke, or shadow windows launched. Split resize and icon appearance still require visual verification on Windows/macOS. No phase gate advances.

## Bounded AI harness attempts — 5 December 2026

AI-backed Rename text harnesses now expose Attempt limit as an editable integer, 1–100 with default 3. The binding persists maxAttempts and preserves it on reconnection; older bindings normalize to 3. The limit includes the initial generation. A shared asynchronous resolver validates each generated candidate using the selected harness, returns immediately on success, and throws AI_HARNESS_ATTEMPTS_EXHAUSTED with the attempt count after the last rejected response. It passes the rejection reason into the next generation callback. Invalid configuration makes no calls, provider errors fail immediately, and no fallback or further step is produced after failure. Variable-backed inputs do not show an AI retry control.

The resolver is prepared for future Ask Sorlo integration and is not wired to a provider or task execution. Validation: all six focused in-memory text-harness tests passed, including exact call limits, success stopping, failure/defaulting/persistence, malformed limits, and provider errors. Syntax and whitespace checks passed. No app, smoke, or shadow windows launched; UI coverage remains unverified. No phase gate advances.

## Selection-only node inspector — 5 December 2026

The right settings pane is hidden unless a valid node is selected, returning its width to the canvas. New/reopened folder panes start without node selection. Clicking empty grid space deselects; dragging the grid retains selection. Selecting/adding a node restores settings, and deleting the selected node hides them. Global Preview setup moved under Your Tasks so it remains accessible without forcing node settings open; Run preview reveals it when samples are missing. Validation: renderer and adjusted smoke-script syntax plus whitespace checks passed; no app or test windows launched. Visual coverage remains unverified.

## Expandable toolbox search — 5 December 2026

Toolbox search now starts as a small icon button at the right of the tabs. Activating it replaces that row with a full-width search field and back arrow; Escape/back restores the tabs and returns focus to the icon, preserving the query and branch target. Expanded search shows matching results across node categories with small group labels inside a bounded scrolling area, since category tabs are hidden. No-match feedback remains visible. Choosing an output + exits search and restores the compatible branch toolbox. Validation: renderer/updated smoke-script syntax and whitespace checks passed. No app/test windows launched; visual coverage remains unverified.

## Top-level save and preview controls — 5 December 2026

Removed the bottom task footer. Save Flow and Run Preview now sit beside New Flow and Your Tasks at the top right. Routine save/edit/delete feedback remains available as a screen-reader status without a visible row; actual errors are displayed on demand beneath the header. Header actions can wrap within their right-hand area when necessary. Validation: renderer syntax and whitespace checks passed; no app or test windows launched. Visual coverage remains unverified.

## Toolbox drag placement — 5 December 2026

Enabled toolbox cards now support native drag-and-drop into the flow canvas. A graph-space outline follows the pointer with the current pan/zoom transform. Standalone drops target the owning flow section; branch-targeted drops are restricted to the selected source flow and use existing condition/port/type rules. Drop insertion reuses all node creation paths, pins existing arrangements, and places the new node at the drop point without automatic fitting. Lane extents include manually placed nodes. Session positions remain transient under the existing save model.

Only renderer-originated drags with a matching nonce are accepted. Busy state, changed generations, disabled/duplicate nodes, incompatible branches, invalid drops, cancellation, blur, and toolbox rerenders prevent insertion or clear the transient state. Existing click/keyboard toolbox insertion remains available. Validation: renderer syntax and whitespace checks passed. No app, smoke, or shadow windows launched. Native pointer/drag appearance and platform interaction remain unverified. No phase gate advances.

## Move destination folder input — 5 December 2026

Move file now has two distinct inputs: a File control input and a folder-valued Destination input. The latter determines where the file goes and is drawn as a separate green dashed dependency into the lower port. Source edges persist input: destination in addition to their output port; File Added can therefore connect both its File and Folder outputs to one Move node. Dragging to ports enforces each input's type; folder-branch toolbox insertion infers the destination input. Move cards and toolbox entries identify File + Folder inputs. Settings show the connected source and a disconnect action instead of a literal path editor while bound.

The shared schema rejects invalid destination types, other action targets, multiple destination bindings, and simultaneous literal/bound destinations. Connecting clears any literal path so deleting/disconnecting the source cannot silently fall back to an older destination. Dependency cycles remain rejected. Folder input resolution is explicitly deferred; preview rejects these drafts before reading samples or planning operations. No file execution is introduced. Validation: all sixteen focused in-memory port/harness/AI-settings tests passed, including dual event inputs, folder-type checks, persistence, conflicts, and pending-resolution guarding. Syntax and whitespace checks passed. No app, smoke, or shadow windows launched; GUI coverage remains unverified.

## Original and copied file outputs — 5 December 2026

Copy file now renders independent Original file / Copied file rows with edge + controls and draggable ports. Both carry file types, with persisted original/copied port IDs. Wires and branch-toolbox targeting retain the selected identity. Copy's compact container header supports the existing selection, dragging, settings, and context menu. Older unnamed Copy edges retain their legacy semantics. Explicit Copy-output branch previews stop before metadata reads because destination-file identity resolution has not been implemented; no file execution is added.

Validation: nine focused in-memory port tests passed, including separate Copy output persistence/type rejection and preview blocking. Renderer, schema, port module, engine, and adjusted smoke script passed syntax/whitespace checks. No app, smoke, or shadow windows launched. Visual interaction coverage remains unverified.

## AI Categorize authoring and bounded category harness — 5 December 2026

Actions now includes AI Categorize: a file-only input action with a custom prompt, independent Read/Write settings, editable attempt limit, and up to 20 named category outputs. New nodes have zero categories. Categories can be added in the node or inspector and edited/deleted in settings. Stable category IDs define saved output ports, so renaming labels preserves branches; deletion removes only affected outgoing edges. Each matching branch forwards the original input file. Toolbox insertion, drag placement, + branching, direct wiring, type labels, and flow ownership reuse existing paths.

A pure category harness provides a structured response schema containing only configured IDs, validates structured results or exact labels (normalizing case/spacing), and retries unsupported/narrative/ambiguous responses within the configured 1–100 attempt limit. Success returns one category ID/port; exhaustion throws an explicit failure without automatically choosing Unknown. Empty/duplicate/invalid labels and malformed attempts are rejected; empty category sets may save during authoring but cannot resolve. Backend preview/planning blocks categorization before file reads until Ask Sorlo integration exists. No provider calls, file reads, or changes are introduced.

Validation: all 23 focused in-memory category/port/harness/AI-settings tests passed, including enum contracts, matching/retry/failure behavior, stable branch persistence, file-only typing, and read guards. Renderer/shared-module/schema/engine syntax and whitespace checks passed. No app, smoke, or shadow windows launched. GUI/platform coverage remains unverified; no phase gate advances.

## AI Conditions toolbox placement — 5 December 2026

Renamed the visible AI Categorize node to AI Conditions and moved it from Actions to Conditions. Its prompt/condition-row controls and runtime status use the new name. Existing ai-categorize draft IDs and category ports remain compatible. AI Conditions can follow a file-type condition branch. Validation: renderer/schema-related syntax and whitespace checks; no app/test windows launched.

## Sua chat integration — 5 December 2026

Merged sual6012/final_project's sua branch at 8a545bf into kennedy, following the [merge comparison](docs/SUA_MERGE_COMPARISON.md). A checkpoint of all local work is retained at 39921d3 on backup/kennedy-before-sua-merge-20261205. Adopted their offline chat/search/UI changes and shared chat API updates. Preserved the complete recent Tasks/file-view/favorites/tab-transfer work. File-details markup and preview-service implementation were already shared; the merged pane matches Sua while retaining the local renderer. Resolved only the shared HTML, registration, and project-history overlaps.

Validation: npm run check and all four AskSorlo fixture tests passed; all 83 non-upstream tracked files were byte-verified against the checkpoint before documentation additions. Static chat DOM/SVG/API checks passed. No app, smoke, or shadow windows launched. Visual, OCR and Windows coverage remain unverified; no phase gate advances.

## Chat header visual cleanup — 5 December 2026

Replaced the text New chat button with a compact compose icon and the circular back control with a quiet history icon. The conversation header now uses a smaller sans-serif title and less padding without a bottom divider. The history screen labels the header Your chats and uses flat rows with subdued dates; the duplicate list heading is screen-reader-only. Existing IDs, chat creation/history handlers, local storage, and search behavior are retained. Validation: chat UI syntax, static HTML header-control/ID checks, and whitespace checks passed. No app or test windows launched; visual coverage remains unverified.

## Preview-first file details and Notes tab — 5 December 2026

File details now starts with the actual preview above the filename and metadata. Removed the File selection overline, Built-in preview heading, visible duplicate File details heading, and separate large file icon. Unsupported preview formats can retain the icon within the preview itself. Empty/multiple selections clear the preview and invalidate outstanding requests; request tokens also support shared split-pane selections. The tabs now read Chat, File details, Notes, with existing notes/summary behavior retained. Validation: renderer syntax, static tab/order/label/ID checks, and whitespace checks passed. No app or test windows launched; visual and cross-platform coverage remain unverified.

## Central Settings pane — 5 December 2026

Replaced Explorer prototype at the bottom of the sidebar with an accessible Settings gear/button, including collapsed-sidebar presentation. Settings opens a searchable native dialog with left-side File editor / Sorlo AI categories and right-side labeled controls, following [Visual Studio's searchable settings structure](https://learn.microsoft.com/en-us/visualstudio/ide/visual-studio-settings?view=visualstudio). Cmd/Ctrl+, opens it; embedded panes route the request to their trusted parent. Native modal focus and Escape closing preserve the previous focus.

Live settings cover file layout, sorting/direction, assistant width/default tab, preview and thumbnail loading, local chat-history saving, automatic local summaries, chat search mode/subfolders/extensions, and the default attempt limit for newly created task AI inputs/conditions. Existing toolbar adjustments feed the same preferences. Per-question filters and per-node permissions/attempt overrides remain contextual. Turning off history saving retains existing chats. Settings exposes the offline preview boundary without adding fake provider controls or granting filesystem access.

A typed, validated local preference store migrates existing layout/width values, rejects unsupported values, merges latest values when writing across windows, dispatches changes to open panes, and reports failed persistence without updating its active state. Reset section changes only that section's preferences. No dependency, native permission, file executor, or remote provider was added. Validation: four focused in-memory preference tests passed for migration/defaulting, cross-window updates, invalid values/write failures, and scoped reset. npm run check, static HTML/script/ID checks, and whitespace checks passed. No application, smoke, or shadow windows launched. Visual, full keyboard/screen-reader, and Windows/macOS UI coverage remain unverified; no phase gate advances.

## Composer chat settings — 5 December 2026

Removed the Searching in folder line and the separate filters/privacy disclosure. The composer now has a settings gear directly before Send, opening a dismissible keyboard-accessible popover with the current model, Read/Write permissions, and per-question search filters. Explicit attachment chips remain. The model list exposes only the implemented offline preview; Write is disabled and backend-rejected. Read is stored with central preferences, stops active searches when disabled, and is included in every run/redo request. The IPC boundary validates model/permission values and returns without file search when Read is false. Greetings remain usable; history-source metadata refreshes also stop while Read is disabled. Sidebar Settings mirrors the model/read controls.

Validation: npm run check and all nine focused AskSorlo/preferences tests passed, including read-disabled requests, write rejection, and unsupported models. Static composer ordering, DOM-reference, old-dropdown removal, and whitespace checks passed. No app, smoke, or shadow windows launched. Visual/UI coverage remains unverified; no phase gate advances.

## One-click chat selection access — 6 December 2026

The composer + now directly attaches the current supported file selection without an intermediate menu. It merges/deduplicates attachments within the existing 300-file bound, displays removable attachment chips, and focuses the question. The button is disabled with no eligible selection and its accessible label/tooltip describes the count. Attaching adds explicit scope for the next request and does not read file contents or silently enable Read permission. Validation: chat UI syntax, static DOM/control checks, and whitespace checks passed. No app or test windows launched; pointer/UI coverage remains unverified.

## Mixed file/folder chat scope — 6 December 2026

The composer + accepts eligible files and folders together, preserves their kinds in removable chips, deduplicates by path, and caps the combined selection at 300 items. Requests separate file paths from folder roots and no longer implicitly union the current explorer folder with explicit attachments. Folder collection traverses each verified root, respects Include subfolders, deduplicates overlapping roots/files, skips links, reports unreadable roots, and retains existing bounded search/extraction and cancellation behavior. Reviewed-file follow-ups remain restricted to their file set. Scoped answer descriptions include attached folders, and repeat-folder searches preserve the explicit roots. IPC validates absolute paths, input types, and combined limits before reading. Read permission remains enforced before search.

Validation: all seven AskSorlo fixture tests passed, including mixed roots without ambient scope, overlap/recursion, skipped links, unreadable folders, malformed/capped scope, and permission/model guards. npm run check and whitespace checks passed. No app, smoke, or shadow windows launched. Windows link coverage and GUI interaction remain unverified; no phase gate advances.

## Conversational OpenAI chat — 6 December 2026

Replaced the active canned search/rule response path with the OpenAI Responses API. Context extraction reads bounded content from explicitly attached files/folders without keyword filtering; attachments persist across follow-ups and restored conversations. No ambient-folder expansion occurs. Questions and up to twelve prior messages accompany the context. The composer keeps permissions and recursion controls; sidebar Settings holds model ID and API-key configuration. Legacy offline provider preference migrates to OpenAI. The former search helper remains available internally but does not generate chat answers.

Every turn uses prepare → exact request review → explicit Send to OpenAI. Prepare performs no outbound request. The main process retains the prepared snapshot with a five-minute, single-use token, checks conversation/sender identity, cancels on stop/session change/navigation, and rejects writing. Read-disabled turns gather no file context. Prior conversational text may retain file facts and remains visible in the outgoing review. No fallback canned answer is provided on configuration/provider failure. The API uses store:false and no tools; that setting does not establish provider retention guarantees. Local paths are omitted from source metadata, but may occur in user/file text. Keys are saved with Electron safeStorage only when OS encryption is available, or supplied through OPENAI_API_KEY. Renderer preferences/history never receive the stored key. Optional SORLO_HOSTED_MODEL or a Settings model ID overrides the default.

Validation: npm run check and 13 focused Node tests passed, covering explicit mixed scope/link handling, bounded non-keyword context, history, preparation without networking, single-use/expired/cancelled approvals, request permissions, missing key before reads, fixed endpoint/store:false, citation filtering, and encrypted credential configuration/clear/plaintext-backend refusal. Tests mock the provider. No live OpenAI request was made because no key is configured. No app, smoke, or shadow windows launched. GUI interaction, OS keychain behavior, and Windows coverage remain unverified; no phase gate advances. API shape follows the official [Responses conversation guide](https://developers.openai.com/api/docs/guides/conversation-state).

## Provider connections and ChatGPT sign-in — 6 December 2026

Settings → Sorlo AI → Chat now selects ChatGPT account, OpenAI API, or Claude API, with separate model preferences and provider credential records. OpenAI/Claude API connections open allowlisted provider account pages through the system browser and accept an API key into OS-encrypted main-process storage. Claude chat uses Messages with its own key, system prompt, bounded content/history, and citation handling. Subscription browser authorization for Claude remains unimplemented: the documented Platform OAuth needs registered backend identity infrastructure. API-key availability is configuration status, not a claim that the provider accepted the key.

ChatGPT account sign-in implements the documented open-source dynamic-client flow: stable installation host ID, loopback callback on 127.0.0.1 at an ephemeral port, fresh state/nonce/PKCE, returned client registration retention, verified ID-token signature/issuer/audience/expiry/nonce via jose, explicit plan-usage scope checks, encrypted tokens, serialized rotating refresh, cancellation, and sign-out with attempted remote revocation. It retains one account connection. Models are obtained from the connected account and checked before use. ChatGPT requests use the public Responses endpoint with store:false, stream:true and completion checking. Incomplete streams fail rather than generating a fake answer. Model selection and authentication contact provider endpoints; file content still leaves only after the existing exact-payload review and single-use approval. Provider/model changes cancel the current UI request.

New capability: a temporary local HTTP listener solely for OAuth callbacks, bounded to 127.0.0.1, /auth/callback and a three-minute sign-in window. It closes on success/cancel/failure. New dependency: jose, for ID-token signature verification against issuer JWKS. No provider password/session scraping or reuse of CLI tokens. Browser sign-in follows [OpenAI registration documentation](https://developers.openai.com/siwc/token-sharing-open-source/sign-in); inference follows [account models and streaming](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference). Claude boundary follows [Platform OAuth](https://platform.claude.com/docs/en/manage-claude/oauth-apps/overview).

Validation: npm run check and 14 focused Node tests passed. New coverage exercises callback state rejection and PKCE/nonce binding, ID-token signature/audience/expiry checks, denied plan scope, encrypted token persistence, cancellation closing the listener, serialized refresh, sign-out/revocation, account model selection, OAuth streaming completion, Claude endpoint/auth/body contracts, provider key isolation, and allowlisted account links. All provider/browser actions are mocked; local callback fixtures do not launch windows. Live sign-in, real provider inference, actual keychain behavior and Windows UI remain unverified. No app, smoke, shadow, or browser windows were launched. No phase gate advances.

## Ollama provider — 6 December 2026

Added Ollama to Settings and composer provider selection, with a separate saved model choice and a refreshable installed-model picker. The main process lists models through the fixed loopback /api/tags endpoint, validates selected models before reading file context, and sends approved requests through /api/chat with stream:false, conversational messages, source instructions and bounded output/context settings. No key, sign-in, runtime launch, model download, remote endpoint customization, or hosted-provider fallback is introduced. Namespaced/tagged Ollama model IDs are supported. Choosing a local model is required for on-device processing; routing of cloud-backed models belongs to the user's Ollama runtime. Read/cancellation and exact-payload review remain in place. Implementation follows the official [chat](https://docs.ollama.com/api/chat) and [model listing](https://docs.ollama.com/api/tags) contracts.

Validation: npm run check and 14 focused provider/preferences tests passed. Added mocked tests for loopback catalog/chat routing without credentials, review before content submission, namespaced model selection, provider preference isolation, unavailable runtime, empty/stale model lists before file reads, invalid model IDs and incomplete replies. No real Ollama request, runtime start, model download, app, smoke or shadow window. GUI interaction and live model inference remain unverified; no phase gate advances.

## Recoverable preview access failures — 6 December 2026

The reported fm:preview Permission denied stack comes from wrapping filesystem EPERM at the main-process handler, rather than a separate Sorlo preview permission grant. Preview now returns typed access-denied and missing states for EACCES/EPERM and ENOENT/ENOTDIR across metadata/content/folder reads. Office extraction preserves those filesystem codes instead of misclassifying permission failures as malformed packages. The pane displays the explanation and Retry preview; automatic local summaries receive the same error state. Unexpected failures still reject. This changes error handling, not OS access rights; no permissions are modified or elevated. The affected path and original OS restriction remain unknown pending user detail.

Validation: six preview-related Node fixture tests passed, including injected metadata, text, folder and DOCX permission failures, missing paths, recovery after access restoration, and propagation of unexpected device errors. Changed JavaScript syntax and whitespace checks passed. Permission failure codes are simulated; actual macOS privacy authorization and Windows access behavior remain unverified. No app, smoke or shadow windows launched; no phase gate advances.

## Direct chat sending and readable attachment diagnostics — 6 December 2026

The user revoked the per-message confirmation workflow. Removed the outgoing confirmation dialog and automatically submit the prepared bounded request when the user sends a message. Explicit attachments, Read permission, selected provider, cancellation and the internal single-use request token remain enforced; Review context is optional inspection after a turn. This supersedes earlier per-request review decisions for read-only chat, while AI-proposed filesystem changes still require their existing preview/confirmation.

Diagnosed a missing macOS PDFKit/Vision extractor in the workspace. Added a non-UI prestart build step for missing/outdated extractor binaries, with explicit setup failure messages. Read failures now expose OS permission errors, missing paths, extractor setup, and OCR-without-text limits. With attachments but no readable content, chat reports local failures instead of calling the model with an empty context; attaching while Read is off produces an explicit settings instruction. The model prompt states that supplied excerpts are already-read file contents. It still cannot bypass OS permissions, read arbitrary unselected files, or provide visual analysis of images beyond extracted OCR text.

Validation so far: syntax checks and ten provider/context tests passed; a new actual-file fixture confirms selected content reaches the provider body and follow-ups, excluding unrelated file content. A separate injected-permission fixture passed. Static chat DOM checks confirm no outbound confirmation UI remains. Native extractor validation is recorded below after its build completes. No Sorlo, smoke, shadow or browser windows launched; hosted answers and actual GUI interaction remain unverified.

Native extraction follow-up: the initial cold Swift build exceeded the first timeout; stopped its remaining compiler and completed the build with a warmed module cache. The startup build allowance is now five minutes with a truthful timeout message. The native PDF fixture then passed through PDFKit → readContext and contained its expected source text. This verifies real macOS PDF extraction, not OCR accuracy or a live hosted answer. The compiled helper is an ignored local build artifact; the prestart hook reproduces it on future macOS checkouts. Changed-source syntax and whitespace checks passed.

## Unzip action draft — 6 December 2026

The action toolbox now includes Unzip with a regular-file input and a named Extracted folder output. Folder outputs connect to For each file, AI Action, and Move destination inputs; file-only successors reject them. Paused drafts preserve the action and its connections. The inspector describes the intended new folder beside the archive, keeping the ZIP source. Actual extraction and downstream folder resolution are not connected; preview and direct planning reject Unzip explicitly before filesystem inspection. A future extraction adapter still needs collision refusal, archive path traversal/link defenses, bounded expansion, cancellation and recovery before enabling writes. No new native capability or dependency is added.

Validation: focused task fixtures cover saved graph round-trips, typed output connections and invalid inputs, and refusal without file changes. Syntax and whitespace checks run without launching Sorlo, smoke or shadow windows. GUI and Windows behavior remain unverified; no phase gate advances.

## Delete action draft — 6 December 2026

The Actions toolbox now includes Delete, accepting either a file or a folder and ending its branch with no output. Saved drafts support direct file/folder event connections and Unzip's Extracted folder output; the schema rejects outgoing edges from Delete. The inspector describes intended system Trash/Recycle Bin handling with review and confirmation, including folder contents. Execution and preview explicitly refuse the action before filesystem inspection; no deletion capability is added.

Validation: 27 focused task/port fixtures and syntax checks cover graph persistence, file/folder inputs, terminal-node enforcement and unchanged fixture contents when execution is refused. No Sorlo, smoke or shadow windows launched. GUI and Windows behavior remain unverified; no phase gate advances.

## After loop folder handoff — 6 December 2026

The For each file completion output is now labeled After loop · Folder. Its tooltip and inspector specify the original input folder after all body items finish, including an empty folder; Repeat similarly documents its original input. This clarifies the existing folder-typed completion contract without adding a loop executor. Regression coverage validates saved completion connections to Delete, through Repeat, and to another folder loop, while file-only successors reject completion folders. Ten port-contract tests, changed-source syntax and whitespace checks pass. Actual object identity, completion timing, empty-folder execution and GUI behavior remain unverified because loops still save as drafts. No app, smoke or shadow windows launched; no phase gate advances.

## Folder variable connections — 6 December 2026

Folder path now declares a folder output in the shared type contract. Its canvas output supports dragging to folder-compatible action/loop inputs and Move's destination input, plus adding compatible nodes through the branch toolbox. Schema validation persists these data-node edges and rejects ordinary text/AI Response nodes as folder sources. Existing filename bindings retain the path's text representation. The inspector shows folder connections and the output type; changing Folder path to a text variable removes its incompatible folder connections with a status message. Preview refuses unresolved variable-folder edges before filesystem access.

Validation: 33 focused task, port and AI-setting tests and JavaScript syntax checks pass. Tests cover saved graph round-trips, folder consumers, Move destinations, text/type rejection, downstream propagation and preview refusal before reads. No app, smoke or shadow windows launched. Variable resolution remains draft-only; GUI and Windows behavior remain unverified. No phase gate advances.

## Unbounded flow placement — 6 December 2026

Removed the existing canvas/lane clamps from pointer moves, Alt+Arrow moves and toolbox drops. The graph now uses a fixed viewport and a translated/zoomed world rather than a bounded scroll stage; ordinary wheel/trackpad scrolling pans, Shift+wheel pans horizontally and pinch/Ctrl+wheel zooms. Toolbox drops belong to the selected flow at any coordinate. Flow guide lanes no longer expand and shift other flows when a node is moved. Dragging tracks graph coordinates so panning during a drag preserves the grab point. Fit includes negative coordinates and distant nodes, with no fixed minimum fit scale. Node arrangements remain session-only as before.

Validation: noninteractive canvas fixtures exercise the actual pointer/keyboard handlers, distant positive/negative bounds, Fit at very small scales, panning during drag and toolbox drops outside every lane. Syntax and whitespace checks pass. No Sorlo, smoke or shadow windows launched. Visual, live input and Windows coverage remain unverified; no phase gate advances.

## Optional task flow conditions — 6 December 2026

The task editor allows a starting event to connect directly to an action, so a simple flow no longer needs a Match file type/Conditions node. Direct action flows apply to all files from that event; file type matching remains available by explicitly adding Conditions. The preview accepts the direct event-to-action path and plans its connected action. Multi-branch custom layouts and live execution remain outside this change.

## Guarded Ask Sorlo file tools — 6 December 2026

Ask Sorlo now advertises Create, Edit, Move/Rename, and Delete tools only when their separate Chat settings permissions are enabled; all four default off. Tools are scoped to unlocked attached files/folders, limited to three operations per user message, and each operation presents its exact target and content/path preview. “Allow once” approves only that operation; “Allow for session” stores a per-chat tool permission, but every later proposed change still requires its own preview approval. Create refuses collisions and is limited to 32 KB, edit is limited to supported UTF-8 text files with an exact single-match replacement (16 KB per replacement) and a change check, Move/Rename refuse collisions and only accept regular files, and Delete moves one regular file to system Trash. Symlink paths and folders for Move/Rename/Delete are rejected. Temporary attachment unlock applies only to the current message; session grants reset when the chat changes. Completed operations appear in a per-message View changes history. Undo is available during the running app session for Create, Edit, Move, and Rename, with content fingerprints preventing rollback over later changes; undoing Create sends the new file to Trash. Delete is recoverable through the OS Trash rather than an app-level undo.

Changed-source syntax and whitespace checks pass. No automated fixtures or GUI/provider checks were run for this implementation. Actual native tool-call behavior across provider accounts, filesystem races, Trash/Recycle Bin behavior, Windows/macOS parity, and GUI review remain unverified. This is an experimental chat capability and does not pass or advance the project phase gates.

## Yurim branch integration — 7 December 2026

Merged Yurim’s `409993e` into main after `af46974`. Retained custom backgrounds, first-run appearance/workflow onboarding, startup and workspace restore, sidebar grouping, folder-specific views and columns, recursive explorer search, confirmed system Trash, and bounded local Notes summaries. Preserved main’s current provider connections, attachment access controls, individual chat-change approvals, task editor/runtime APIs, preview recovery, and backend Favorites ordering. Onboarding now introduces the existing provider Settings rather than restoring the older chat enable/hosted-consent workflow. Notes summaries use a separate local-only module and Display model preference; chat retains its independent provider/model settings. No dependency or native capability was added during conflict resolution.

macOS noninteractive validation: `npm run check` and whitespace checks pass. `npm test` reports 98 passing and five failing tests out of 103. The same five hosted-provider fixtures fail on unchanged pre-merge main with an undefined access-store path; this is a pre-existing test-harness/access-store integration issue, not a new merge failure. The new preload integration fixture verifies current provider/session/task calls alongside summary, recursive search, and backend Favorites reordering. HTML ID/reference checks pass. Smoke scripts were adapted but not run; no Sorlo, Electron, browser, smoke, or shadow windows were launched. GUI behavior, live model quality, and Windows parity remain unverified. No phase gate advances.

## Ask Sorlo onboarding introduction — 7 December 2026

The final setup tab now introduces Ask Sorlo alongside a clearly labeled illustrative conversation with an attachment and source reference. Provider selection, model pickers, API-key connection, ChatGPT sign-in, and Ollama refresh now appear directly in the onboarding pane, using shared Settings control builders and the same saved preferences and credential backend. Users may finish setup without configuring a provider. Model choices save immediately, independently of onboarding Save/Cancel; this is disclosed beside the controls. Leaving the tab clears key-entry controls and cancels pending sign-in. The preview reads no files and makes no model request.

Validation on macOS: syntax and whitespace checks, unique HTML ID/onboarding reference checks, and seven settings/preload/inline-model fixtures pass. The inline fixture exercises shared preference saving, provider switching, model refresh, API-key backend calls, focus restoration, and cleanup without opening windows. No Sorlo or smoke windows launched. Live focus behavior, provider sign-in, and Windows GUI behavior remain unverified. No phase gate advances.

The onboarding sequence is now Welcome → Appearance → Ask Sorlo. The Workflows step, suggested workflows, and use-selection controls have been removed. Onboarding syntax, HTML step/panel consistency, and whitespace checks pass; no application windows launched.

The Ask Sorlo introduction is now one short paragraph with one combined provider/model dropdown directly beneath it, beside the conversation preview. Provider groups include Set up… options that reveal inline connection controls only when requested. Selected models share the Settings preferences.

## Display controls consolidated into Settings — 7 December 2026

Removed the header Display button and its separate tab/panel. Settings now contains File editor categories for Appearance (including reopening setup), Background, Startup & workspace, Sidebar, Folder views, and Widgets, plus Sorlo AI → Local summaries. Existing View, Previews, Chat, File context, and Task harnesses remain available. The original controls and their backend/listener bindings are reused, preserving stored preferences, native background/startup pickers, Favorites ordering/grouping, column controls, local summary preferences, widgets, and onboarding appearance synchronization. Category navigation parks inactive controls in a hidden container instead of destroying or duplicating them. Existing Settings sections retain their reset behavior; migrated controls retain their specific reset/save actions.

Validation on macOS: syntax, whitespace, unique HTML ID/control-reference checks and eight focused settings/preload/onboarding fixtures pass. A category-navigation fixture confirms control identity, saved field values, and change handlers survive switching away/back. No app, smoke, or shadow windows launched; live GUI layout/focus and Windows behavior remain unverified. No phase gate advances.


## Theme visibility for access locks and task flows — 7 December 2026

File access locks use the file-area foreground rather than hard-coded white, including hover and icon views. Chat attachment chips and their locks use the selected theme’s panel/foreground colors. Task canvas, panels, cards, text, borders, selection, inputs, and primary controls now derive from the editor theme tokens; OS color-scheme overrides were removed because Match System already resolves to an editor theme. Semantic node/wire colors retain their meaning with separate contrasting tones for light palettes. Native controls inherit the active scheme, and task text inherits the selected appearance font.

Noninteractive macOS validation: palette calculations across all nine themes find lock foreground contrast of at least 8.47:1 against main/pane/selection surfaces; semantic task colors exceed 3:1 against each theme’s canvas/cards/panels. These are token-level checks, not rendered or image-background contrast claims. Syntax and whitespace checks pass. No Sorlo, smoke, or shadow windows launched; live visual behavior and Windows remain unverified. No phase gate advances.


## Chat follows editor themes — 7 December 2026

Chat now uses the selected editor theme for its background, composer, message bubbles, history selection, code blocks, tables, source links, attachment controls, Send button, and review/change dialogs. Success, warning, and error indicators use contrasting light/dark semantic tones; the Stop state has a specific theme-aware rule. Chat inherits the appearance font and native control color scheme. No chat requests, permissions, or persistence behavior changed.

Noninteractive validation: palette checks across all nine editor themes verify text, links, Send foreground/background, and message-bubble contrast; CSS braces and whitespace checks pass. These calculations validate palette tokens, not live rendered states. No app or smoke windows launched; GUI and Windows coverage remain unverified. No phase gate advances.

## Sorlo project website — 9 December 2026

Added a standalone static project showcase in `website/`, based on the selected dark website concept. It uses the canonical app logo/icon and a fresh current-source macOS app capture with a separate profile and sample files, rather than historical/generated app imagery. Content labels Sorlo as in development, Ask Sorlo changes as experimental, and live Folder Tasks automation as future work. The site adds no native app capability or frontend dependency.

GitHub Pages builds publish only `dist/website/` through `.github/workflows/pages.yml`. Relative asset paths support the existing `KennedyASmith/final_project` repository's project URL. Build/preview commands and screenshot provenance are documented in `website/README.md`. Website checks do not establish desktop platform coverage; no application phase gate advances.

The website follow-up promotes AI chat and Task Flows into the hero, navigation, and dedicated sections ahead of general browsing features. A labeled sample conversation shows attachment scope and a source reference; a labeled draft diagram introduces event → AI Conditions → Move file authoring. Copy distinguishes the implemented chat prototype from future task AI execution/background automation. Desktop/mobile website rendering was checked at 1440/390 px with no overflow, broken images, missing anchors, or renderer console errors; feature examples were visually inspected. No app behavior, permissions, or phase gates changed.

The user clarified the primary selling points as Customizability, AI Functionality, and Automation. Website positioning now follows those three pillars, with a dedicated customization section and an illustrative local theme picker alongside Ask Sorlo and Task Flows. The main headline is “Your files. Your way.” Existing app/runtime status remains unchanged; no phase gate advances.

Added a dedicated website User Guide with 32 feature walkthroughs, 49 shortcut-reference rows (Windows/macOS keys and focus context), and local search across eight topic areas. Coverage includes customization, file browsing/operations, Ask Sorlo setup and scope, Task Flow authoring/preview limits, and troubleshooting. Content was audited against current renderer/chat/settings/task handlers rather than treating older README claims as authoritative. Guide layout/search were checked noninteractively at desktop/mobile sizes; no Sorlo smoke windows or new app behavior tests were run. No phase gate advances.
