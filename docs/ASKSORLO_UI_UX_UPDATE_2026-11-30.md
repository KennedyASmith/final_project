# AskSorlo UI/UX update — 30 November 2026

## Summary

This pass makes chat feel like a direct extension of the open folder rather than a separate setup workflow. The composer is keyboard-first, scope is visible without demanding an extra choice, chat history is automatic, and the visual treatment is warmer and less box-heavy. The change remains read-only and local-only.

## Change log

### Composer and running state

- Enter sends the current message. Shift+Enter inserts a line break; IME composition is not interrupted.
- The composer now has one small icon control on its right edge. It shows an upward send arrow when idle and changes in place to a stop icon while a request is active.
- Stopping still calls the existing typed `ask:stop` boundary and records a visible stopped state instead of implying completion.
- The text area grows with multiline input up to a bounded height.

### Scope and attachments

- The initial question automatically searches the folder open in the active explorer pane.
- A reviewed result set remains the scope for conversational follow-ups, preserving the existing bounded follow-up behavior.
- The former **Use current folder** control was removed.
- **Attach selection** moved into a compact plus menu in the composer. Attached files remain removable chips and retain the existing 300-file cap.
- Sourced responses state the exact folder, subfolder mode, or selected files searched. Full folder paths remain visible rather than being represented only by a friendly folder name.

### Chat navigation and persistence

- The conversation dropdown was replaced with a generated title based on the first question, a small back button, and the existing **New chat** action.
- Back opens a dedicated list of all local chats, ordered by last update, with timestamps and a current-chat indicator.
- The manual Save/Unsave state and 30-day expiry were removed. Every non-empty chat auto-saves to the existing local profile storage.
- Delete chat remains available under **Search filters & privacy** and still requires confirmation.

### Visual tone

- User messages use content-fitting, rounded, light-green bubbles with a compact reply-tail corner.
- Assistant responses no longer use a surrounding chat bubble, keeping sources and excerpts visually open.
- Result-review summaries use a smaller secondary surface instead of a full message card.
- The composer, attachment chips, history rows, and supporting controls use softer radii and compact circular icon buttons.

## Safety and scope notes

- No filesystem write, delete, move, upload, or hosted-provider path was added.
- Search and attachments still pass through the existing typed AskSorlo IPC boundary.
- The UI reports the scope placed on each request; it does not infer a successful search before the backend returns a result.
- This pass does not establish Windows/macOS parity or advance the AI discovery phase gate.

## Validation

The following passed on macOS:

- Syntax checks for the updated UI, IPC, model, and smoke files.
- All 26 backend fixture tests.
- The focused AskSorlo Electron smoke with text fixtures, covering automatic open-folder scope, visible effective-scope disclosure, send-to-stop state changes, Enter versus Shift+Enter, local auto-save/history navigation, reviewed follow-ups, missing sources, and unchanged file fixtures.
- `git diff --check`.

The smoke emitted non-fatal Electron cache-directory warnings for its disposable profile. OCR was deliberately excluded with `--text-only`; Windows behavior and complete keyboard/screen-reader coverage remain unverified.
