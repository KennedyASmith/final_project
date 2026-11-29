# Sorlo built-in preview handoff

## Purpose

This file is the transfer-ready brief for expanding Sorlo's read-only built-in preview. The goal is to let a user inspect common files without leaving Sorlo, with particular emphasis on images, PDFs, documents, and presentations.

This work belongs to **Stage 1: Read-only explorer** in [`PROJECT_PLAN.md`](../PROJECT_PLAN.md). A visible preview alone does not complete that stage: it must also be bounded, cancellable, accessible, safe around untrusted files, and tested on Windows and macOS.

## First local implementation — 18 November 2026

The first implementation slice now exists in the Electron prototype. It deliberately favors bounded, dependency-free, local inspection over perfect document fidelity while the Tauri-versus-Electron decision remains open.

Implemented:

- Added [`app/preview-service.js`](../app/preview-service.js) as a separately testable preview boundary used by `app/file-service.js`.
- Replaced the loose TypeScript response with a discriminated `PreviewResult` union in `app/api.d.ts`.
- Added image format/dimension labels and keyboard-accessible 25%–400% zoom controls. Raster images remain capped at 25 MB; PNG, JPEG, GIF, and BMP receive header-level pixel checks capped at 80 million pixels. SVG is explicitly rejected until it can be safely rasterized.
- Added PDF-header validation plus a local, platform-generated first-page thumbnail when Electron/macOS or Electron/Windows can supply one. PDF page navigation, bundled rendering, and text search are **not** implemented.
- Added bounded DOCX text and core-property extraction from the ZIP/XML package. Content is rendered with `textContent`, never injected as document HTML, and is labeled **Reduced formatting**.
- Added bounded RTF text extraction labeled **Reduced formatting**.
- Added bounded PPTX slide-text extraction with previous/next slide controls, a 100-slide preview cap, and an optional platform-generated first-slide thumbnail. Animations, macros, media, notes, links, and remote content do not run.
- Added explicit fallback states for legacy `.doc`/`.ppt`, macro-enabled Office formats, malformed packages, misleading PDF extensions, unsafe SVG, oversized content, unsupported compression, and locked/encrypted ZIP packages.
- Added archive limits of 2,000 entries, 2 MB per extracted XML entry, 8 MB total extracted XML, and 20 MB per DOCX/PPTX/RTF source file.
- Added deterministic local summaries for the new PDF, document, presentation, and error result types.
- Added backend fixtures for DOCX, RTF, PPTX, PDF, malformed documents, macros, legacy Office files, and SVG active content. The UI smoke script now also checks PDF state, RTF reduced-fidelity content, and image zoom when its Playwright dependency is available.

Validation completed on this macOS development machine:

- Syntax checks passed for `app/main.js`, `app/file-service.js`, `app/preview-service.js`, and `app/renderer.js` using Electron's bundled Node runtime.
- All **22** Node fixture tests pass, including the new preview tests and the existing favorites/filesystem tests.
- `git diff --check` passes.
- A direct macOS Electron runtime sanity check confirmed the RTF reduced-format text state, a platform-generated PDF first-page thumbnail, PNG dimensions, accessible zoom controls, and visible 125% image zoom.
- The Electron UI smoke was attempted but could not start because `playwright-core` is absent from the installed `node_modules`, even though it is declared in `package.json`/`package-lock.json`.

Not yet proven or implemented:

- No full bundled PDF renderer, page-on-demand sessions, page navigation, PDF search, password entry, or scanned-document OCR.
- No faithful Word/PowerPoint layout engine; DOCX/RTF and PPTX are reduced-fidelity text inspection plus an OS thumbnail where available.
- No backend cancellation or session lifecycle. The renderer still ignores stale results with `state.previewId`, but old backend work is not actively cancelled.
- No EXIF-orientation correction, color-profile validation, HEIC preview, decoded WebP dimension cap, GIF frame cap, cache, or file-change invalidation beyond requesting a fresh preview.
- No completed automated UI smoke, packaged-build check, keyboard/screen-reader audit, hostile-decoder isolation, Windows run, or macOS-versus-Windows parity evidence. **The Stage 1 gate does not advance.**

## Where to find the relevant files

Start with these files when transferring or implementing this feature:

