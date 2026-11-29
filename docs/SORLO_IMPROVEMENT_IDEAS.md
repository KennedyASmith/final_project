# Sorlo improvement ideas

This document captures product ideas for Sorlo. These are proposals for exploration, not committed scope or evidence that a project stage is complete. File safety, accessibility, privacy, and Windows/macOS parity remain requirements for anything adopted into the product plan.

## Corrections and confirmed direction — 16 November 2026

1. Put a star control directly beside every file and folder row. Do not use a “starred only” checkbox in the top filter bar. Show starred references in a Sorlo-specific Favorites section in the left sidebar immediately below “This Computer”; this is Sorlo metadata and does not change native macOS or Windows favorites.
2. Folder Tree must be a visible flow-chart view, not merely an indented file list. The selected folder is the stem/root and its folders and files branch outward. Expanding a folder reveals the next branch on demand.
3. Replace the permanently visible From Date and To Date fields with one “Filter by date” dropdown containing those two fields.
4. Remove “Words inside files” from the filter panel. Put a content-search scope button at the right side of the main “Search this folder” field so the same field can switch between filename and supported local file-content search.

## 1. More views and richer filters

Sorlo should offer more ways to view a folder. In addition to the existing list and icon layouts, provide a flow-chart tree view in which the opened folder is a clearly drawn stem/root and its nested folders and files appear as connected branches. Expanding a folder reveals the next branch on demand so a large directory does not have to be scanned in full before it becomes usable.

Filtering should support combinations of:

- A date or date range selected from one “Filter by date” dropdown containing From Date and To Date fields.
- Keywords in a file or folder name.
- Keywords inside supported file contents.
- File type, size, and other useful metadata where available.

Name and metadata filtering can operate directly on filesystem results. Searching within file contents is a separate capability selected with a scope button inside the main “Search this folder” control, not a second field in the filter panel. It requires explicit folder scope, supported-format text extraction, indexing or bounded live scanning, permission handling, and clear local-versus-cloud processing disclosure. Sorlo should not imply that it searched file contents when it only searched filenames.

### Questions to resolve

- Which date should a date filter target: created, modified, last opened, or a user-selectable choice?
- Should the tree include files by default, or begin with folders only and offer a “show files” control?
- Should content search be limited to explicitly indexed folders, or should Sorlo also offer a slower one-time search of the current folder?

## 2. Notes and summaries in AskSorlo

The AskSorlo assistant should let the user attach a personal note to a file or folder. If the user has not written a note, Sorlo may offer an AI-generated summary of the item or folder.

The experience should keep user notes and AI summaries visibly distinct. An AI summary should not be created silently: before reading file contents, Sorlo should show the scope, supported files, processing location, and whether any content will be sent to a cloud provider. The user should be able to generate, refresh, remove, or decline a summary. A folder summary should cite the files that support it and report skipped or inaccessible items.

Notes should remain useful even when AI is disabled. The storage design must account for files being renamed, moved, deleted, restored, or opened from removable and network volumes.

### Questions to resolve

- Should notes live only in Sorlo’s private database, in sidecar files beside the item, or optionally in filesystem metadata/tags?
- Should summary generation be manual, automatic after opt-in, or configurable per folder?
- When both exist, should the personal note appear above the AI summary or in separate tabs?

## 3. Persistent search and a unified clear action

After a search is entered, keep the search active when the user navigates Back or Up. The query should remain active until the user explicitly clears it.

Sorlo should provide a clear, easy-to-find reset control that removes both the search query and active filters. Active constraints should also be visible as removable chips or another accessible summary so the user can tell why an item is or is not shown. Clearing should apply to the current search/filter state without changing the folder or deleting search history.

The search field includes a button on its right that switches between searching names and searching words inside supported local files. Content search must not appear as a separate filter-panel field.

### Questions to resolve

- Is search state scoped to each tab, each pane, or the entire Sorlo window? Per-tab state is the current recommendation because it avoids unexpectedly changing unrelated folders.
- Should Back restore the exact search and filter state from each history entry, or carry the newest query across every visited folder?
- Should the reset control clear everything at once, while each chip can still be removed individually?

## 4. “Least interacted with” and recent-use ordering

Add a view or sort option that can surface files and folders with the least recent interaction. Also offer the inverse: a list ordered by the most recent use or entry time. This can help users rediscover neglected items or return to current work.

The interface should name the underlying signal precisely. “Last opened,” “last modified,” “last viewed in Sorlo,” and “last entered” are different events. Operating systems and filesystems do not always provide reliable last-access timestamps, and reading a file can itself affect that timestamp. A dependable first version could use Sorlo’s own local interaction history, labeled “Last viewed in Sorlo,” without claiming to represent activity in other applications.

Interaction history should be stored locally, be clearable, and have a privacy control to disable it. Missing history should appear as “Not recorded,” not as an invented date.

## 5. Favorites

