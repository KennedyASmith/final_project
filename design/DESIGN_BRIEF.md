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

The 29 November implementation follow-up restores the concept's graph-first composition: a dotted canvas, curved connectors with labeled branches, ports, compact node cards, and a right-side inspector. Use violet for the routing node, blue for destinations, green for the manual input and warm neutral for the unchanged fallback. The editor keeps only supported deterministic nodes active; the original concept's AI and automatic execution controls remain future work. Keep the accessible Steps view and direct node editing alongside pointer arrangement.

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


The December folder-task pass places the editor inside the main explorer frame with Places and Ask Sorlo still visible. Show the full task-folder path beneath the editable flow name. Scope the flow library to that folder and select the starting-event node when opening a flow. Event settings belong in the existing node inspector; event cards clearly say Draft until a background runtime exists. Keep the Back to files action and accessible Steps view available.

Fresh task canvases must be completely empty: no preset starting event, routing, destination, action, or fallback. The node toolbox is the entry point for building a flow one node at a time. Saved flows preserve only the nodes the user added. This supersedes the earlier default starting-event and routing template for new flows.

Multiple task flows for a folder share one dotted canvas. Use named sections with subtle dividers and an active-flow indicator; each section owns its starting event, conditions, actions, and connections. New flow adds an empty section. Selecting any section or node targets the shared inspector/toolbox to that flow. Keep other flows visible and retain their unsaved edits when changing the selection. Save and preview controls explicitly apply to the selected flow.

The toolbox uses a compact explorer-style category tree: Events, Conditions, and Actions, with indented full-width rows, small original icons, category color markers, counts, and an add indicator. Keep labels neutral, with color as a secondary cue. Search matches node names, descriptions, and useful synonyms across categories, temporarily revealing matching groups while retaining the user's normal expansion choices. Show the selected flow above the tree. Keep search mounted during canvas updates so typing retains focus. Use descriptions and explicit disabled reasons in tooltips; only the actual selected event receives an added checkmark.

Add a small circular + just beyond every nonterminal node's output edge, including unconnected outputs. Preserve its screen size while zooming so it stays usable. The + opens an adjacent, categorized picker to add and connect one downstream node, or attach an eligible unconnected node in the same flow. Keep the + available on connected outputs to create additional branches. Keep starting events as roots and Keep in place terminal. The picker supports keyboard navigation, Escape dismissal, and return focus to its source control.

For file-type condition nodes, put outcome selection directly inside the output + picker: When file type matches (with an extension field) or Otherwise, followed by next-action choices. Label the resulting connections with the selected file types or Otherwise. Make Keep in place available for Otherwise. Keep invalid-input feedback inside the picker, preserve keyboard input behavior in its select/text controls, and keep fallback action inspectors focused on the action rather than exposing a wildcard as an editable condition.

The toolbox now docks beneath the task pane, above its save/preview footer, while the node inspector remains to the right of the canvas. This supersedes the inspector-embedded category tree. Use clear icon tabs labeled Starting events, Conditions, and Actions, with category counts and a colored active indicator. Present compact node cards with distinctive original line icons, names, and short descriptions. Keep cross-type search and the active-flow target visible in the dock header; adapt that header to the actual dock width. Support keyboard tab navigation, preserve the selected type during edits, and allow collapsing the dock from the canvas toolbar.

Output + controls are compact 14px circles centered exactly on the node's right border at its vertical midpoint. They replace the larger detached circles. Preserve that edge anchoring during zoom and node movement, with visible keyboard focus.

Conditions belong visibly inside the Conditions node as individually selectable rows. Add condition inserts a row without creating an action. Each row has an edit affordance and an output + centered on its own right edge. Clicking the row opens its next-action picker; condition definition remains in the node/inspector rather than the picker. Wires originate from the row's port. Give the node a separate header for dragging, grow it to fit its rows, and scale row ports with the row spacing so neighboring controls do not overlap at reduced zoom. Preserve the bottom toolbox and independent flow sections.

Treat empty-grid dragging as a camera gesture, including when the graph fits on screen. Translate the grid with the graph and show the grabbing cursor during a pan. Left-drag on a node/header continues to arrange that node; row and + controls keep their click actions. Middle-drag pans anywhere. Retain a manually positioned camera during edits, offer focused-grid arrow navigation, and let Fit/Home restore the full view.

Omit small category/status subtitles on canvas nodes (Local rules, Shadow only, Starting event / Draft, Branch numbers, and the repeated Conditions label). Keep node titles, meaningful path/schedule descriptions, and editable condition rows. The pane-level draft status and inspector provide status/context without repeating it on every node.