| Area | File | What it contains |
| --- | --- | --- |
| Product requirements and stage gate | [`PROJECT_PLAN.md`](../PROJECT_PLAN.md) | Read-only explorer scope, cross-platform requirements, and honest validation status |
| Preview design direction | [`design/DESIGN_BRIEF.md`](../design/DESIGN_BRIEF.md) | Required preview/details screen and the provisional right-panel direction |
| Platform research | [`docs/ARCHITECTURE_RESEARCH.md`](ARCHITECTURE_RESEARCH.md) | Windows Shell and macOS Quick Look research plus the typed backend boundary |
| Preview service | [`app/preview-service.js`](../app/preview-service.js) | Bounded format detection, image checks, ZIP/XML extraction, Office fallbacks, and PDF validation |
| Current preview backend | [`app/file-service.js`](../app/file-service.js) | `previewFile()`, format allowlists, size limits, symlink handling, and local reads |
| Electron IPC registration | [`app/main.js`](../app/main.js) | The `fm:preview` handler and native thumbnail handlers |
| Renderer bridge | [`app/preload.js`](../app/preload.js) | The isolated `previewFile()` API exposed to the renderer |
| API contract | [`app/api.d.ts`](../app/api.d.ts) | The current preview response shape; replace the loose `type: string` with a discriminated union |
| Preview UI logic | [`app/renderer.js`](../app/renderer.js) | `renderFilePreview()` and `renderPreviewData()` |
| Preview panel markup | [`app/index.html`](../app/index.html) | The File details tab and `#file-preview` container |
| Preview styling | [`app/styles.css`](../app/styles.css) | `.file-preview` and media presentation rules |
| Backend tests | [`test/file-service.test.js`](../test/file-service.test.js) | Existing bounded text-preview test; extend with fixtures and failure paths |
| UI smoke test | [`scripts/smoke-electron.js`](../scripts/smoke-electron.js) | Add selection, loading, rendering, keyboard, cancellation, and error-state coverage |

The implemented request path is:

`app/preview-service.js` → `app/file-service.js` → `app/main.js` → `app/preload.js` → `app/api.d.ts` → `app/renderer.js` → `app/styles.css`

## Current state

Sorlo currently previews:

- Folders as a bounded list of up to 40 entries.
- Text and source files, reading at most the first 1 MB.
- Supported images up to 25 MB as an in-memory data URL.
- Supported audio and video up to 25 MB using native HTML media controls.
- Symlinks as unsupported; Sorlo does not follow them for preview.

The renderer already ignores a completed preview when the selection has changed, using `state.previewId`. This prevents stale content from being displayed, but it does **not** cancel backend decoding or file reads.

The first implementation closes the earlier PDF/Office “unsupported” gap at reduced fidelity. Important remaining gaps:

- PDF preview is only a platform thumbnail with explicit limitations, not page rendering.
- Word-processing documents and presentations provide extracted text and optional thumbnails, not faithful layout.
- Image preview has source/pixel bounds and zoom, but still lacks EXIF-orientation tests, pan controls, color-profile validation, and full decode limits for every codec.
- The response contract now has discriminated results and structured errors, but not sessions, progress, page requests, cancellation, or password prompts.
- Binary media is base64-encoded in full, which multiplies memory use and will not scale to page-based documents.
- There is no preview cache, invalidation rule, explicit cancellation signal, or dedicated malformed-file fixture suite.
- Windows and macOS parity has not been established.

## Recommended first-release scope

### Tier 1: rich built-in preview

| Family | Initial formats | Minimum experience |
| --- | --- | --- |
| Images | PNG, JPEG, WebP, GIF, BMP; HEIC where the platform decoder supports it | Fit-to-panel, actual-size option, zoom, pan, dimensions, file size, animation pause for GIF, correct orientation |
| PDF | PDF | Page 1 quickly, lazy page rendering, page count, next/previous page, page number entry, zoom, rotate, text search when a text layer exists, password/error states |
| Documents | DOCX, RTF, TXT, Markdown | Safe read-only layout, headings/paragraphs/lists/tables/images where supported, page or section navigation, clear fidelity warning when formatting is incomplete |
| Presentations | PPTX | Slide thumbnails, current slide, next/previous controls, slide count, speaker notes only when deliberately enabled, clear fidelity warning for unsupported effects |

### Tier 2: explicit fallback

- Legacy `.doc` and `.ppt`, macro-enabled files, encrypted files, unsupported codecs, damaged files, and very large files should show metadata plus a truthful reason the rich preview is unavailable.
- Offer **Open** and platform-appropriate **Open With** from the fallback state.
- Sorlo may use Windows Shell thumbnails or macOS Quick Look thumbnails as a visual fallback, but must label a thumbnail as a thumbnail rather than implying that a complete document was parsed.
- Do not require Microsoft Office, LibreOffice, Adobe Acrobat, or a network service for the baseline preview.

Spreadsheets are adjacent but not part of this focused pass. When added, they should have their own bounded table preview rather than being treated as word-processing documents.

