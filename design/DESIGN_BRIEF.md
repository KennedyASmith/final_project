# Visual and interaction brief

## Goal

Create a file manager that feels calm, precise, and distinctly its own. Users should recognize how to browse and manage files immediately, but should not mistake the interface for a Windows Explorer reskin or a Finder clone.

## Style principles

- Give files visual priority over chrome. Use a compact navigation frame and legible file rows.
- Establish an original palette, typography, icon family, selection treatment, and surface rhythm. Avoid copying Windows yellow folders, Fluent toolbar composition, or Finder's sidebar styling.
- Use subtle contrast and a small number of accents. Maintain visible focus, readable metadata, and accessible selection states.
- Let AI enter as a quiet, contextual tool after the basic interface is settled. Avoid a permanent chat panel in the initial explorer view.
- Respect native Mac and Windows menu and shortcut expectations while keeping the product's visual identity consistent.

## Concepts to explore

1. **Gallery of places:** a narrow, quiet rail for locations, a strong path header, and a crisp file canvas with modular previews.
2. **Editorial workspace:** typography-led layout, restrained warm neutral surfaces, and a distinctive row selection treatment.
3. **Precision utility:** cool neutral palette, dense but airy list, monochrome geometric icon language, and a compact command strip.

Generated images are exploration artifacts. Review them for originality, file readability, navigation clarity, keyboard focus affordances, and feasibility before selecting a direction. Capture the chosen direction and rejected elements here after review.

## Current layout direction (provisional)

The app prototype now uses **Sorlo** and the selected [Soft Tips identity](SORLO_LOGO_EXPLORATION.md). Older Morrow concept labels below identify historical exploration images, not the current prototype name.

Use the fuller location tree explored in `concepts/morrow-polished.html`: Quick access, common folders, expandable drives, network locations, and Trash. Keep it compact and labeled. This is a more useful starting point than the earlier sparse rail. Add restrained color to orientation and file type cues while preserving legible neutral file rows.

The light sidebar study uses distinct muted **filled pictograms** for each location. Keep labels visible, maintain contrast in both themes, and do not rely on color alone to identify a place. Use a cool-tinted surface for both outside panes and a clear white file canvas between them. Keep the assistant pane sparse: compact file scope, a few plain suggested prompts, and one composer.

The preferred dark Morrow study now uses neutral charcoal backgrounds: a slightly lighter center file canvas between two deeper side panes. Blue is the secondary color for active and focus states; location pictograms keep saturated category colors. The light and dark palettes remain provisional until contrast, scaling, and platform review.

Keep dark-theme text white or neutral gray. Reserve blue for non-text accents such as selection, focus, active indicators, and controls.

The generated [Morrow task editor concept](concepts/morrow-task-editor.png) explores the Folder Task diagram: a left-to-right flow canvas, visually distinct AI node, node inspector, per-node approval choices, shadow-mode run preview, and explicit enable action. Treat it as visual direction rather than an implementation specification; preserve the safety and accessibility requirements in the project plan when translating it into code.

Explore an **optional right-side assistant pane** in the later AI stage. Its composer should reflect the current file selection and show the selected files as removable attachments. Suggested questions can be based on selected-file context, but must not imply file contents have been read before the user sends a prompt. Make processing location and content access clear before use. Keep file details available as a neighboring pane state. Any proposed file change still needs a dry-run preview and confirmation. The initial read-only explorer milestone remains usable without opening AI.

## Required screens for a later design pass

- Home/locations
- Folder details and grid views
- Search results and filters
- File preview/details
- Copy or move collision dialog
- Permission error and inaccessible folder
- AI scope setup, sourced answer, and proposed action preview
- Folder Task creation, editable flow diagram with visually distinct AI nodes and per-node approval modes, shadow-mode run preview, run history, and recovery

