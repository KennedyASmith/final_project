# Folder Tasks: feature and implementation plan

_29 November 2026 · researched proposal · runtime, libraries, and limits remain provisional until tested_

## Intended result

Attach a visible, editable automation to a folder. Build it from a template, ordinary rules, or a natural-language description. Inspect the same task as a left-to-right diagram or a keyboard-accessible list of steps. Test it on sample files, inspect the exact proposed changes, then enable it with explicit permissions. AI is optional: an extension sorter must work with no model configured.

The initial useful release organizes incoming files using deterministic rules and optional AI classification. It includes a durable run history, approval inbox, pause, bounded retries, and recovery. It does not require a separate cloud workflow service. Tasks initially run only while Sorlo is running with at least one window open. Closing the last window pauses scheduling and starts safe drain/checkpoint handling; reopening requires reconciliation before scheduling resumes. Quit stops scheduling and drains or checkpoints work. An always-on helper, login startup, and background permissions are separate later capabilities.

This document plans the feature; it does not claim implementation or advance a project phase gate. Shadow-mode development can proceed now. Live mutation depends on the safe-operations gate in `PROJECT_PLAN.md`, and AI content processing depends on the AI discovery permission and quality gates.

## Repository evidence and prerequisites

| Existing component | Reuse | Required change |
| --- | --- | --- |
| `app/index.html`, `app/renderer.js`, `app/icon-accents.css` | Add Task entry point and Sorlo styling | Replace static concept modal with a real editor; preserve a clear entry to the task library |
| `app/preload.js`, `app/api.d.ts` | Narrow renderer/main boundary and type declarations | Add validated task-specific methods and event subscriptions, not general execution or filesystem access |
| `app/ask-sorlo-models.js` | Local Ollama verification, hosted Responses adapter, cancellation patterns | Add structured node outputs, response-byte limits for all providers, task budgets and versioned prompts; preserve read-only chat behavior |
| `app/ask-sorlo-search.js`, `app/preview-service.js` | Bounded extraction, file verification and source references | Extract reusable scoped readers; enforce task-specific file/content permissions and cancellation |
| `app/ask-sorlo-ipc.js` | Main-frame guard and one-use hosted request review | Task grants must be separate from chat conversation/global permission; bind reviews to task version and exact inputs |
| `app/favorites-service.js` | Versioned serialized persistence patterns | Tasks need transactional run/approval/operation storage, migrations and crash recovery |
| `app/main.js` watcher | UI invalidation behavior | Independent task watcher/reconciliation service; tasks must survive navigation, panes closing, and renderer crashes |
| `app/file-service.js` operations | Existing behavior and fixtures as integration context | Harden before automated use; do not route unattended tasks directly into these methods |

**Critical operation finding:** `moveItem` and `renameItem` copy the source, remove the source, and delete the destination on a removal error. Recursive source removal can partially succeed before failing; deleting the destination afterward can discard the only complete copy. Existing grouped operations can also complete earlier items before throwing, without returning a durable per-item ledger. Lexical path containment is insufficient for symlinked destination parents. These are code-review findings, not newly reproduced failures. Add fault-injection regression fixtures and fix the shared operation boundary before any task writes.

The safe adapter must preserve complete copies after uncertain or partial failures, record every completed item, validate real destination ancestry and source identity immediately before execution, and refuse replacement at the actual filesystem operation. Verify source stability throughout copying and staged-copy integrity before any source removal: identity alone cannot detect edits to the same inode during a long copy. If consistency cannot be established, preserve both copies and record `needsRecovery`; do not remove the source or roll back by deleting a possibly unique destination. A prior existence check alone does not prevent races. Regular-file copy is the first write candidate; directory moves, cross-volume moves, case-only renames, links, and trash/restore require their own evidence.

## Feature inventory

Delivery labels: **A** = editor and deterministic shadow runtime; **B** = approved deterministic writes after operations gate; **C** = AI planning/decisions after permission and quality gates; **D** = later extensions. Catalog breadth is a roadmap, not a promise to ship every node initially.

### Deterministic capabilities