## Proposed architecture

Keep every file read and decoder behind the typed backend boundary. The renderer should request a preview session and render only sanitized, bounded results; it should not receive a general filesystem URL or permission to read arbitrary paths.

Use a discriminated result shape similar to:

```ts
type PreviewResult =
  | { kind: 'folder'; entries: PreviewEntry[]; limited: boolean }
  | { kind: 'text'; text: string; truncated: boolean; encoding: string }
  | { kind: 'image'; assetUrl: string; width: number; height: number; animated: boolean }
  | { kind: 'pdf'; sessionId: string; pageCount: number; title?: string }
  | { kind: 'document'; sessionId: string; pageCount?: number; fidelity: 'full' | 'reduced' }
  | { kind: 'presentation'; sessionId: string; slideCount: number; fidelity: 'full' | 'reduced' }
  | { kind: 'locked'; format: string; reason: string }
  | { kind: 'unsupported'; format?: string; reason: string }
  | { kind: 'error'; code: PreviewErrorCode; message: string };
```

Page-based formats should return lightweight session metadata first. Fetch rendered pages or slides on demand at the displayed size, with a small bounded cache. Do not return an entire PDF, DOCX, or PPTX as one base64 payload.

Recommended adapter boundary:

```text
PreviewService
├── inspect(path) -> safe format identification and metadata
├── open(path, options) -> preview session
├── renderPage(session, page, pixelSize) -> bounded image/text layer
├── search(session, query) -> bounded matches, when supported
└── close(session) -> cancel work and release cache/resources
```

The adapter may use different platform implementations, but the renderer contract and visible states should stay consistent. Keep platform checks inside the adapter, not scattered through UI components.

## Format strategy and open decisions

### Images

- Decode to the displayed pixel size rather than loading full-resolution pixels into the renderer.
- Honor EXIF orientation and embedded color profiles where the decoder supports them.
- Treat SVG as active/untrusted content: sanitize and rasterize it in the backend or show a fallback. Do not inject file SVG markup into Sorlo's DOM.
- Cap source bytes, decoded pixel count, dimensions, animation frames, and decode time independently. A small compressed file can expand into a very large bitmap.
- Consider a custom read-only application protocol or short-lived cached asset rather than large data URLs.

### PDF

- A bundled, offline PDF renderer is preferable for consistent controls and page-on-demand rendering. The exact library remains provisional and must be reviewed for license, security updates, sandbox behavior, accessibility, and bundle size before adoption.
- Never execute embedded JavaScript, launch actions, attachments, external links, or remote resources as part of preview.
- Render only visible and nearby pages. Bound DPI, concurrent page jobs, total cache size, and search results.
- Support scanned PDFs as images without claiming text search is available. OCR belongs to a later, explicit capability.

### DOCX and RTF documents

- Treat document content as untrusted. Remove scripts, external relationships, remote images, active content, macros, and unsafe URLs.
- Prefer a sanitized internal representation over injecting converter-produced HTML directly.
- Preserve common structure first: paragraphs, headings, lists, tables, inline images, headers/footers, and page breaks where practical.
- Show **Reduced formatting** when Sorlo cannot faithfully reproduce fonts, pagination, fields, tracked changes, embedded objects, or advanced layouts.
- Do not advertise `.doc` support until a tested local converter or platform adapter exists.

### PPTX presentations

- Parse slides locally and render them to bounded static previews. Do not run animations, macros, embedded media, remote content, or action links automatically.
- Provide a thumbnail rail and keyboard-accessible previous/next navigation.
- Preserve slide order, text, common shapes, images, and basic themes first. Label missing fonts, transitions, SmartArt, charts, equations, or embedded objects as reduced fidelity where relevant.
- Do not advertise `.ppt` support until a tested local converter or platform adapter exists.

## Interaction requirements

- Selecting one supported file shows a skeleton/loading state followed by its preview.
- Changing selection immediately cancels or deprioritizes old work and never flashes the old file.
- Multiple selection shows a selection summary, not the first selected file's content.
- The panel remains collapsible and keyboard-resizable; closing it releases the active preview session.
- Preserve file-list focus when the preview opens. Provide a deliberate shortcut or tab stop to enter preview controls.
- Suggested shortcut: `Space` toggles the preview only when the file canvas owns focus. Confirm the final mapping against Windows and macOS conventions.
- Every control has an accessible name, visible focus, keyboard operation, and screen-reader status for loading, page/slide changes, reduced fidelity, and errors.
- Narrow windows and system text scaling must not make the file list unusable. Preview controls may reflow but must not overlap content.
- Unsupported, locked, denied, changed, removed, offline-volume, and malformed-file states are distinct and actionable.