Right-click canvas nodes for a compact Edit node/Delete node menu with icons; Conditions nodes also expose Add condition. On an embedded condition row, target the row with Edit condition/Delete condition. Keep deletion scoped to the clicked flow and remove only incident connections, retaining other nodes. Support keyboard menu invocation, arrow navigation, Escape focus return, and dismissal when the user pans or leaves the menu.

Add a Data icon tab beside Starting events, Conditions, and Actions. Its first node is AI Response, with an editable name and custom prompt. Treat its output as a reusable text value, separate from execution control. Rename exposes a labeled Filename input, chooses a local data source in its inspector, and offers an Add AI Response shortcut. Draw data bindings with a distinct dotted wire into that input. The producer's output + can choose an existing Rename or create one. Clearly describe generation as future Ask Sorlo behavior; do not display a fabricated response or imply files were read. Removing a producer must visibly disconnect its inputs rather than restoring another naming mode.


The bottom dock also includes distinct Logic and Variables icon tabs. Logic offers For each file and Repeat, with configurable bounds and selectable body/after-loop rows; their small + controls sit on the node edge. Loops are declarative containers rather than feedback wires. Variables provides File count, Folder name, File name, File stem, File extension, Folder path, and File path. Keep variable outputs separate from control flow and reuse the data-to-Filename binding UI. File count means direct regular files; current-file values require a flow or loop context. Explain pending runtime support in settings without fabricating values. Retain AI Response under Data. The six tabs preserve search and keyboard navigation.


Rename's data input settings include a Text harness selector with Clean words, Letters and numbers only, Hyphenated name, and Underscored name. Keep a clear description of permitted characters beside the selector and offer a local Try sample text field with an accessible live result/error. Format only the name stem, retaining the original extension separately. Save the harness on the receiving input so the same AI response can serve different naming requirements. Sample text is transient and must never imply an AI response was generated.


Output + activation now highlights and expands the bottom toolbox instead of showing a floating branch picker. Start on Actions and identify the originating node and selected condition/loop output in the dock header. Keep that target while searching or switching tabs; selecting a compatible item adds and connects it once. Disable incompatible nodes with a reason. Offer Cancel branch and Escape with focus returned to the originating +. Show existing connection targets within the dock. Use a persistent outline, explicit target text, and a pressed state on the selected +; no animation is needed.


Allow dragging an output + or port to an existing input port. Use a temporary curved wire, highlight compatible inputs, and snap to a nearby input while hovering. Keep separate flow and filename data inputs. Data outputs connect only to Rename's filename input; condition and loop outputs retain their row/port identity. Invalid drops leave the graph unchanged. A click on + continues to target the bottom toolbox; dragging must suppress that click. Escape and empty-grid drops cancel. Keep toolbox/inspector connection choices available for keyboard users.


Give every AI Response and AI Action its own AI permissions fieldset with independently labeled Read and Write checkboxes. Both start off. Describe Read as future access to files in the task folder and Write as permission to propose scoped changes that still require preview and confirmation. Keep the inactive-runtime explanation near the controls. Place AI Action in Actions, use the existing AI icon, provide an Action instructions field, and retain normal action branching/connection affordances. Do not present these settings as OS permissions or imply that saving runs AI.


Node settings use one compact horizontal icon/title row with a labeled delete icon. Avoid a separate overline, large badge, introductory copy, and duplicate remove button. Keep core fields and AI permissions visible; tuck connection shortcuts, sample text tools, and preview setup into native disclosures. Use small consistent field gaps and clear action roles: emphasized branch choice, dashed add affordances, quiet secondary navigation, selected condition pills, and destructive deletion. Retain accessible names, native disclosure keyboard behavior, and visible focus.


The toolbox has no visible title or total-node count. Its tabs and search share a single horizontal navigation row, with tabs scrolling on narrow panes and search staying alongside them. Show a separate compact target/cancel row only while choosing a branch. Preserve the accessible toolbox name, category counts, and search label.


Reduce the task pane header to the editable flow title and New Flow / Your Tasks buttons. Remove the product overline, folder subtitle, status row, and Back to files action from that header. Use a modest sans-serif title and compact vertical padding. Keep status feedback in the footer and folder information in Preview setup. Escape retains the unsaved-change-aware close behavior.


Float the canvas controls directly over the grid with no toolbar background, border, shadow, or button chrome. Retain visible focus and a distinct text weight for the selected view. Pass pointer gestures through empty toolbar space. Pinch-to-zoom should preserve the point beneath the gesture and zoom only the graph, leaving app chrome unchanged; retain existing buttons and Fit.


Place a compact, accessible Back to files arrow to the left of the task title. Sidebar folder/location selection should return to file view at the chosen destination. Apply the same unsaved-change decision as the back arrow: Keep editing cancels navigation; Discard closes the pane and continues. Keep the two right-side header actions unchanged.