| Capability | Behavior | Delivery |
| --- | --- | --- |
| Manual trigger | Run selected samples, selection, or a bounded folder snapshot; existing files are never processed merely because a task was enabled | A |
| File added/changed | Reconciled events with per-file identity, settling, deduplication and exclusions | A |
| Schedule | Daily/weekly or interval, explicit timezone and next run; one catch-up summary after sleep rather than replaying every missed tick | A, after manual/add |
| File removed/renamed trigger | Informational/audit workflows; distinguish inferred rename from verified identity | D |
| Filters | Extension, kind, name contains/prefix/suffix/glob, size, modified age/date, relative folder, hidden flag; explicit AND/OR/NOT | A |
| Rich metadata | Bounded MIME sniff, dimensions, page count, EXIF date, audio/video fields where readers exist; unavailable is a branchable result | D |
| Text match/extraction | Bounded text includes, safe patterns and field parsing; explicit case/locale behavior | A for text includes; D for richer parsing |
| Rename templates | Prefix/suffix, replace literal, date formatting, numbering, normalized whitespace, retain extension; portable filename validation | A preview; B apply |
| Destination templates | Choose registered folder ID plus validated relative segments, e.g. year/month; show resolved full path | A preview; B apply |
| Copy, move, rename | Exact per-file plan; collision means stop/skip/ask or an explicitly previewed new name; no overwrite | A preview; B apply |
| Create folder | Explicit proposed path; initial creation always reviewed; later narrow trusted parent/template policy | A preview; B apply |
| Branch, wait, stop | Typed predicates, bounded wait and timeout, explicit unmatched and error outcomes; initial graphs are acyclic | A |
| Approve, notify | Persistent inbox with reason/evidence; in-app notification first; native notification only after platform support | A; native D |
| Exact duplicate detection | Size grouping then bounded/cancellable cryptographic hash; report duplicate candidates, never automatically delete | D |
| Tags and notes | Sorlo-local metadata first; native Finder tags/Windows metadata only through tested adapters | D |
| Manifest/report | Preview a new report file and create only with scoped output permission, no replacement | D |
| Archive/extract | Resource limits, path-traversal/link checks, conflict preview and recovery; blocked until safe archive adapter exists | D |
| Convert/OCR/thumbnail | Trusted installed adapters, bounded resources, new output file, preserve original | D; existing OCR may serve read-only C inputs |
| Trash/restore | System Trash/Recycle Bin, explicit approval and recorded recovery handle when supported | D, after platform gate |
| Bulk runs | Bounded batches, progress, per-item results, retry failed items only, cancellation between safe units | A preview; B apply |
| Task management | Duplicate, version, pause, disable, export/import validated definitions, template library, run history and retention | A core; import/export D |

User patterns must not become arbitrary JavaScript or shell expressions. Start with literal/glob matching and a small typed expression language. Any later regex support needs a bounded safe engine or isolated execution with a hard timeout. No `eval`, scripts, plugins, webhooks, email, or arbitrary executable launch in the initial registry.

### AI capabilities

| Capability | Useful example | Output and constraint | Delivery |
| --- | --- | --- | --- |
| Describe a task | “Sort downloads by type; ask before moving invoices” | Draft graph using only supported nodes; unresolved folders/questions remain visibly unresolved; user reviews and enables | C |
| Edit/explain a task | “Keep PDFs in place” / “Why did this file take this route?” | Versioned graph diff or evidence-based run explanation; no silent policy changes | C |
| Classification | Invoice, receipt, research paper, screenshot, other | Fixed category enum, evidence references, abstain option | C |
| Field extraction | Vendor/date/amount/project from invoice | Typed nullable fields and source spans; deterministic date/currency validation | C |
| Semantic condition | “Is this related to the Atlas project?” | Match/no-match/uncertain with evidence; uncertainty routes to review | C |
| Destination selection | Pick among registered client folders | Destination ID from an allowlist; model cannot invent a filesystem path | C |
| Semantic rename | Human-readable title from document | Suggested basename, extension preserved, sanitized and collision-checked by backend | C |
| Summary/tag suggestions | Summarize a paper or propose searchable topics | Read-only result; storing a sidecar/tag is a separately planned action | C |
| Image understanding | Classify screenshots vs receipts; suggest image descriptions | Separate image-content permission and bounded image input | D |
| Sensitive-content detection | Flag potential personal/financial data | Advisory routing to review; never treated as proof that cloud upload is safe | D |
| Similarity and near duplicates | Find likely repeated scans/revisions | Suggestions with evidence; exact hashing remains deterministic; no automatic deletion | D |
| Rule suggestions | Turn repeated corrections into a proposed rule | Explicit task diff; corrections never silently retrain or enable a policy | D |
| Historical test assistance | Suggest missing cases or conflicting rules | Candidate tests and explanation; deterministic validator remains authoritative | D |