## Safety and privacy requirements

- Preview is read-only. It must never modify the selected file, create a sidecar beside it, upload content, or silently invoke another application.
- Identify formats from both extension and file signature where practical; do not trust the extension alone.
- Do not follow symlinks or aliases without a separately reviewed policy.
- Do not load external document resources, remote images, fonts, links, or embedded media automatically.
- Disable macros, scripts, launch actions, attachments, and document-driven navigation.
- Run complex or native decoders outside the renderer process where feasible. A decoder failure must not bring down the file-manager window.
- Enforce byte, pixel, page/slide, time, concurrency, and cache limits. Limits should produce a clear bounded-preview state rather than a hang.
- Invalidate cached output when stable file identity, size, or modified time changes. Handle a file disappearing during rendering.
- Keep temporary previews in Sorlo's private cache, use unpredictable names, restrict permissions where supported, and remove them on expiry or explicit cache clearing.
- Record operational diagnostics without logging document contents, extracted text, passwords, or full sensitive paths by default.

## Delivery sequence

1. **Done for this slice:** replace the loose preview response in `app/api.d.ts` with a discriminated union and add explicit error codes.
2. **Done for this slice:** extract regular-file parsing into `app/preview-service.js` while keeping the existing folder and text behavior working.
3. Add cancellation/session lifecycle and file-change invalidation.
4. **Partly done:** improve images with source/pixel bounds, dimensions, zoom, and unsafe-SVG rejection; orientation, full decoder limits, pan, and broader malformed-image tests remain.
5. **Fallback done; full renderer open:** validate PDFs and show a platform first-page thumbnail; page-on-demand rendering and PDF controls remain.
6. **First slice done:** add reduced-fidelity DOCX/RTF text preview with bounded package parsing and active-content-safe rendering.
7. **First slice done:** add reduced-fidelity PPTX slide-text preview with keyboard-accessible previous/next navigation.
8. **First slice done:** add platform thumbnail fallbacks where available and truthful unsupported states for legacy, macro-enabled, and malformed formats.
9. Complete keyboard, screen-reader, text-scaling, memory, large-file, denied-path, removable-volume, and cross-platform validation.

Do not add all format logic directly to `app/file-service.js`; the preview service should remain independently testable and replaceable if the project moves from Electron to Tauri.

## Required test fixtures

Keep synthetic, redistributable fixtures small. Generate them in tests where practical and document the source of any committed binary fixture.

- Images: normal, transparent, animated, EXIF-rotated, huge dimensions, truncated, misleading extension, SVG with scripts/external references.
- PDFs: one page, many pages, scanned/image-only, password-protected, malformed, embedded link/action, changed and deleted during render.
- DOCX/RTF: headings, lists, table, inline image, external image relationship, tracked changes, missing font, malformed ZIP/XML, macro-enabled rejection.
- PPTX: multiple slides, common shapes, notes, missing font, external media, embedded object, malformed package, macro-enabled rejection.
- Filesystem: denied path, symlink, network/removable volume disconnect, Unicode and long paths, concurrent replacement, zero-byte file.

## Acceptance checklist

- [ ] Image, PDF, DOCX/RTF, and PPTX preview works offline for the advertised formats.
- [ ] Unsupported or reduced-fidelity formats are labeled truthfully.
- [ ] No preview path modifies or uploads the source file.
- [ ] Old work is cancelled or safely ignored after selection changes.
- [ ] A malformed or hostile fixture cannot navigate Sorlo, execute active content, fetch remote content, or crash the main window.
- [ ] Memory and CPU remain bounded for large images and long documents.
- [ ] Loading, success, unsupported, locked, denied, changed, removed, and decoder-error states are tested.
- [ ] Keyboard-only and screen-reader flows pass on Windows and macOS.
- [ ] System text scaling and narrow-window layouts remain usable.
- [ ] Windows fixture and packaged-build evidence is recorded.
- [ ] macOS fixture and packaged-build evidence is recorded separately.
- [ ] `PROJECT_PLAN.md` is updated with measured evidence; the Stage 1 gate is not advanced on UI presence alone.

## Handoff summary

The existing preview is a useful bounded prototype, not yet a document-preview subsystem. Preserve its local-only, read-only behavior, but move toward a session-based typed service before adding PDF, DOCX, and PPTX decoders. Images should be the first hardening pass, PDF the first page-based format, and modern Office formats should initially promise safe reduced-fidelity inspection rather than perfect editing-app reproduction.
