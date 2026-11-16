# Design concept review

Reviewed against [the design brief](DESIGN_BRIEF.md) and [the project plan](../PROJECT_PLAN.md) on 31 October 2026. These are observations about static exploration images, not validated interaction or platform behavior.

## Available concepts

| Concept | Direction | Assessment |
| --- | --- | --- |
| [Morrow editorial](concepts/morrow-editorial.png) | Warm editorial workspace | Strong visual identity; revise navigation hierarchy, list density, focus states, and AI emphasis before prototyping. |
| [Morrow night](concepts/morrow-night.png) | Dark precision utility | More practical list density and a visible Up action; refine scope labels, command semantics, and feature promises. |

The two images show folder detail views in light and dark themes. A gallery-of-places concept is not yet available. These static images cannot establish behavior at text scaling, on macOS, or with keyboard and screen reader input.

## Morrow editorial: findings

### Keep and develop

- **Distinct identity.** The warm neutral surfaces, deep green ink, restrained olive accents, serif wordmark, and quiet file canvas read as their own product. They preserve a familiar sidebar, breadcrumb, sortable list, and details pane without copying Explorer chrome or Finder's sidebar treatment.
- **Useful information hierarchy.** Filenames lead each row; modified date, kind, and size are scannable. A PDF preview with metadata beside the list supports inspection without opening another app.
- **Clear selection context.** The selected PDF appears in both the row and details pane. Carry this connection into the prototype with a stronger selected state and a separate keyboard focus indicator.

### Change before a prototype

1. **Correct the current-location cue.** The breadcrumb says `Home > Projects > Atlas > Research`, while `Home` is highlighted in the sidebar. Reserve sidebar selection for the actual active location, or use a separate, unselected Home shortcut when browsing a descendant folder. Show the active volume or root when it matters for mounted and network locations.
2. **Add the navigation controls required by the plan.** The image shows Back and Forward, but not Up, tabs, or an obvious way to edit or paste a path. Prototype a compact tab strip, Up action, and breadcrumb that becomes an editable path field, including long and Unicode paths. Do not rely on the Home icon alone to communicate parent navigation.
3. **Make the file list more efficient.** Rows are approximately 70 px tall and the fixed preview takes about a quarter of the window, leaving only eight visible entries at this large window size. Test a denser details mode with scalable row height, optional preview pane, resizable columns, and ellipsis/tooltips for long names. Keep the generous spacing as an optional comfortable mode if it tests well.
4. **Differentiate selection and focus.** The selected row is a pale, low-contrast band; no keyboard focus ring is visible. Specify distinct treatments for selected, focused, hovered, and inactive-window states that remain legible in high contrast and dark mode. Check text and non-text contrast in the rendered UI, including the muted metadata, dividers, and sidebar selection.
5. **Lower the priority of AI.** The dark `Explore with AI` button is the strongest action in the view even though AI follows reliable file management in the project sequence. Remove it from the first-release explorer concept. Later, surface AI contextually after the user opts into a folder scope, with scope and processing location visible.
6. **Clarify primary file actions.** The small slider icon near search is ambiguous, and the screen offers no visible route to view switching, sorting beyond Name, hidden files, or file operations. Add a compact, labeled or well-tooltipped command area and context menu model. Keep destructive actions behind confirmation and show OS-confirmed progress and result states in later flows.
7. **Constrain the details pane.** The large preview and metadata work for one PDF, but the pane needs empty, loading, unsupported, error, and multi-selection states. Make it collapsible and resizable so narrow windows and scaled text preserve a usable file list. Treat the `Tags` control as a later feature unless tag persistence and platform semantics are defined.
8. **Avoid image-specific assumptions.** The illustration uses attractive document thumbnails and olive folder glyphs. Define an original icon family with consistent stroke and fill, and fallbacks for unknown types, missing previews, and large folders. Verify that type is still identifiable without color or thumbnails.

## Cross-platform and accessibility prototype checks

- Use the same visual tokens on Windows and macOS, while the native adapter supplies menu placement, shortcuts, default app opening, Trash/Recycle Bin behavior, title-bar controls, and permission prompts. The static image does not settle title-bar or traffic-light placement.
- Walk the entire screen using only a keyboard: tabs, history, Up, path entry, sidebar, list/grid, sort, selection, preview, and context menu. Provide visible focus, predictable tab order, and accessible names for icons. Confirm screen-reader announcements for location, sort direction, row metadata, selection count, and operation status.
- Test at narrow widths, 200% text scaling, light/dark and high-contrast themes, long filenames, Unicode paths, empty and denied folders, disconnected volumes, and large lists. Preserve row and column readability before relying on visual polish.
- Prototype file operation states on real fixtures before approving related UI: collision choices, partial failure, permission denial, progress/cancel, and recovery. A polished dialog cannot substitute for verified filesystem semantics.