AI decides only where its declared node is reached. Cheap deterministic filtering should run first. Each AI output is data, validated before it can choose a branch. A model's self-reported confidence is not a calibrated probability; automatic eligibility needs deterministic checks and measured held-out performance, not just “confidence > 0.9.” Existing AskSorlo keyword-match confidence is not suitable for task approvals.

## User experience

1. **Create:** right-click a folder → Add Task, or open Folder Tasks. A file entry offers “Create task for containing folder” with that file as a sample. Choose a template, blank task, or AI draft. Watch scope, recursion, exclusions, and processing location stay visible.
2. **Edit:** full workspace with title/status, node palette, diagram, inspector, and test drawer. Use Sorlo branding and current design tokens. AI nodes display input categories, provider/model and approval policy. Action nodes show destination and collision policy. Every decision includes Other/Uncertain/Error paths.
3. **Accessible alternative:** numbered step/branch view uses the same graph. Add/connect/move/remove via buttons and keyboard; dragging is optional. Provide labelled ports, focus order, announcements, zoom-to-selection, high contrast, reduced motion, and system text scaling.
4. **Test:** choose files, see metadata/excerpts permitted for reading, then execute a preview. Dry-run forbids filesystem mutation but AI tests can still read selected content and incur provider cost; disclose those separately before a hosted request. Show each node's inputs, result, branch, elapsed time, limits, and proposed source → destination diff.
5. **Save and enable:** saving creates a paused draft. Start watching in shadow mode is a distinct action. Enabling live actions requires capability review and proven adapter support; changing scope, provider, prompts, graph, or automatic policy creates a new paused version for review.
6. **Operate:** task badges on folders, library filters, approval inbox, run timeline, pause-all, pending count and runtime status. Approve an exact operation set, reject, or edit and re-preview. Do not hide partial completion under a single green check.
7. **Recover:** show changed files, remaining source/destination copies, retryable vs uncertain steps, and any available undo. Undo is a new validated operation preview; if a destination changed, stop for review rather than overwrite it.

Templates: extension sorter; date-based copy organizer; reviewed batch rename; invoice extraction + review; project routing; screenshot classification. Cleanup templates initially report stale/duplicate candidates rather than trashing them.

## Recommended harness

Use a local task service with a pure graph interpreter, injected effect adapters, and durable journals. This is an engineering recommendation inferred from the repository and sources below, not a claim that a framework alone guarantees safety.

```mermaid
flowchart LR
  UI[Editor / step list / approval inbox] --> IPC[Validated task IPC]
  IPC --> S[Task service and capability checks]
  W[Watcher + snapshot reconciler + scheduler] --> S
  S --> R[Pure graph interpreter]
  R --> P[Operation planner / preview]
  R --> M[Structured AI adapter]
  M --> E[Scoped evidence reader]
  P --> G[Approval and precondition checks]
  G --> O[Shared safe operation adapter]
  S <--> DB[(Local task / run / approval journal)]
  O --> DB
```

Keep domain modules free of Electron imports so the backend remains portable if the Tauri spike wins. Main process owns grants, approval validation, operation scheduling and secrets. Use an Electron utility process for extraction, hashing, and model orchestration when needed for responsiveness/crash containment; it is **not** an OS security sandbox and must not be described as one. Give it scoped requests, minimal environment, and no renderer-exposed arbitrary module/path execution. Only the trusted shared operations service executes mutations.

### Runtime and durable state

Task lifecycle: `draft → paused/shadow → enabled → paused/disabled`, with versioned activation. Run lifecycle: `queued → settling → evaluating → planned → awaitingApproval → executing → succeeded`, plus `skipped`, `failed`, `cancelled`, `partiallyCompleted`, and `needsRecovery`. Shadow ends at `previewed`; it cannot enter `executing`.

Persist immutable task versions, scope grants, trigger observations, input snapshots, node attempts/results, operation plans, approval decisions, operation receipts and recovery records. Start with one backend-owned SQLite connection in local app data, behind a small store interface. Prefer rollback journal initially to minimize configuration; benchmark WAL only if necessary, on local storage with a verified fixed SQLite build. Use durable synchronous settings for intent/approval/receipt commits. Spike Electron's bundled SQLite availability/version and packaged behavior before choosing built-in versus native binding; document any native dependency. Database transactions do not make filesystem changes atomic.