File Added has distinct Added file and Folder output rows with independent edge + controls; Folder means its containing folder. File Changed follows the same pattern. Mark node and toolbox input contracts with compact File, Folder, or File / Folder labels. For each file is folder-only, Conditions and deterministic file actions are file-only, and loop body/after-loop outputs retain their file/folder meanings. Use identical compatibility rules for toolbox insertion and wire dragging; explain disabled choices and invalid drops. Preserve type information through generic flow nodes. Keep text data inputs separate from file/folder context.


Use Task: {folder path} as the task pane title. Keep flow-name editing in Your Tasks. Truncate long paths visually while retaining the full accessible text and tooltip.


Keep the file-view command bar compact and neutral, with consistent line icons and modest spacing. Use actual file-pane width to choose between icon-and-label commands and small icon-only buttons. Do not hide commands as the pane narrows; retain Sort/View and use horizontal overflow when necessary. Every icon-only control needs a tooltip, accessible name, and visible keyboard focus.


Remove the redundant folder summary/title row above the file list. Use the existing navigation/path and compact command bar for context and actions, retain accessible folder headings without consuming visual space, and keep status counts in the footer. Storage review belongs in the compact command bar.


File selection highlights use square corners across list, icon, tree, and secondary/docked views.


When multiple files are selected, use a uniform selection fill without a last-item focus frame, selection border, or accent edge. Retain single-item focus treatment and selection semantics.


Keep Duplicate tab and Search tabs out of the visible tab bar; retain their existing keyboard shortcuts and tab-menu actions.


In compact file panes, replace the folder search field with one search icon button. On activation, let search occupy the entire navigation row and hide the left navigation/path controls. Include a back arrow and Escape to collapse it while preserving the query. Keep Ctrl/Cmd+F usable, restore normal navigation on wide panes, and retain accessible labels and expanded-state semantics.


AI text harness settings include a compact numeric Attempt limit field (default 3, 1–100). Explain that the first response counts and exhaustion fails the step. Keep this receiver-specific setting alongside the harness selector, preserve it when reconnecting sources, and do not imply live generation is available before Ask Sorlo integration.


Show the right node inspector only while a node is selected. Empty-grid clicks clear selection; grid panning retains it. Start new/reopened panes unselected, and give the freed width back to the canvas. Keep folder-wide preview setup under Your Tasks rather than tying it to node selection.


Toolbox search is a small right-aligned icon. Activating it replaces the category tabs with a full-width field and back arrow. Back/Escape restores the tabs without clearing the query or selected branch. While tabs are hidden, show matching results across categories in the bounded dock result area. Preserve accessible expanded state and restore focus to the search icon on close.


Keep New Flow, Your Tasks, Save Flow, and Run Preview together at the top right. Remove the bottom status/action footer and its routine messages. Retain accessible status announcements and show actual errors only when they occur.


Toolbox cards can be dragged onto the grid. Show a transient placement outline in canvas coordinates, preserve the user's camera and other node positions, and add the new node where dropped. Flow sections own standalone drops; a selected output restricts the drop to that source flow and connects the new node. Retain click/keyboard insertion and enforce the same type/availability rules. Invalid/outside drops add nothing.


Move file uses a File input for the source and a distinct Destination Folder input for where it goes. Place the destination port beside a labeled bottom row and use a separate green dashed connection. Allow one event to provide both file and folder outputs to the same Move node. A folder's + should connect Move through that destination input. Show the bound source and disconnect control in settings, with literal path editing available only when unbound.


Copy file exposes Original file and Copied file as separate output rows with independent +/drag ports. Both are File values; preserve the distinction in branch labels and saved edges. The original refers to the source file and the copied value to the new destination file.


AI Categorize is a file-input action with a categorization prompt and user-named category rows. Begin with zero rows; provide Add category in the node and editable labels/deletion in settings. Each row has its own + and drag output, carrying the file through the selected category branch. Keep label edits separate from stable port IDs. The built-in category harness limits model output to the configured category choices and uses the editable attempt limit; Unknown is a deliberate category, not an automatic failure path. Retain per-node AI permissions and clear pending-runtime wording.


The AI categorization node is named AI Conditions and belongs in the Conditions toolbox tab. Keep existing saved IDs compatible.


Keep the Sorlo chat conversation header compact: a quiet history icon, modest sans-serif conversation title, and a small compose icon with New chat tooltip. Avoid duplicate visible New chat labels, circular outlined header buttons, serif subheadings, and a bordered header strip. Chat history uses flat rows with subdued dates and a narrow active marker. Keep accessible names and keyboard focus visible.


File details presents its actual preview as the top visual, then filename and metadata. Remove the File selection subtitle and Built-in preview section heading; avoid a duplicate large icon above a working preview. Use Chat, File details, Notes as the tab order, retaining notes and local summary controls under Notes.


