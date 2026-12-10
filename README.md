# Sorlo

Sorlo is a desktop file manager prototype for Windows and macOS. It works like a familiar file explorer and adds **Ask Sorlo**, an optional assistant that answers questions about the files you choose and links each answer back to its sources.

It is a CPSC 1710 (Yale, Fall 2026) final project. It is a **prototype**: use it for testing, not for everyday file management. "Sorlo" is a working name.

![Sorlo prototype on a synthetic test folder](docs/prototype-win32.png)

## Contents

- [Quick start](#quick-start)
- [What you can do](#what-you-can-do)
- [Ask Sorlo setup](#ask-sorlo-setup)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Project layout](#project-layout)
- [Development checks](#development-checks)
- [Known limits](#known-limits)
- [Discussion: Evaluation](#discussion-evaluation)
- [Further reading](#further-reading)

## Quick start

You need [Node.js](https://nodejs.org/) (which includes `npm`).

```sh
npm install
npm start
```

On first launch, a short setup welcomes you, lets you choose an appearance, and explains how to configure Ask Sorlo. You can skip it, and you can open it again later from **Settings → File editor → Appearance**. Your choices are stored only in this computer's app profile.

Sorlo then opens your home folder. Use the sidebar, the breadcrumbs or the path field to move around.

## What you can do

Open **Chat**, select files and/or folders in the explorer, then click **+** once. Attachments remain available for follow-up questions until removed. Sorlo never implicitly reads the open folder. Ask it to explain, summarize, compare, or reason about the attached content. Enter submits; Shift+Enter inserts a newline. The send button stops an active request.

Open **Settings → Sorlo AI → Chat** and choose a connection:

- **ChatGPT account:** click **Continue with ChatGPT**, sign in in your system browser, and approve plan usage for Sorlo. Eligible accounts can use ChatGPT plan access through OpenAI’s open-source sign-in preview. The model picker loads the models available to that account. Cancel and Sign out are provided; signing out clears local tokens and attempts remote session revocation.
- **OpenAI API:** open your OpenAI account page from Settings, create an API key, and connect it. Choose a GPT model from the picker. `OPENAI_API_KEY` and optional `SORLO_HOSTED_MODEL` remain available for environment configuration.
- **Ollama:** select **Ollama · Local runtime**, start your installed Ollama runtime, then use **Refresh models** to choose an installed model. Sorlo uses `http://127.0.0.1:11434/api/tags` and `/api/chat`; no key or sign-in is required. It does not start Ollama or download models. Choose a local model for on-device processing; cloud-backed models are controlled by your Ollama installation. Missing runtime/models produce setup guidance.
- **Claude API:** open your Claude Platform account page from Settings, create an API key, and connect it. Choose a Claude Sonnet, Opus, or Haiku model. `ANTHROPIC_API_KEY` and optional `SORLO_CLAUDE_MODEL` also work. Claude subscription browser sign-in is not implemented: its documented Platform OAuth requires registered backend infrastructure.

Keys and ChatGPT credentials stay encrypted with OS-backed Electron safeStorage in the main process. Passwords are entered only on provider websites. OAuth uses state, PKCE, nonce, verified ID tokens, a temporary `127.0.0.1` callback listener, and serialized refreshes. The only new runtime dependency is `jose` for standards-based ID-token verification. This prototype currently retains one ChatGPT connection; account eligibility and provider availability are checked by the service.

Sending a message reads the attached items and submits their bounded content to the selected provider immediately, without a confirmation dialog. Attachments and the selected provider define the access you grant; the chat cannot modify files. Context is prepared in the main process and sent using a single-use request token, with cancellation and expiry checks. Hosted API calls use fixed OpenAI/Anthropic endpoints; Ollama calls use the fixed loopback endpoint. ChatGPT uses streaming Responses with `store: false`. OAuth/model discovery contacts the provider during connection and model selection. Provider data handling policies apply. Local paths are excluded from source metadata, but can occur in file text or questions. **Review context** remains an optional inspection of content/read failures after a turn.

The composer gear controls Read permission and whether attached folders include subfolders. Disabling Read cancels the current request and prepares future messages without file context; conversation history may still contain prior file information. Create, Edit, Move/Rename, and Delete are opt-in and require approval of each proposed change. With no attachments, Sorlo can converse normally but cannot inspect files. Responses link cited source files. **Review context** shows the locally gathered excerpts and lets you choose files for subsequent turns.

Context reads up to 300 files, with at most 8,000 characters per file and 48,000 characters overall. Unsupported, missing, and unreadable files are reported locally; omitted or truncated context is disclosed to the model. Symlinks are skipped. Answers include at most twelve prior messages, with up to 6,000 characters per message. Local chat-history saving is optional in Settings.

On macOS, `npm start` builds the existing PDFKit/Vision text extractor when missing or outdated, using Apple Command Line Tools. You can also build it explicitly with `npm run build:ask-sorlo-mac`. This enables PDF text extraction and image OCR without a separate helper setup. On Windows, configure the absolute executable paths `SORLO_PDFTOTEXT`, `SORLO_PDFTOPPM`, and `SORLO_TESSERACT` for optional helpers. No file changes or task AI execution are enabled by this chat integration.

**Browse**
- Use tabs and split panes. Each tab keeps its own history, selection and scroll position. Drag tabs to reorder them or move them between panes, and reopen tabs you closed.
- Navigate with Back, Forward and Up, breadcrumbs (each with a searchable contents menu), an editable path field, GoTo with recent folders, and the drives and volumes in the sidebar, with storage meters.
- Choose large icons, medium icons, a comfortable list or a compact list. Thumbnails appear for images and videos.
- Star files and folders to add them to **Sorlo Favorites** in the sidebar.

**Find**
- Filter the open folder by name.
- Search the open folder and its subfolders by name. Optionally, also search inside supported text files. Search runs on your computer and tells you when results are incomplete.

**Inspect**
- Open the details pane for read-only previews of images, PDFs (first page), DOCX/RTF text and PPTX slide text.
- In **Notes & Summary**, keep notes and generate a summary of one file with a local model.

**Change files** (each action refuses name collisions and never overwrites silently)
- New Folder, Rename (`F2`), and Copy/Paste within Sorlo, including between panes.
- Drag to move items into a folder, a sidebar location or a tab.
- Move to Trash (Recycle Bin on Windows), one item at a time, after you confirm.

### Folder Tasks: manual previews

Click **Tasks** in a folder or right-click a folder and choose **Add Task…**. Its task pane shows all of that folder's flows together on one canvas. Fresh folders and **New flow** start empty. Use the **Node toolbox** beneath the pane to add nodes from the **Starting events**, **Conditions**, **Actions**, **Logic**, **Variables**, and **Data** icon tabs. Search across types, use Left/Right or Home/End to navigate tabs, or collapse the toolbox from the canvas toolbar. Select a flow or node to edit it in the shared inspector; switching between flows preserves unsaved edits. Right-click a node for **Edit node** or **Delete node** (also available with Shift+F10 or the Menu key). Right-click a condition row to edit or delete that condition. Deleting removes incident connections and keeps the other nodes; save the flow to persist the change.

Use the small **+** on a node's output edge to highlight the bottom toolbox, then choose an action to add it to that branch. The toolbox identifies the source node and condition/loop output; **Cancel branch** or Escape clears the target. Incompatible node types are disabled until you cancel. You can also connect an existing unconnected node from the toolbox. The **Conditions** node contains its own rows. Click **Add condition**, edit the file extensions or choose **Otherwise** in the inspector, then click that row (or its edge +) to select its next action. Conditions can be saved before actions are connected. Connections retain their row identity when conditions are edited or reordered; Otherwise is evaluated after matching conditions. Starting events have no incoming connection and Keep in place is terminal. Drag empty grid space to pan the camera, or middle-drag anywhere on the canvas. Focus the grid and use arrow keys to pan (Shift moves faster); Home or **Fit** restores the full view. Drag node headers to arrange nodes and use Alt+Arrow keys for keyboard positioning. Panning remains available when the graph fits entirely on screen, and editing retains your camera position. **Steps** provides a labeled list of nodes across flows. Manual arrangement is session-only; saved graphs are automatically laid out on reopening.

Choose up to 100 direct sample files, then **Run preview** to inspect source/destination paths, collisions, and errors. The preview reads metadata only and never executes proposals. It currently evaluates the starting event → file-type router → independent ordered actions shape, with first matching extension rule winning. Custom chains and connections can be saved and edited; unsupported layouts are explicitly rejected by preview before files are inspected.

The **Data** tab contains **AI Response**. Add it, enter a custom prompt in its inspector, then select that source under a Rename action's **Filename input**. The response node's output **+** can also bind an existing Rename or add a new Rename action. Dotted data connections target the filename input separately from the flow's execution connections. The binding specifies a new base name while keeping the original file extension. Prompts and bindings save as paused drafts. Ask Sorlo generation is not connected yet: no AI is called, no file content is read for these prompts, and AI-bound rename previews are explicitly blocked. Deleting a source leaves its filename inputs visibly disconnected.

**Save flow** saves only the selected flow locally in `folder-tasks.json` under Electron's per-user application-data directory. Closing or changing folders protects unsaved changes across all open flows. Revision checks reject concurrent stale edits in windows sharing the backend; the store is not a cross-process transaction journal. Linked paths are unsupported. Event settings are drafts: no watcher, scheduler, startup registration, AI node runtime, or live execution is enabled. See [the feature plan](docs/FOLDER_TASKS_PLAN.md) for safety prerequisites.

Do not launch smoke/shadow test windows automatically after changes. When explicitly requested, run `env -u ELECTRON_RUN_AS_NODE npm run smoke:tasks` on macOS/Linux, or `npm run smoke:tasks` on Windows, for the disposable-fixture integration check. The task fixtures and Electron smoke have passed on macOS only.

### Explorer

- Read-only navigation with Back, Forward, Up, editable path, common locations, and mounted drive locations. Windows drive discovery runs a fixed, read-only `Get-PSDrive` command in a background PowerShell process; it does not pass user input to the command. The Home view loads first, then drives appear. Discovery runs again when the window regains focus or Refresh is used. macOS discovery reads `/Volumes` and remains untested.
- The two-tier navigation frame separates location from action: compact breadcrumbs and path entry stay above a grouped folder command bar. New Folder, Copy, Paste, Rename, Sort, View, Refresh, and details-pane controls reuse the same safe backend paths and selection state as the menus. New Folder requires an explicit name and refuses collisions; Trash requires confirmation; extraction remains unavailable.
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
- Right-click a file or folder for Open, Open in New Tab for folders, Show File Details, Copy Path, Reveal in File Explorer/Finder, and Add Task. The menu is keyboard accessible with Shift+F10 or the Menu key. Add Task opens the folder task editor for paused drafts and read-only previews; it does not start automation or change files.
- The item menu starts with a focused action search. It filters the available commands by name; Down Arrow moves into matching actions, Enter runs the first match, and Escape closes the menu.
- Explorer-style selection: click selects one item, Ctrl/Cmd-click toggles, Shift-click selects a range, Ctrl/Cmd+A selects the visible filtered list, Shift+Arrow extends the selection, and Escape or clicking empty canvas clears it.
- Drag selected items onto a folder row or sidebar location to move them. A compact icon-and-name box appears immediately beside the pointer and follows it without positional animation; grouped moves include a count badge. The backend preflights the entire selection, refuses name collisions, refuses moving a folder inside itself, copies first, and removes sources only after each copy succeeds. No silent overwrite path is exposed.
- Streamed directory listing with 160-entry chunks and at most 16 concurrent metadata reads per chunk. The renderer keeps a virtual list, so it creates DOM rows only near the viewport.
- Current-folder filename filtering, sorting, selection details, empty/error states, refresh, and file opening through the OS default association.
- Best-effort live refresh: a watcher marks the current folder dirty and the app rescans it. Watch failures are reported. Watch notifications are not treated as a complete change log.
- The right pane contains AskSorlo Chat, Notes & Summary, and File Details. Notes and built-in summaries remain local.
- Electron renderer isolation (`sandbox`, `contextIsolation`, no Node integration), a small preload API, and a restrictive content security policy. Filesystem changes use explicit backend operations and confirmation where required.

## Ask Sorlo setup

Connect chat through **Settings → Sorlo AI → Chat** using the provider instructions above. Onboarding introduces these controls without changing existing provider or permission settings. Read-only messages send directly; file changes still require preview approval.

For **Notes → Generate local summary**, set an installed Ollama model in **Settings → Sorlo AI → Local summaries** or set `SORLO_LOCAL_MODEL` before launch. This summary uses at most 6,000 UTF-8 bytes of extracted evidence and checks for local weights. It falls back to a quick preview when unavailable.

## Keyboard shortcuts

`Ctrl` on Windows, `Cmd` on macOS.

| Action | Shortcut |
|---|---|
| Focus path field / name filter | `Ctrl/Cmd+L` / `Ctrl/Cmd+F` |
| GoTo | `Ctrl+G` (Windows), `Cmd+Shift+G` (macOS) |
| Back, Forward, Up | `Alt+Left/Right/Up` (Windows), `Cmd+[` / `Cmd+]` / `Cmd+Up` (macOS) |
| Duplicate / search / reopen tab | `Ctrl/Cmd+Shift+D` / `F` / `T` |
| Close tab | `Ctrl/Cmd+W` |
| Move tab | `Ctrl/Cmd+Shift+Page Up/Page Down` |
| Copy / paste items | `Ctrl/Cmd+C` / `Ctrl/Cmd+V` |
| Select all / rename | `Ctrl/Cmd+A` / `F2` |
| Context menu | `Shift+F10` or the Menu key |

## Project layout

```text
app/
  main.js                 Electron main process and IPC handlers
  preload.js, api.d.ts    The small, typed API the renderer is allowed to call
  file-service.js         Filesystem operations (list, search, move, copy, rename, trash)
  preview-service.js      Built-in file previews
  favorites-service.js    Favorites storage
  renderer.js, index.html Explorer UI
  onboarding.js/.css      First-run setup
  ask-sorlo-*.js          Ask Sorlo search, models, IPC and chat UI
  ask-sorlo-apple-text.swift  Optional macOS PDF/OCR helper
test/                     Unit tests (node --test)
scripts/                  Electron smoke tests on disposable fixtures
docs/                     Architecture research, handoffs, interview notes
design/                   Design brief, reviews, name and logo studies
PROJECT_PLAN.md           Roadmap, stage gates and progress log
```

The renderer runs sandboxed with context isolation and no Node access. All filesystem access goes through `preload.js` to the main process.

## Development checks

```sh
npm run check            # syntax check of app sources
npm test                 # unit tests
npm run smoke            # explorer smoke test in Electron
npm run smoke:panes      # split-pane smoke test
npm run smoke:ask-sorlo  # Ask Sorlo smoke test
npm audit --audit-level=high
```

`npm run smoke` launches Electron against disposable local fixtures; checks navigation, breadcrumb contents selection, GoTo prefix completion and recent folders, tab duplicate/search/reopen and context actions, background Copy Path and Layout choices, pane resizing, filtering, multi-selection, blank-canvas deselection, the file context menu and task preview, clipboard path copying, keyboard menu access, pointer-locked drag feedback and destination cues, 500 ms drag-hover tab opening, drop-to-tab moves, folder-to-tab creation, existing-tab reordering, grouped drag move, and details. It also verifies selection and scroll through refresh and a live change in a 5,000-item virtualized folder, and writes a platform-named screenshot of a **synthetic 16-item folder** to `docs/`. These checks were run on **Windows only** as of 1 November 2026. Run them on macOS and complete the stage gates in [PROJECT_PLAN.md](PROJECT_PLAN.md) before claiming parity or advancing phases.

The **Logic** tab adds **For each file** and **Repeat** nodes with editable limits and separate **Each file / Each repetition** and **After loop** outputs. The **Variables** tab provides file count, folder name/path, file name/stem/extension/path. Variable outputs can connect to Rename's Filename input, like AI Response outputs. These settings and connections save as drafts; loop execution and variable resolution are not connected to previews yet.

Rename data inputs include a **Text harness** selector: **Clean words** (letters, numbers, spaces), **Letters and numbers only**, **Hyphenated name**, or **Underscored name**. The default removes punctuation and symbols while retaining Unicode letters. **Try sample text** previews formatting locally without invoking AI or touching files. The harness applies to the name stem; the original extension remains separate. Empty, reserved device names, or results over 100 characters / 180 UTF-8 bytes are rejected. This configuration saves with the input; live AI/variable resolution remains pending.

Drag a node's output **+** to another node's input port to connect existing nodes. AI Response and Variable outputs connect to the amber **Filename** input on Rename; regular flow outputs connect to flow inputs. Condition-row and loop outputs retain their selected outcome. A temporary wire and highlighted compatible inputs guide the drop. Invalid, duplicate, cross-flow, or cyclic connections are rejected; dropping on empty grid or pressing Escape cancels. Clicking **+** still targets the bottom toolbox. Data reconnection preserves the receiving input's text harness. Connections save with the flow; this does not enable AI generation or live execution.

Each **AI Response** has independent **Read** and **Write** permissions in its settings. **Actions → AI Action** adds a flow node with custom instructions and the same permission controls. Both default off and save per node. Read scopes future file access to the task folder; Write allows proposed file changes, with preview and confirmation still required before execution. These are draft settings: toggling permissions does not access files, grant operating-system permissions, or connect AI execution.

The Flow / Steps and canvas controls float over the grid without a toolbar background or border. Pinch the Mac trackpad over the grid to zoom around the gesture position. Ctrl+wheel uses the same canvas zoom path; ordinary scrolling retains its normal behavior. The existing zoom limits, zoom buttons, and Fit remain available. Physical Mac gesture behavior has not yet been visually verified.

Use the back arrow beside the task title to return to file view, or choose a location/favorite in the left sidebar. Unsaved task changes still offer Keep editing / Discard changes; choosing a sidebar destination navigates only after leaving the task pane.

**File Added** has separate **Added file** and **Folder** outputs; Folder is the containing folder. Both support edge + insertion and dragging to existing inputs. File Changed has the same pair. Other events expose folder context. Nodes and toolbox items show accepted inputs: **For each file** accepts folders, its body emits files, and After loop emits the folder; **Conditions**, **Copy**, **Move**, and **Rename** accept files. Repeat and AI Action can receive either and preserve the incoming type. Incompatible branch choices are disabled, invalid wire drops are rejected, and saved graphs are validated against the same type rules. Older unnamed event connections retain their legacy sample-file context. These contracts do not enable event, loop, or AI execution.

AI text harnesses have an editable **Attempt limit** (1–100, default 3). Each generated response is one attempt, including the first. A passing result ends the step; exhausting the limit fails without a fallback filename. This setting saves per receiving input and is preserved when reconnecting its source. A shared bounded resolver is implemented for future AI integration, while live generation remains unconnected.

Drag enabled toolbox cards onto the task grid to add nodes at the drop position. A temporary outline marks placement. A drop within another flow's section targets that flow; when an output branch is selected, drops stay scoped to its owning flow and connect the new node. Existing arrangements and camera zoom are retained. Disabled cards and drops outside the grid do not add nodes. Placement, like other manual node arrangement, remains session-only.

**Move file** accepts a File input and a separate **Destination Folder** input. Connect a folder output to the lower destination port to choose where the file goes; the ordinary file input still identifies what moves. A File Added event can supply both connections to the same Move node. Starting from a folder's + also adds/connects Move through its destination input. Connecting a folder clears the literal destination path; settings show the source and offer Disconnect folder input. Folder-input resolution remains pending, so these connected flows save as drafts without executing moves.

**Copy file** exposes separate **Original file** and **Copied file** outputs. Each has its own + and draggable port, and both provide a File value. The original branch refers to the source; the copied branch refers to the new destination file. Output identities save with the connections. Branch execution against these distinct file identities is not connected to previews yet.

**Conditions → AI Conditions** accepts a File and stores a categorization prompt plus up to 20 named categories. Start with no categories, then add labels such as McDonalds, Taco Bell, and Unknown. Each category appears as a file-output row with + and drag-to-connect controls. Renaming a label preserves its branch; deleting it removes only that category's outgoing connections. The categorization harness supplies an explicit category-ID enum, accepts only configured IDs/labels, retries invalid responses up to the editable attempt limit, and fails on exhaustion. Unknown must be explicitly configured and returned; it is not a failure fallback. Read/Write permissions remain per node. The bounded resolver is tested with fake responses; live Ask Sorlo generation and category execution are not connected yet.

Open **Settings** from the bottom-left sidebar gear, or use **Cmd+,** on macOS / **Ctrl+,** on Windows. Search across categorized preferences for file layout/sorting, assistant width/default tab, previews/thumbnails, local chat history/automatic summaries, file context defaults, and the default task AI attempt limit. Changes save locally and propagate to other open panes; reset applies only to the selected section. Existing AI nodes keep their own attempt limits and permissions. Chat context controls remain beside the composer; model and encrypted API-key configuration live under Sorlo AI → Chat.

The chat composer gear controls Read and the separate Create, Edit, Move/Rename, and Delete permissions. All change permissions default off. File access is scoped to unlocked attachments, and each proposed change needs approval.

Chat attachments support mixed file/folder selections. Folder chips are labeled, and **Include subfolders** controls whether their nested folders are scanned. Explicit attachments search only the selected file paths and folder roots; the current explorer folder is not implicitly added. Overlapping selections are deduplicated, links are skipped, unreadable roots are reported, and the existing read/search limits remain.

The smoke tests create disposable folders and never touch your real files. `npm run smoke` writes a screenshot of a synthetic folder to `docs/`.

## Known limits

- **Platform testing is uneven.** The explorer smoke tests were run on Windows. The newer features (setup, subfolder search, Move to Trash, local summaries, Ask Sorlo) were tested on macOS. Neither platform has been fully verified.
- No restore from Trash inside Sorlo, no undo, and no operation queue. Drag-move handles up to 500 items and cannot be canceled.
- Archives can be opened with the default app but not created or extracted. "Open With" works only on Windows.
- Previews are partial: no PDF page navigation, and Office formatting is simplified.
- File watching uses `fs.watch`, so some network or removable drives may need a manual Refresh.
- No signed installer, macOS App Sandbox support, screen-reader audit or performance check yet. Electron is used for this prototype; the final choice between Tauri and Electron is still open (see [PROJECT_PLAN.md](PROJECT_PLAN.md)).

## Discussion: Evaluation

Overall, we consider Sorlo a successful proof of concept for integrating artificial intelligence into traditional file management. The resulting application demonstrates that AI can serve as a complementary tool within an existing file management workflow rather than requiring users to interact with a separate platform or fundamentally change how they navigate and organize their files.

One of the project's greatest strengths is the integration of AI capabilities while maintaining the familiarity of a conventional file explorer. Ask Sorlo allows users to interact with the contents of their files through natural language, extending file management beyond simply locating and organizing documents to understanding and extracting information from them. The ability to select specific files and folders, reference source documents, and choose between local and cloud-based AI models also gives users greater control over their interactions with AI.

Another important outcome was the development of Sorlo Taskflow. Although its execution capabilities remain limited, the visual workflow editor demonstrates the potential for combining deterministic rules with AI-driven decision-making. This approach could make file organization more efficient and personalized while allowing users to retain control over automated actions.

Ultimately, we believe that Sorlo's greatest achievement is demonstrating the feasibility of an AI-supported file management environment that prioritizes user control, transparency, and familiarity. Although the project has not realized the full extent of its original vision, it establishes a strong foundation for future development and illustrates how AI can be integrated into everyday computing workflows in a practical and purposeful manner.

## Further reading

- [PROJECT_PLAN.md](PROJECT_PLAN.md): product direction, milestones and AI boundaries
- [docs/ARCHITECTURE_RESEARCH.md](docs/ARCHITECTURE_RESEARCH.md): framework research
- [docs/BUILT_IN_PREVIEW_HANDOFF.md](docs/BUILT_IN_PREVIEW_HANDOFF.md): preview limits
- [docs/SORLO_FAVORITES_HANDOVER.md](docs/SORLO_FAVORITES_HANDOVER.md): favorites design
- [design/DESIGN_BRIEF.md](design/DESIGN_BRIEF.md): visual direction