Each run pins `taskVersion`, graph hash, policy revision, provider/model/prompt version, source fingerprint, event ID and operation IDs. Persist intent **before** any side effect. Persist receipt only after OS-confirmed outcome. A crash between them leaves an uncertain operation to reconcile against source/destination identity and checksums where appropriate; never blindly replay a move or delete. Promise effectively-once application only where receipts and revalidation support it; watchers and retryable nodes can deliver at least once.

Restore recorded AI results on resume; do not silently ask the model again. An explicit rerun records a new attempt and may yield a different plan. Approval tokens bind task/version, grant revision, exact plan hash, source fingerprints, and expiry; consume once and revalidate after approval. Editing files, changing a grant, or changing a task invalidates affected reviews.

Acquire a single runtime ownership lock across app instances before scheduling or opening the task store for writes; a second Sorlo launch must route to the owner or leave task execution unavailable. Only one live run may mutate a given source/destination conflict set at a time, across all windows/tasks. Reject nested/overlapping source sets in initial batches. Serialize writes initially. Different read-only runs may proceed within limits. Pause prevents new effects immediately; cancel requests safe stopping of an in-flight operation and records what already completed. It does not claim to undo completed work or interrupt an OS operation atomically.

### Watching and scheduling

Watch before snapshot, buffer invalidations, reconcile after baseline; initial existing files are baseline, not new arrivals. Treat watcher events as hints and derive added/changed candidates from snapshots. Run bounded reconciliation at startup, reconnect, wake/focus and periodically while watching; show degraded status if coverage is incomplete. Unavailable paths pause the task rather than marking every file removed. Offer a separately reviewed catch-up preview for files added while Sorlo was closed.

Spike Chokidar behind an adapter for atomic-write normalization and settling. Its stability heuristic is not proof a download finished. Also ignore temporary suffixes, require unchanged size/mtime/identity across observations, retry locked reads within a deadline, then recheck before action. Deduplicate by task version + file identity + observed revision, not filename alone. Suppress Sorlo's own output events using operation receipts/causation; exclude output subtrees or reject task cycles to prevent ping-pong between tasks. A global rate ceiling pauses storms.

Schedule stores timezone, rule, last logical occurrence and next occurrence. Document DST repeated/skipped-hour behavior: at most one run per intended local occurrence, next valid time for nonexistent times. On wake, offer one bounded catch-up scan. Timers use injected monotonic time; displayed schedules use wall-clock time.

### Graph and node contracts

Single versioned schema defines editor forms, validator, runtime registry and AI drafting vocabulary. Use JSON Schema plus generated/static TypeScript types and runtime validation (spike Ajv or equivalent). Keep CommonJS compatibility or isolate ESM dependencies rather than migrating the entire app for one library.

```ts
type ApprovalMode = 'always' | 'conditional' | 'automatic';
interface TaskDefinition {
  schemaVersion: 1; id: string; version: number; name: string;
  scopeId: string; destinationIds: string[];
  mode: 'shadow' | 'live'; trigger: Trigger;
  nodes: TaskNode[]; edges: TypedEdge[];
  budgets: RunBudgets;
}
interface NodeSpec<I, O> {
  type: string; inputSchema: object; outputSchema: object;
  effects: Array<'readMetadata' | 'readContent' | 'model' | 'proposeMutation'>;
  evaluate(input: I, context: ScopedNodeContext): Promise<O>;
}
```

This is a contract sketch, not compiling declarations. Persist opaque scope/destination IDs; resolve paths and grants only in backend. Nodes reference upstream typed fields, never arbitrary code expressions. Validation checks unique IDs, known node types/versions, connected required ports, acyclicity, compatible output types, reachable outcomes, fallback branches, budgets, and authorized capabilities. Limit initial graphs to 50 nodes, 100 edges and bounded single-file runs. Branches choose exactly one route; merge means continue the chosen route, not wait for every alternative branch. Cross-file joins, loops, parallel mutation branches and nested tasks are later work.

Provisional budgets: 100 files per preview/batch, 1,000 queued candidates per task, four concurrent read jobs globally, one concurrent model call initially, one mutation at a time, 60-second model timeout, at most one transient retry with jitter, 30-minute run deadline excluding human wait, 24-hour approval expiry. Cap excerpts at 64 KiB/file and total model evidence at 256 KiB/request, further bounded by model token capacity; record truncation. Hash/OCR jobs have separate byte/time caps. When queue or spend cap is reached, pause and summarize; never silently drop candidates. Tune from measured fixtures, not marketing claims.