Settings replaces the sidebar's Explorer prototype footer with a quiet gear and label. Use a Visual Studio-inspired options layout: search above a categorized left navigation and a scrollable right form, grouped File editor / Sorlo AI, compact labeled controls, restrained separators, local save status, and Reset section. Provide the same entry point in collapsed sidebars and Cmd/Ctrl+,. Only expose preferences connected to real behavior. Keep per-question filters and task-node permissions contextual; show current local processing limitations as informational text. Preserve native focus/Escape behavior and adapt the form to smaller windows.


Keep chat scope text and the filters/privacy disclosure out of the composer surface. Place a small settings gear immediately left of Send. Its popover holds model selection, Read/Write permissions, and per-question filters; it closes on Escape/outside click and returns focus on explicit close. Preserve explicit attachment chips and sourced answer context. Read must be honored at the backend, and unsupported write/model capabilities must remain visibly unavailable.


The chat composer + attaches the current eligible explorer file selection in one click, with no popup menu. Keep removable chips, deduplication, the attachment limit, clear disabled state, and Read permission enforcement.


Chat's one-click + accepts mixed file/folder selections. Label folder chips distinctly and use the existing Include subfolders control for recursive access. Explicit attachments must stay limited to those paths and roots, rather than silently adding the open folder. Preserve read permissions, limits, overlap deduplication, and missing/link feedback.


Chat now converses through OpenAI about explicitly attached files and folders, retaining scope across follow-ups. Replace search-specific filters and result language with context controls and source links. Keep provider and secure key setup in sidebar Settings. Before each cloud request, show a modal with the exact outgoing question, recent history, filenames and bounded excerpts, plus Cancel and Send to OpenAI. Preparing or cancelling sends nothing. Expose truncation and unreadable files without inventing a summary. Removing attachment scope does not erase prior conversational facts; the outgoing review must include history. Write remains unavailable.


Provider setup lives in Settings → Sorlo AI → Chat. Offer ChatGPT account, OpenAI API, and Claude API with one clearly labeled active provider and its model picker. Show Continue with ChatGPT, an account connection status, Cancel sign-in and Sign out for the documented browser OAuth flow. Show API account-page links and masked key entry for OpenAI/Claude API connections; never imply an API account-page visit alone connects Sorlo. Label Claude subscription sign-in as unavailable until its registered backend authorization exists. Keep credentials separate from local preferences/history. The per-turn review names the actual selected provider and shows its exact request payload.


Include Ollama · Local runtime beside hosted chat connections. Show installed models and a Refresh models button, explicit runtime address and no-key/no-sign-in guidance. Keep the local model preference separate from hosted choices. Explain that on-device processing requires choosing a local model; do not silently start a runtime, fetch a model or fall back to a cloud provider. Retain the same context review and provider-aware send label.


Preview permission failures should be recoverable pane states, with a clear operating-system access explanation and Retry preview. Distinguish denied access from moved/missing items and malformed documents. Retrying must target the still-selected item; preview UI must not imply Sorlo can grant OS access itself.


Read-only chat sends immediately from the composer, without a confirmation window, per the user's updated instruction. Keep explicit attachments and Read permission as scope controls. Optional Review context remains an inspection tool. Surface disabled Read, unavailable extraction, OS-denied access and empty context directly in chat rather than asking the model to explain absent content. This supersedes earlier outgoing-review modal guidance; filesystem-changing AI actions retain their own confirmation requirements.

The last onboarding tab introduces Ask Sorlo with short descriptive text beside an explicitly labeled example conversation, attachment chip, and source reference. Stack these on narrow screens. Show provider selection, the selected provider’s model picker, and connection controls directly below the introduction/preview in the same pane. Reuse Settings control builders and saved selections. Disclose immediate saving; clear credential inputs and cancel sign-in when leaving the tab. Keep provider setup optional and the example independent of actual file access or model requests.

Keep the Ask Sorlo description brief and place a single combined provider/model dropdown directly beneath it. Remove the separate model section and routine setup/privacy copy. Show connection controls inline only after a Set up… dropdown choice.

Settings is the single destination for application preferences; remove the header Display button and display tab. Group migrated controls into Appearance, Background, Startup & workspace, Sidebar, Folder views, Widgets, and Local summaries. Preserve live appearance changes and all existing pickers/save/reset controls; place Open Sorlo setup under Appearance.

Access locks must use the local surface’s theme foreground in list, icon, and chat attachment views. Task flows inherit the editor’s canvas, panel, text, selection, and accent tokens, including live theme changes and Match System. Preserve semantic node colors with contrasting light/dark tones.

Chat, including its composer, message bubbles, code blocks, links, Send/Stop states, and review/change dialogs, uses the editor theme tokens. Keep semantic success/warning/error colors legible in light and dark palettes; preserve existing permission and confirmation behavior.
