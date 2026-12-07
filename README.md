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
- [Further reading](#further-reading)

## Quick start

You need [Node.js](https://nodejs.org/) (which includes `npm`).

```sh
npm install
npm start
```

On first launch, a short setup asks how you plan to use Sorlo, lets you choose an appearance, and asks whether to turn on Ask Sorlo. You can skip it, and you can open it again later from **Display**. Your choices are stored only in this computer's app profile.

Sorlo then opens your home folder. Use the sidebar, the breadcrumbs or the path field to move around.

## What you can do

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

## Ask Sorlo setup

Open **Chat** in the right pane. Choose **Use current folder**, or select files and choose **Attach selection**. Before Sorlo answers, **Review files** shows the excerpts it found and lets you pick which to use. Chats are kept for 30 days of inactivity unless you save them.

Filename and content search work without any model. Answers need one of the following, set as environment variables **before** you run `npm start`:

| Option | What to set | Notes |
|---|---|---|
| Local model (recommended) | `SORLO_LOCAL_MODEL` = an installed [Ollama](https://ollama.com/) model tag, e.g. `gemma3:1b` | Runs on your computer. Run [Ollama in local-only mode](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). Also powers file summaries in Notes & Summary. |
| Hosted model | `OPENAI_API_KEY` and `SORLO_HOSTED_MODEL` | Before anything is sent, Sorlo shows you the question, the filenames and the excerpts and asks for permission. **Clear hosted permission** revokes it. |

Example (macOS/Linux):

```sh
SORLO_LOCAL_MODEL=gemma3:1b npm start
```

Do not put an API key in a file or commit it. Set it in your shell for that session only.

**Optional PDF text and OCR**
- macOS: install Apple Command Line Tools, then run `npm run build:ask-sorlo-mac`.
- Windows: set `SORLO_PDFTOTEXT`, `SORLO_PDFTOPPM` and `SORLO_TESSERACT` to the full paths of those programs.

Files Sorlo cannot read appear under **Unchecked Files**. Each Ask Sorlo search checks up to 300 files.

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

The smoke tests create disposable folders and never touch your real files. `npm run smoke` writes a screenshot of a synthetic folder to `docs/`.

## Known limits

- **Platform testing is uneven.** The explorer smoke tests were run on Windows. The newer features (setup, subfolder search, Move to Trash, local summaries, Ask Sorlo) were tested on macOS. Neither platform has been fully verified.
- No restore from Trash inside Sorlo, no undo, and no operation queue. Drag-move handles up to 500 items and cannot be canceled.
- Archives can be opened with the default app but not created or extracted. "Open With" works only on Windows.
- Previews are partial: no PDF page navigation, and Office formatting is simplified.
- File watching uses `fs.watch`, so some network or removable drives may need a manual Refresh.
- No signed installer, macOS App Sandbox support, screen-reader audit or performance check yet. Electron is used for this prototype; the final choice between Tauri and Electron is still open (see [PROJECT_PLAN.md](PROJECT_PLAN.md)).

## Further reading

- [PROJECT_PLAN.md](PROJECT_PLAN.md): product direction, milestones and AI boundaries
- [docs/ARCHITECTURE_RESEARCH.md](docs/ARCHITECTURE_RESEARCH.md): framework research
- [docs/BUILT_IN_PREVIEW_HANDOFF.md](docs/BUILT_IN_PREVIEW_HANDOFF.md): preview limits
- [docs/SORLO_FAVORITES_HANDOVER.md](docs/SORLO_FAVORITES_HANDOVER.md): favorites design
- [design/DESIGN_BRIEF.md](design/DESIGN_BRIEF.md): visual direction