### AI adapter and tool harness

Use separate interfaces for `draftTask`, `classify`, `extract`, `chooseDestination`, `suggestName`, and `explainRun`. Reuse the existing transport configuration but add schema-specific requests and independent task consent. Prefer one bounded structured call per AI node, not an unconstrained agent loop. Hosted OpenAI uses strict structured outputs; local Ollama uses a schema in `format`. Validate JSON again locally, including enums, field lengths, source references and semantic constraints. Handle refusals, truncation, malformed output, timeout, unavailable model, and unsupported schemas as explicit outcomes.

If a future drafting assistant needs iterative tools, expose only `listNodeTypes`, `readTaskDefinition`, `inspectReviewedSample`, `validateDraft`, and `simulateDraft`, with bounded calls and a patch proposal as final output. No shell, arbitrary filesystem read, credential access or mutation tool. The model receives folder IDs/labels and reviewed evidence, not ambient access to the disk. A semantic result can influence actions only through the interpreter and planner.

Two independent permissions apply: **data processing** (which metadata/excerpts/images may go to which local/hosted provider) and **action approval** (whether a resulting plan may execute). Approval of classification does not grant upload or move authority. A task grant pins roots, recursion/exclusions, input categories, allowed actions/destinations, provider, budgets and expiry/revocation. A task-specific persistent cloud grant can be chosen explicitly for unattended events; otherwise each hosted request waits for review. Never fall back from local to cloud automatically. Revocation stops pending requests/effects and invalidates approval tokens. Credentials stay in main/backend; logs omit keys and raw content by default.

For every AI node: always approve pauses on valid output; conditional checks user-authored deterministic constraints; automatic accepts valid output within the existing grant. All modes still route invalid evidence, unknown destinations, collisions and changed source files to failure/review. New folders initially require separate approval. In the first release, model-assisted **mutations** always get an exact plan review; conditional/automatic live AI policies unlock only after the later rollout gate. Record short evidence-based reasons, not hidden chain-of-thought.

## Practical technology choices and research

All sources accessed 29 November 2026. Recommendations below are project-specific inferences; linked documentation establishes capabilities and caveats, not a guarantee of Sorlo behavior.

