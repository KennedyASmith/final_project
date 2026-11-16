# Visual exploration — Morrow

Status: **provisional design direction**, revised 31 October 2026. These are planning visuals, not evidence of platform behavior.

## Latest review: return to Morrow

The user preferred Morrow over the more recent concepts and found those concepts less polished than the Windows and macOS file explorers. They also identified the sparse left sidebar as the main functional weakness: it did not show enough places on the computer. The current visual study is [Morrow polished](concepts/morrow-polished.png), with an editable [HTML source](concepts/morrow-polished.html) and a generated [cover landscape](concepts/morrow-landscape.png).

The revised sidebar shows Quick access, common folders, local drives, network locations, and Trash. It uses compact labeled rows and expandable drive branches. The core list has 16 visible rows at 1600 × 900, with a right pane that can show the assistant or file details. This keeps Morrow's calm material palette while improving density, alignment, icon consistency, and navigation reach. The mockup is a visual interaction artifact; it does not establish platform or filesystem behavior.

**Current prototype starting point: Morrow polished.** The Stillroom recommendation below is retained as an earlier exploration record and is superseded by this review. Do not adopt the generated concepts' literal text, icons, or preview content. On macOS, the sidebar must show actual mounted volumes and platform-appropriate labels instead of the Windows example's `C:` and `D:` drives.

Before selecting final tokens, prototype the sidebar tree with long volume names, removable and network drives, denied locations, empty sections, custom pins, keyboard expansion/collapse, screen readers, and text scaling. Verify that the preview can close and that the list gains width when it does. Compare the resulting native build against Windows File Explorer and Finder for hierarchy, typography, focus visibility, and perceived quality.

### Assistant-pane and color revision

The user asked for more color and for AI chat to occupy the right pane, using currently selected files as input. The current [Morrow HTML study](concepts/morrow-polished.html) and [screenshot](concepts/morrow-polished.png) now show a richer forest-green assistant header, olive selection, ochre folder icons, blue image icons, and green spreadsheet icons. Color is used for orientation and type cues; filenames and metadata remain neutral.

The interim [colored sidebar study](concepts/morrow-colored-sidebar.png) gave each destination a distinct muted badge with a white outline glyph. It is retained as a comparison; the solid-color pictograms below supersede it. Validate color contrast and meaning in light and dark modes, and never make color the only way to identify a destination.

### Clean pane revision

The user asked for clearer color separation between the middle file canvas and both outside panes, a cleaner chat, and bold **filled** sidebar icons rather than outline icons. The latest [clean Morrow screenshot](concepts/morrow-clean-final.png) renders the revised [HTML study](concepts/morrow-polished.html): a white file canvas between matching cool mist side panes, custom solid-color pictograms in the location tree, and a restrained assistant with a compact selection row, plain text prompt suggestions, and a single composer. The repeated filename was removed from the composer; its attachment count remains visible. The previous colored-badge screenshot is kept only as a comparison.

The assistant still needs a real empty, loading, response, citation, error, and file-access state in a later design pass. Keep those states as clean as the empty state shown here. The HTML demonstration updates attached-file counts when selection changes but does not read files or call AI.

### Dark variant

The user requested stronger, less pastel icon colors and a dark mode with the two outside panes slightly darker than the middle. The first [dark Morrow study](concepts/morrow-dark.png), preserved in [morrow-dark-green.html](concepts/morrow-dark-green.html), used a charcoal center `#202a30` and deeper outer panes `#151e24`. It remains a comparison. The sidebar retains bold filled SVG pictograms in saturated category colors, and the chat remains spare: file scope, three plain suggested questions, and a composer.

The [navy study](concepts/morrow-dark-blue.png), preserved in [morrow-dark-navy.html](concepts/morrow-dark-navy.html), used a file canvas of `#1d2d3d` and outside panes of `#111f2e`. The user then refined the direction: **dark charcoal backgrounds with blue as a secondary color**. The earlier [charcoal-and-blue study](concepts/morrow-dark-charcoal-blue.png) used a neutral file canvas of `#24292e`, with both outside panes at `#171c21`. Blue carries the active tab, selection, focus, brand mark, assistant icon, and send control; other file and location colors remain category cues. This is a visual palette direction, not a tested accessibility or platform decision. Verify text, icon, selected-row, and focus contrast on Windows and macOS before adopting its tokens.

The latest [white-text revision](concepts/morrow-dark-white-text.png) keeps those charcoal surfaces and blue non-text accents but changes all labels, filenames, metadata, and assistant copy to white or neutral gray. Blue no longer conveys text hierarchy. This screenshot is the current visual reference for the dark study.

The assistant pane replaces the visible file summary and offers an adjacent **File details** tab. It displays the selected PDF in a selection card and composer attachment, with three suggested questions. In the HTML study, clicking or keyboard-selecting list rows updates the prompt attachments; Ctrl/Cmd toggles and Shift selects a range. Attachments can be removed, and suggested questions fill the composer. A [selection demo screenshot](concepts/morrow-selection-demo.png) records a click on an image file updating both the list selection and AI attachment. This is a visual interaction prototype: it never reads files, sends a prompt, or calls an AI provider. A real implementation must reflect actual current selection, handle file access failures, and explain where content is processed. Merely selecting a file must not read or send its contents. The AI pane belongs to the later opt-in AI stage; ordinary file browsing must work without it.

