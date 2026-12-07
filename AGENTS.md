# Project instructions

## Product goal

Build a standalone desktop file manager for Windows and macOS. Its first release should make the everyday workflow familiar to people who use Windows File Explorer: navigate folders, inspect files, search, and perform dependable file operations. Give the product its own minimal, modern visual identity. Add AI capabilities only after the core manager is reliable.

Do not plan to replace `explorer.exe` or Finder as the operating system shell. Preserve each platform's expected keyboard shortcuts, menus, permissions, and file opening behavior.

## Current phase

Planning and visual exploration. Read [PROJECT_PLAN.md](PROJECT_PLAN.md) and [design/DESIGN_BRIEF.md](design/DESIGN_BRIEF.md) before implementation. This directory began empty. Treat architecture and visual decisions marked *provisional* as open until a prototype and tests support them.

## Working principles

- Do not automatically launch Sorlo/Electron smoke or shadow test windows after changes. Run those only when the user explicitly requests them. Prefer noninteractive checks and report GUI coverage honestly.

- Make file safety the first engineering priority. Never silently overwrite, delete, move, or upload user files.
- Keep filesystem operations behind a typed, testable backend boundary. The interface must not infer success before the operating system confirms it.
- Handle denied access, file collisions, concurrent changes, symlinks, network volumes, removable drives, and Unicode paths explicitly.
- Keep the UI keyboard accessible and screen-reader usable on both platforms. Respect system text scaling and light/dark mode.
- Make AI opt-in and scoped to folders the user selects. Show what data is read, where processing happens, and which files support an answer. Preview every AI-proposed file change and require confirmation before execution.
- Prefer reversible operations and system Trash/Recycle Bin semantics. Maintain a clear operation log and progress/cancel state for long-running tasks.
- Keep platform-specific behavior in adapters; avoid platform checks scattered throughout UI components.
- Use the project's own design language. Familiar workflow does not require copying Windows icons, exact chrome, colors, spacing, or layout.
- Keep dependencies and platform permissions as narrow as practical. Document any added native capability.

## Build sequence and gates

1. **Foundation:** agree on architecture, design tokens, navigation model, test fixtures, and Windows/macOS build pipeline.
2. **Read-only explorer:** tabs, back/forward/up, breadcrumbs and path entry, sidebar, mounted locations, list/grid, sorting, metadata, preview, and search. Verify large folders, inaccessible paths, and live filesystem changes.
3. **File operations:** create, rename, copy, move, duplicate, trash/restore, drag and drop, conflict resolution, progress/cancel, and undo where supported. Exercise real filesystem fixtures on both operating systems before claiming parity.
4. **Platform polish:** native open-with behavior, menus/shortcuts, accessibility, performance, installers, and permission onboarding.
5. **AI read-only:** explicit folder scope, optional index, natural-language search and summaries with source file references; local processing when feasible, with clear disclosure for any cloud provider.
6. **AI actions:** suggested organization and batch changes shown as a dry-run diff; user confirms each operation set, with recovery paths.

Do not advance a stage merely because its UI is present. Each stage needs tested behavior on Windows and macOS and the acceptance criteria in `PROJECT_PLAN.md`.

## Agent roles when delegation is requested

- **Product and UX:** maintain interaction inventory, user flows, accessibility requirements, and design critique.
- **Platform and filesystem:** investigate Windows/macOS APIs, permissions, packaging, and file-operation edge cases.
- **Visual exploration:** generate original UI concepts and maintain visual references; generated images are design direction, not implementation specifications.
- **Implementation:** build the shared UI and platform adapters behind documented interfaces.
- **Quality:** challenge stage gates with real file fixtures and cross-platform manual checks.
- **AI and privacy:** design opt-in indexing, source-grounded responses, provider boundaries, and previewed actions.

Agents should coordinate through this plan, avoid editing the same file concurrently, and record decisions and evidence in project docs. Spawn agents for bounded work when explicitly requested; do not assume every role requires a persistent agent.

## Definition of done for changes

- Explain what changed and why.
- Run the narrowest relevant validation; for filesystem behavior, use fixtures and verify failure paths.
- Record platform coverage honestly. A Windows-only run does not establish macOS behavior.
- Update the plan when a decision, phase gate, or material risk changes.