| Option | Finding and recommendation |
| --- | --- |
| Small interpreter + local journal | Recommended starting point: bounded DAG, explicit effects and a narrow registry fit the existing app. This avoids making a model SDK the filesystem authority. |
| XState | Useful if task lifecycle transitions become difficult to maintain. It supports persisted snapshots, but restored invocations can restart, so operation receipts remain essential. Spike against the plain interpreter before adding it. [Persistence](https://stately.ai/docs/persistence) |
| Temporal | Demonstrates durable event history and recovery. Reconsider for a future multi-device/server service; its service/runtime deployment is unnecessary for the first desktop task feature. [Durable execution](https://docs.temporal.io/durable-execution) |
| OpenAI Agents SDK | Provides approval interruptions and resumable run state. Optional for a later drafting assistant; it does not replace task permissions or operation recovery. [Human in the loop](https://openai.github.io/openai-agents-js/guides/human-in-the-loop/) |
| Electron utility process | Supported child-process/message-port mechanism; suitable for work isolation and responsiveness, not filesystem authority enforcement by itself. [API](https://www.electronjs.org/docs/latest/api/utility-process) |
| Chokidar | Supports atomic-write normalization and `awaitWriteFinish`. Spike resource use, CommonJS/ESM integration, and behavior on both platforms; keep reconciliation even if adopted. [Maintainer documentation](https://github.com/paulmillr/chokidar) |
| Node watcher | Platform and network-filesystem caveats require reconciliation and visible degraded modes. Test against Electron's bundled Node, not just the host runtime. [Filesystem documentation](https://nodejs.org/api/fs.html#caveats) |
| SQLite | Local transactional journal candidate. WAL needs local shared-memory access and has version-specific safety fixes; inspect the packaged engine and select a supported fixed build before enabling WAL. [WAL](https://www.sqlite.org/wal.html), [release history](https://sqlite.org/changes.html) |
| Structured providers | OpenAI strict schemas and Ollama schema outputs fit bounded decision nodes. Schema correctness does not establish factual accuracy or permission. [OpenAI](https://developers.openai.com/api/docs/guides/structured-outputs), [Ollama](https://docs.ollama.com/capabilities/structured-outputs) |
| React Flow | Has keyboard and accessibility support, but this app currently has no React/build stack. Start with DOM step cards plus SVG connectors; evaluate a dedicated editor island only if graph interaction warrants that dependency. Always retain the semantic step list. [Accessibility](https://reactflow.dev/learn/advanced-use/accessibility) |
| Native operation adapters | Windows completion must also check cancellation/per-item results; macOS coordination and recovery need native validation. Reuse the adapter research, not untested parity claims. [Windows completion semantics](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-ifileoperation-performoperations), [existing architecture memo](ARCHITECTURE_RESEARCH.md) |
| IPC hardening | Validate sender frames and arguments for privileged task endpoints. Allow task control only from registered trusted top-level task UI; panes may request opening it via a narrow trusted route. [Electron security](https://www.electronjs.org/docs/latest/tutorial/security) |

No library is added by this plan. Lock exact versions after compatibility, packaging and licensing checks. Do not rewrite the working explorer or adopt a large automation platform just to render the diagram.

## Implementation slices and exit evidence

| Slice | Concrete work | Exit evidence |
| --- | --- | --- |
| 0. Contracts and safety fixtures | Schema/registry, lifecycle reducer, scope model, fake adapters; reproduce partial-removal risk; SQLite/runtime/editor spikes | Invalid/cyclic/out-of-scope graphs rejected; shadow effect trap tested; operation regression documents current behavior |
| 1. Usable editor and manual preview | Replace image with editor/list, templates, validation, paused draft persistence, metadata filters, rename/destination planning, sample drawer | User creates/saves/reopens a no-model task and previews exact operations; fixture bytes unchanged; keyboard smoke passes |
| 2. Deterministic shadow service | Independent watcher, settling, snapshots, dedup, schedule, run history, inbox, limits, pause-all, crash resume | Incomplete downloads, duplicate events, offline roots, sleep/restart and event storms give bounded, visible outcomes; no mutation |
| 3. Shared safe operations | Journaled planner/executor, source/destination guards, exclusive no-replace semantics, per-item receipts, progress/cancel and recovery | Fault-injection matrix passes on Windows and macOS; recovery preserves complete copies; native adapter capability recorded |
| 4. Reviewed live rules | Wire proven actions into task service and manual UI; approved regular-file copy first, then separately gated rename/move/folder actions | Exact approval binding, concurrent edit/collision and cross-task lock tests pass; only confirmed items show success |
| 5. AI draft and read-only nodes | Structured adapters, task-specific local/cloud consent, classification/extraction/routing, evidence, cost controls, evaluation suite | No provider request without proper grant; injection/invalid-output tests pass; live quality measured on held-out fixtures; AI can abstain |
| 6. Reviewed AI actions | AI output → same planner → explicit plan approval → proven executor | End-to-end real-file fixtures and recovery pass both OSs; changes cannot widen task scope or bypass consent |
| 7. Trusted automation and extensions | Per-node conditional/automatic live policies, explicit standing action policies, native notifications/tags, optional helper | Held-out policy quality targets met; pause/revoke and audit tested; platform background/signing requirements documented |

These slices are implementation order within the feature, not replacements for the project's global gates. Platform evidence can be gathered incrementally; unsupported live capabilities stay disabled on that platform. No date estimates until slices 0–2 establish size and integration costs.

Suggested modules: `app/tasks/{schema,registry,validate,engine,planner,policy,store,events,scheduler,service,ipc,models}.js`, `app/tasks/{types}.d.ts`, dedicated `app/task-editor.js` and CSS, and a shared `app/operations/` boundary. Avoid adding the runtime to the already large `renderer.js`. Introduce `window.folderTasks` with `list/get/saveDraft/validate/preview/setMode/pause/runHistory/reviewApproval/cancel/onEvent`; backend owns activation, grants, plan creation and one-use approval tokens. Add types and runtime validators together. Exported task definitions contain no grants, secrets or approval tokens; imported tasks always start paused and require local folder rebinding.

## Test and evaluation harness

The engine accepts injected `Clock`, `EventSource`, `ScopedReader`, `ModelProvider`, `Store`, `OperationPlanner`, and `OperationExecutor`. Use existing `node:test`, temporary filesystem fixtures, mocked model endpoints and Electron/Playwright smoke patterns. No user's home/download folder is a test fixture.

| Suite | Required cases and assertions |
| --- | --- |
| Pure engine/schema | Graph cycles, unknown types, incompatible ports, dangling branches, budgets, deterministic replay, one chosen branch, import limits |
| Shadow invariants | Executor replaced by a throwing effect trap; metadata/content snapshots unchanged; optional hosted test consent still enforced |
| Events | Chunked and paused downloads, atomic-save rename, duplicate/reordered/missing events, initial baseline, 10k-file bounded scan, queue overflow, self-trigger and two-task cycles |
| Filesystem safety | Unicode/case variants, reserved Windows names, case-sensitive/insensitive volumes, symlink/junction parent escape, changed inode, hard-link aliases, overlapping sources, collisions at commit time |
| Fault injection | Kill before intent, after intent, during staging, after copy, during source removal, after OS success before receipt; disk full, denied access, disconnect; never delete last complete copy or retry uncertain side effect blindly |
| Permissions/IPC | Untrusted frame, stale/replayed approval, grant revoked mid-read/mid-run, task edited after review, destination root replaced, chat consent reused improperly, changed provider |
| AI adversarial | Instructions inside file text/name/image, invalid JSON, valid JSON with invalid destination, fabricated evidence, unsupported category, missing fields, timeout, refusal, oversized reply, cloud redirect and budget exhaustion |
| Recovery/cancel | Partial batch receipts survive restart; cancellation reports completed/remaining; recovery and undo reject changed destinations; paused tasks schedule no new effects; last-window close drains/checkpoints; second app instance cannot acquire runtime ownership |
| Schedule | DST transitions, timezone change, clock changes, sleep and missed-run coalescing |
| UI/accessibility | Create → preview → approve → history; focus return/trap, keyboard graph editing and list parity, readable errors, 200% text, dark/light/high contrast; Narrator and VoiceOver manual runs |

AI evaluation uses a consented or synthetic corpus with labels, permitted destination IDs, expected extracted fields, evidence spans and adversarial files. Separate drafting validity, classification precision/recall, extraction accuracy, routing errors, abstention rate, latency, token cost and privacy violations. Do not collapse them into one score. Minimum release targets: 100% capability/validation tests; no out-of-scope action or unconsented upload in the test suite; at least 95% route precision on a held-out representative corpus for reviewed suggestions. Automatic routing remains disabled until its chosen category has at least 99% measured precision with sample size and uncertainty reported, plus deterministic policy checks. These are proposed gates, not achieved quality or guarantees.

Record OS, filesystem/volume type, runtime/library versions, fixture count, exact command, elapsed time and failures. Mocked providers establish contract behavior only; real model evaluations and packaged native checks must be reported separately. Keep raw document content out of default traces; store node IDs, timings, byte/token usage, decision/evidence IDs and errors. Default diagnostic retention: 30 days, configurable; do not prune unresolved recovery receipts. Clearing history warns about loss of recovery information and never removes user files.

## First implementation handoff

Implementation update, 29 November 2026: the first manual-preview slice is now present in `app/tasks/`, `app/task-editor.js`, and `app/task-editor.css`. It implements ordered first-match extension rules rather than a general DAG, metadata-only manual previews, per-file collision/error reporting, and persisted paused drafts. A small atomic JSON store is used only for drafts; the proposed transactional SQLite run journal remains deferred until a runtime with durable runs is built. There are no watch, schedule, AI, approval-execution or live mutation endpoints. Eight task fixture tests and the Electron task smoke pass on macOS; Windows and full accessibility validation remain open. See the implementation status in `PROJECT_PLAN.md` for coverage and limits.

Start with slices 0–1: versioned deterministic schema and pure interpreter, an extension-sort template, paused draft store, real step editor, and manual shadow preview. Acceptance example: choose three disposable files, route PDFs to an existing registered folder, show unchanged/skip/error branches and exact proposed paths, save/reopen the task, and prove no filesystem writes occurred outside the app's own draft store. Real AI, watching and live writes are later slices with separate evidence.

Work ownership when delegation is used: domain/runtime agent owns `app/tasks/` and engine tests; UX agent owns dedicated editor assets; operation-safety agent owns shared operation adapter and fixtures. Integrator owns main/preload/type integration and smoke tests. Coordinate before overlapping edits; no persistent agent is required for every role. The initial architecture review was read-only; backend and editor implementation were delegated in the subsequent implementation pass.