## Earlier compact exploration

Earlier proposal: [Stillroom compact](concepts/stillroom-compact.png). It keeps a full-width, scannable details list and puts back/forward/up, path entry, and search in one shallow navigation band. The location rail is narrow and the inspector stays closed until requested. This responded to the user's priority for a compact design, but the rail hid too much of the computer's location structure and the visual finish did not meet the user's bar.

Keep the original palette and rhythm as a **hypothesis**: ink rail, warm ivory canvas, restrained olive accent, fine row rules, custom monochrome file glyphs, and a selection gutter. The small typographic location title is useful; the large title in the earlier Stillroom study spends too much vertical space. Do not copy the generated image's exact dimensions, text, icons, or OS window controls.

Compact must mean efficient scanning, not fixed tiny text. Prototype a standard density and an optional compact density, with row height, icon size, hit targets, and column visibility adapting to system text scaling. A collapsed rail still needs accessible names, keyboard access, and an expanded alternative for orientation. Selection and keyboard focus need distinct visible states. The full path must remain editable and unambiguous on Windows and macOS, including long and Unicode paths.

## Concepts reviewed

| Concept | Useful idea | Reason to limit or reject |
| --- | --- | --- |
| [Morrow editorial](concepts/morrow-editorial.png) | Calm palette, readable rows, useful file preview; strongest of the original generated studies | Sparse sidebar hides too many locations; contrast and density need refinement. |
| [Morrow night](concepts/morrow-night.png) | Good contrast and compact rows | Sparse sidebar and prominent AI prompt do not fit the core explorer stage. |
| [Morrow polished](concepts/morrow-polished.png) | Comprehensive compact sidebar, crisp details list, controlled typography and icons | Static mockup; preview behavior, text scaling, and native fit still need testing. |
| [Stillroom inspector](concepts/stillroom-inspector.png) | Distinct ink/ivory identity, bottom inspector, clear selected row | Oversized title and always-open lower inspector reduce visible file count. Use its inspector as an on-demand state only. |
| [Orbit dark](concepts/orbit-dark.png) | Horizontal places shelf, strong dark-mode identity | Folder cards and floating preview obscure or displace the file list; less efficient for mixed large folders. Keep as an alternate mood study. |
| [Tally compact](concepts/tally-compact.png) | Dense list, compact status and controls | Familiar tabs and toolbar, colored type icons, and standard chrome again feel too close to Explorer. Use only as a density benchmark. |
| [Stillroom compact](concepts/stillroom-compact.png) | Narrow rail, one navigation band, 16 visible rows, on-demand inspector | Icons-only rail needs accessible labels; image-generated text and file ordering are unreliable; selection/focus treatment needs a tested prototype. |

## Prototype questions and checks

1. Compare standard and compact density with realistic long names, varied metadata, 200% text scaling, and small windows. The list should not clip essential filenames or make controls hard to hit.
2. Test rail orientation and keyboard navigation with screen readers on Windows and macOS. Provide named locations and a visible way to expand the rail.
3. Show selection, focus, hover, rename editing, sorting, multi-select, search results, empty/denied folders, and a long-running operation before settling tokens.
4. Test inspector placement as an on-demand drawer or separate view. It must not silently narrow the list while navigating.
5. Keep native shortcuts, menus, file opening, and platform permission behavior; the visual language is shared, platform semantics are not being redesigned.
6. Test both light and dark versions with contrast checks. The dark studies here are mood references, not proof that the palettes meet accessibility requirements.

## Generation record

All new images in this folder were created with the built-in imagegen tool as `ui-mockup` planning artifacts. Prompt set:

- **Stillroom inspector:** original ink rail / ivory canvas file view with readable details rows and a shallow full-width lower PDF inspector; no right pane or AI.
- **Orbit dark:** deep-navy view with a horizontal favorites shelf, folder tiles, details list, and floating image preview; no Explorer/Finder imitation or AI.
- **Tally compact:** graphite/stone dense list, narrow rail, tabs and path/search strip, on-demand preview; 17 visible rows.
- **Stillroom compact:** 56 px ink rail, single shallow navigation band, ivory full-width 16-row details list, olive selection gutter, compact status strip, inspector closed by default.

All prompts prohibited yellow folder icons, Windows Explorer/Fluent/Finder imitation, marketing art, and watermarks. Generated UI text and iconography should be redrawn as real interface elements in a later prototype.

### Latest visual assets

The Morrow refinement began with a built-in imagegen edit of `morrow-editorial.png`: preserve the brand, warm palette, labeled sidebar, details list, and PDF preview; improve contrast, alignment, icon consistency, density, and panel proportions; avoid dashboard styling and AI controls. Its generated output was used for critique, then replaced by the precise HTML/CSS study. The built-in imagegen prompt for `morrow-landscape.png` requested a quiet, photoreal river valley with layered mountains and lake in muted olive and slate for the PDF cover, with no text, logo, or border. The final screenshot was rendered from `morrow-polished.html` using Microsoft Edge headless at 1600 × 900; it was not image-generated.