## Morrow night: findings

### Keep and develop

- **Useful density.** The list fits around fourteen entries in the same large canvas, while keeping names and metadata distinct. This is closer to a workable default details view. The orange selection edge gives a recognizable accent that is separate from common Explorer and Finder treatments.
- **Clearer navigation and surfaces.** Back, Forward, and Up are all visible. The dark file canvas and preview pane feel related without imitating an operating-system window. The sidebar groups locations more explicitly than the editorial image.
- **Selection and preview linkage.** The selected image has a row treatment and matching preview with properties. Preserve that linkage while designing states for files without previews and for multiple selection.

### Change before a prototype

1. **Fix location state.** The path is `Drives > Studio > Projects > Aurora`, while Home remains highlighted in the sidebar. The active folder or enclosing location needs a truthful selected state; distinguish shortcuts, volumes, and the current folder.
2. **Separate search from commands.** The field says `Search Aurora • Press ⌘K for commands`, which blends two different jobs and shows a macOS key glyph in a platform-neutral concept. Give filename search an explicit folder/subtree scope and a separate command entry point. Show platform-specific shortcut hints only on the corresponding OS.
3. **Add tabs and path entry.** Up fixes one gap from the editorial design, but tabs and an editable/pasteable path remain absent. Test long, Unicode, and network paths without sacrificing the compact header.
4. **Make actions discoverable.** The small toolbar icons for switching, pane layout, and overflow lack labels; no clear file-operation affordance is shown. Define their functions, tooltips, accessible names, and keyboard paths. Provide view switching, sort/filter, hidden-file access, and safe operation entry points before investing in auxiliary controls.
5. **Avoid implying unplanned capabilities.** `Sync` with an amber status dot suggests cloud synchronization, which is outside the current plan and raises data-safety expectations. Remove it from the first-release visual direction unless a scoped, documented synchronization feature is actually planned. Likewise, tags and `Ask about these files` belong after the core explorer and opt-in AI scope are established.
6. **Check contrast and focus.** The amber selection bar helps, but selected fill, focus, hover, and inactive-window states still need separate designs. Several secondary labels and divider lines are faint on the dark background; validate contrast after rendering, including at text scaling and high contrast.
7. **Keep the preview flexible.** The pane occupies roughly a quarter of the width and assumes rich photo metadata. Make it collapsible/resizable and define empty, unsupported, loading, permission-error, and multi-selection states. Avoid letting the image preview crowd a narrow file list.
8. **Normalize icon language.** The mostly outlined icons suit the direction, but type-specific marks (for example, the Figma mark) differ from the generic geometry. Define a consistent original family and fallback behavior for uncommon types; do not rely on branded glyphs to make file types legible.

## Comparison

| Criterion | Morrow editorial | Morrow night |
| --- | --- | --- |
| Distinctiveness | Stronger through warm typography and restrained palette | Strong through dark surfaces and amber accent; more conventional utility layout |
| Everyday scanning | Spacious but shows fewer files | Better default density and visible Up |
| Navigation completeness | Back/Forward; no visible Up or tabs | Back/Forward/Up; no visible tabs or path entry |
| Accessibility evidence | Focus and contrast unresolved | Focus and contrast unresolved; some dark metadata is faint |
| Scope discipline | AI button dominates | Sync and AI imply future capabilities in the core view |

The images suggest compatible tokens rather than two unrelated products: a shared compact layout can use the editorial concept's warmer identity in light mode and the night concept's density in dark mode. Validate that pairing in code; the screenshots do not prove the themes form an accessible system.

## Recommended direction

Use a **provisional combined direction**: the editorial concept's ownable warm identity and calm surfaces, with the night concept's denser list, visible Up action, and stronger selection edge. Build a keyboard-first prototype with truthful current location, tabs, editable path, and a collapsible preview. Compare it with gallery of places if that concept arrives, then settle tokens and navigation from interactive evidence rather than screenshots alone. The next visual pass should show the required home, details/grid, search, preview, collision, permission, and AI-scope/action states from the brief; prioritize the first-release states before AI screens.