Place a star icon beside every file and folder row so favoriting is always directly available. Do not put a “starred only” checkbox in the top filter bar. Starred items appear as references in a makeshift **Sorlo Favorites** section in the left sidebar immediately below “This Computer.” This section belongs only to Sorlo and does not add or modify favorites in Finder, Windows File Explorer, or the operating system.

Favorites are references, not copied files. Sorlo should detect when a favorite is moved, renamed, deleted, unavailable, or on a disconnected volume. Broken favorites should offer safe options to locate the item again or remove the reference. Favoriting must never change or upload the underlying file.

### Questions to resolve

- Should Favorites be a flat list, user-organized groups, or both?
- Keep Quick access and Sorlo Favorites separate; Favorites sits below “This Computer.”
- Show both favorite files and folders in the Sorlo Favorites sidebar section.

## 6. Storage cleanup recommendations

When a user selects a storage volume, offer a “Review unused files” experience inspired by macOS storage management. Show candidate files in descending size order and include a reliable usage signal when one is available, such as last viewed in Sorlo, last modified, or an OS-provided date clearly labeled with its limitations.

This must be a review workflow, not a one-click destructive cleanup. Sorlo should:

- Scan only the selected and permitted locations.
- Explain why each item is suggested.
- Exclude system-critical and application-managed locations unless the platform provides a safe, supported mechanism.
- Let users preview and individually select candidates.
- Never silently delete, move, or overwrite anything.
- Use Trash/Recycle Bin where supported and show an operation summary and recovery options.
- Handle packages, symlinks, aliases, cloud placeholders, duplicates, removable drives, and denied folders explicitly.

“Clear unused files” may imply automatic deletion, so “Review unused files” or “Free up space” is safer user-facing language.

### Questions to resolve

- Should the first version scan only user-selected folders, the user’s home folders, or an entire selected volume?
- What should qualify as unused: a chosen time threshold, Sorlo interaction history, modification time, or a combination?
- Should applications, caches, downloads, duplicates, and large files be separate recommendation categories?

## 7. Button tooltips

Every icon-only button should show a tooltip on hover and keyboard focus. The tooltip should state the action in plain language and include the keyboard shortcut when useful—for example, “Refresh (⌘R)” or its Windows equivalent.

Tooltips should not replace accessible names. Controls still need screen-reader labels, visible focus, adequate target sizes, and consistent disabled-state explanations. The delay and placement should avoid covering the item the user is working with.

## 8. Split view

Add a clear toolbar or layout button for entering and leaving split view. Split view should display two folder or file contexts side by side so users can compare locations and, after safe transfer behavior is complete, move or copy items between them.

Each pane should have independent tabs, navigation history, search/filter state, selection, and focus. Sorlo must always make the active pane obvious so commands cannot accidentally target the wrong location. Keyboard navigation, divider resizing, minimum widths, drag-and-drop feedback, collision handling, and restoration of the layout across sessions all need explicit behavior.

The current prototype already contains an early two-pane implementation, but cross-pane operations, accessibility, recovery, and macOS behavior are not complete. This proposal should guide refinement rather than imply that split view is finished.

### Questions to resolve

- Should split view always be side by side, or also support a stacked layout for smaller screens?
- When split view opens, should the second pane duplicate the current location, restore its previous location, or open Home?
- Should a previewed file occupy a pane, or should file preview remain in a separate details/preview panel?

## 9. Built-in file preview

A built-in preview is possible and fits Sorlo’s read-only explorer goals. It can display common formats without opening macOS Preview, QuickTime Player, or another external application. A staged implementation could support:

- Images, plain text, source code, and basic metadata first.
- PDF and common audio/video formats after evaluating secure, cross-platform rendering.
- Additional document formats only when reliable preview adapters are available.

Preview should be read-only, bounded by file-size and resource limits, and isolated from untrusted active content. Unsupported or risky formats should show metadata and an explicit “Open with default app” action rather than attempting an unsafe render. Media preview should include accessible playback controls, captions when present, and a clear loading/error state.

Native preview services may still be useful behind platform adapters, but Sorlo should provide a consistent in-app experience and disclose when a platform component is doing the rendering. Preview support must be validated separately on Windows and macOS.

### Questions to resolve

- Which formats are essential for the first preview release?
- Should preview appear in the existing right-side details pane, a full-page view, or both?
- Should media start only after the user presses Play? Manual playback is the current recommendation.

## Suggested product grouping

These ideas can be grouped into four workstreams:

1. **Find and organize:** richer filters, persistent search, recent/least-used ordering, and Favorites.
2. **Inspect and understand:** tree view, built-in preview, notes, and optional AI summaries.
3. **Work across locations:** refined split view and safe cross-pane workflows.
4. **Maintain storage:** permission-scoped analysis and reviewable cleanup recommendations.

Implementation should continue to follow Sorlo’s stage gates. In particular, content search, AI summaries, and cleanup recommendations should not delay or bypass the reliability work required for the core explorer.
