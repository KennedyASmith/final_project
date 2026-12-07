export interface FileEntry {
  path: string;
  name: string;
  isDirectory: boolean;
  isSymlink: boolean;
  size: number | null;
  modified: number | null;
  kind: string;
  error?: string;
}

export type ScanEvent =
  | { type: 'start'; path: string }
  | { type: 'chunk'; entries: FileEntry[] }
  | { type: 'end'; path: string; total: number; truncated: boolean }
  | { type: 'error'; path: string; error: string };

export type WatchEvent =
  | { type: 'invalidate' }
  | { type: 'error'; error: string };

export interface PreviewEntry { name: string; kind: string; isDirectory: boolean }
export interface PreviewSlide { number: number; text: string }
export type PreviewResult =
  | { type: 'folder'; entries: PreviewEntry[]; folders: number; files: number; limited: boolean }
  | { type: 'text'; text: string; truncated: boolean; encoding: string }
  | { type: 'image'; format: string; mime: string; dataUrl: string; width?: number; height?: number; animated?: boolean }
  | { type: 'audio' | 'video'; format: string; mime: string; dataUrl: string }
  | { type: 'pdf'; format: 'PDF'; fidelity: 'thumbnail'; size: number; thumbnailDataUrl?: string }
  | { type: 'document'; format: 'DOCX' | 'RTF'; fidelity: 'reduced'; text: string; truncated: boolean; title?: string; author?: string; thumbnailDataUrl?: string }
  | { type: 'presentation'; format: 'PPTX'; fidelity: 'reduced'; slideCount: number; slides: PreviewSlide[]; truncated: boolean; title?: string; author?: string; thumbnailDataUrl?: string }
  | { type: 'unsupported'; format?: string; reason: string }
  | { type: 'error'; code: 'invalid-format' | 'locked' | 'malformed' | 'access-denied' | 'missing'; systemCode?: 'EACCES' | 'EPERM' | 'ENOENT' | 'ENOTDIR'; message: string };

export interface FilemeadowAPI {
  chooseBackground(): Promise<string | null>;
  chooseSetupFolder(purpose?: 'startup'): Promise<string | null>;
  canOpenFolder(path: string): Promise<boolean>;
  getPlaces(): Promise<{
    home: string;
    startupFolder: string;
    places: Array<{ name: string; path: string; icon: string; group: string; driveLetter?: string; storage?: { total: number; free: number; used: number } | null }>;
    platform: string;
    separator: string;
  }>;
  getDrives(): Promise<Array<{ name: string; path: string; icon: string; group: string; driveLetter?: string; storage?: { total: number; free: number; used: number } | null }>>;
  getFavorites(): Promise<string[]>;
  getFavoriteDetails(): Promise<Array<{ path: string; name: string; isDirectory: boolean; isSymlink: boolean; kind: string; available: boolean }>>;
  setFavorite(path: string, favorite: boolean): Promise<string[]>;
  reorderFavorite(path: string, target: string, after: boolean): Promise<string[]>;
  importFavorites(paths: string[]): Promise<string[]>;
  completeDirectories(pathPrefix: string): Promise<string[]>;
  listChildren(path: string, query: string): Promise<FileEntry[]>;
  inspectFolder(path: string): Promise<{
    size: number;
    children: Array<{ name: string; isDirectory: boolean }>;
    contentsLimited: boolean;
    limited: boolean;
    incomplete: boolean;
  }>;
  localSummary(path: string | null): Promise<{ text: string; partial: boolean; evidence: Array<{ id: number; location: string; text: string }> } | { reason: string } | null>;
  previewFile(path: string): Promise<PreviewResult>;
  searchFolder(path: string, query: string, includeContents: boolean): Promise<{ entries: Array<FileEntry & { snippet?: string }>; skipped: number; limited: boolean } | null>;
  searchFileContents(paths: string[], query: string): Promise<Array<{ path: string; snippet: string }>>;
  analyzeStorage(path: string): Promise<{ files: Array<{ path: string; name: string; size: number; modified: number }>; inspected: number; denied: number; limited: boolean; totalBytes: number }>;
  systemIcon(path: string, size: 'small' | 'normal' | 'large'): Promise<string | null>;
  imageThumbnail(path: string, size: number): Promise<string | null>;
  videoThumbnail(path: string, size: number): Promise<string | null>;
  moveItem(source: string, destinationDirectory: string): Promise<{ status: 'moved' | 'unchanged'; source: string; destination: string }>;
  moveItems(sources: string[], destinationDirectory: string): Promise<Array<{ status: 'moved' | 'unchanged'; source: string; destination: string }>>;
  copyItems(sources: string[], destinationDirectory: string): Promise<Array<{ status: 'copied'; source: string; destination: string }>>;
  trashItem(source: string): Promise<'trashed' | 'canceled'>;
  renameItem(source: string, nextName: string): Promise<{ status: 'renamed' | 'unchanged'; source: string; destination: string }>;
  createFolder(parent: string, name: string): Promise<{ status: 'created'; destination: string }>;
  scan(path: string, onEvent: (event: ScanEvent) => void): () => void;
  watch(path: string, onEvent: (event: WatchEvent) => void): () => void;
  openPath(path: string): Promise<{ directory: boolean; path: string }>;
  openWith(path: string): Promise<string>;
  openFolderWindow(path: string): Promise<string>;
  copyPath(path: string): Promise<string>;
  revealPath(path: string): Promise<string>;
}

export interface AskSorloScope { folder?: string; files?: string[]; folders?: string[]; recursive?: boolean }
export interface AskSorloFilters { from?: string; to?: string; mode?: '' | 'anywhere' | 'headings' | 'names'; types?: string }
export interface AskSorloFile { path: string; name: string }
export interface AskSorloExcerpt { text: string; location: string; key: string; heading?: boolean }
export interface AskSorloSource extends AskSorloFile { id: number; excerpts: AskSorloExcerpt[] }
export interface AskSorloAnswer { label: string; text: string; sources: AskSorloSource[]; omitted?: number }
export interface AskSorloToolPreview { action: string; path: string; destination?: string; oldText?: string; newText?: string }
export interface AskSorloChange { id: string; summary: string; preview: AskSorloToolPreview; undoable: boolean; restoreHint?: string }
export interface AskSorloResult {
  matches: Array<AskSorloFile & { confidence: boolean; excerpts: AskSorloExcerpt[] }>;
  checked: AskSorloFile[];
  unchecked: Array<AskSorloFile & { reason: string }>;
  limited: boolean;
  find: boolean;
  breakdown: boolean;
  mode: 'anywhere' | 'headings' | 'names';
  topic: string;
}
export interface AskSorloAPI {
  session(conversation: string, previous?: { history: Array<{ role: 'user' | 'assistant'; content: string }> }): Promise<string[]>;
  settings(): Promise<{ providers: { openai: { configured: boolean; model: string }; claude: { configured: boolean; model: string }; chatgpt: { connected: boolean; email: string } } }>;
  signIn(): Promise<{ connected: boolean; email: string }>;
  cancelSignIn(): Promise<void>;
  signOut(): Promise<{ revoked: boolean }>;
  models(provider?: 'chatgpt' | 'ollama'): Promise<Array<{ id: string; name: string }>>;
  accountPage(provider: 'openai' | 'claude'): Promise<void>;
  configure(input: { provider?: 'openai' | 'claude'; apiKey?: string; clear?: boolean }): Promise<{ configured: boolean }>;
  send(request: string, token: string): Promise<AskSorloAnswer>;
  toolDecision(request: string, decision: 'once' | 'session' | 'apply' | 'deny'): Promise<void>;
  undoChange(change: string): Promise<{ summary: string }>;
  run(input: { id: string; conversation: string; question: string; scope: AskSorloScope; temporaryAccess?: boolean; model: 'openai' | 'chatgpt' | 'claude' | 'ollama'; modelName?: string; permissions: { read: boolean; create: boolean; edit: boolean; move: boolean; delete: boolean } }): Promise<{ result: AskSorloResult; searchedScope: AskSorloScope; review: { token: string; requestId: string; provider: string; model: string; body: unknown; sources: AskSorloSource[]; omitted: number; limited: boolean } }>;
  stop(request: string): Promise<void>;
  sourceStatus(paths: string[]): Promise<Array<'available' | 'missing' | 'unavailable'>>;
  onProgress(callback: (progress: { id: string; count: number }) => void): () => void;
  onToolRequest(callback: (request: { id: string; preview: AskSorloToolPreview; sessionAllowed: boolean }) => void): () => void;
  onToolComplete(callback: (result: { id: string; change: AskSorloChange }) => void): () => void;
}

declare global {
  interface Window { filemeadow: FilemeadowAPI; askSorlo?: AskSorloAPI; folderTasks?: FolderTasksAPI; sorloSettings: { get(): SorloPreferences; update(patch: Partial<SorloPreferences>): SorloPreferences; defaults: Readonly<SorloPreferences> } }
}

export interface FolderTaskRule {
  id: string;
  /** Lowercase extensions without dots, or '*' for all regular files. */
  extensions: string[];
  action: 'copy' | 'move' | 'rename' | 'unzip' | 'delete' | 'ai-action' | 'ai-categorize';
  /** AI Action settings only. Both permissions default to false. */
  prompt?: string;
  /** AI Categorize outputs and bounded response attempts. */
  categories?: { id: string; label: string }[];
  maxAttempts?: number;
  permissions?: { read: boolean; write: boolean };
  destination: string;
  /** Without filenameInput, Rename prepends this literal and retains the original filename and extension. */
  prefix: string;
  /** Draft text binding; AI execution is not connected. */
  filenameInput?: { nodeId: string | null; output: 'text'; preserveExtension: true; harness?: 'clean-name' | 'alphanumeric' | 'kebab-case' | 'snake-case'; maxAttempts?: number };
}

export type FolderTaskTrigger =
  | { type: 'manual' | 'folder-added' | 'file-added' | 'file-changed' | 'computer-startup' }
  | { type: 'daily'; time: string; timeZone: string }
  | { type: 'interval'; minutes: number };

export interface FolderTaskDraft {
  schemaVersion: 1;
  id?: string;
  revision?: number;
  updatedAt?: string;
  name: string;
  scope: string;
  trigger?: FolderTaskTrigger | null;
  /** Explicit canvas nodes; omitted on legacy drafts. */
  nodes?: string[];
  /** Folder-path variables expose a folder output; other variables and AI responses expose text. */
  dataNodes?: ({ id: string; type: 'ai-response'; name: string; prompt: string; permissions?: { read: boolean; write: boolean } } | { id: string; type: 'variable'; name: string; variable: 'file-count' | 'folder-name' | 'folder-path' | 'file-name' | 'file-stem' | 'file-extension' | 'file-path' })[];
  logicNodes?: ({ id: string; type: 'for-each-file'; name: string; maxItems: number } | { id: string; type: 'repeat'; name: string; count: number })[];
  conditions?: { id: string; type: 'match' | 'otherwise'; extensions: string[] }[];
  edges?: { from: string; to: string; branch?: 'match' | 'otherwise'; conditionId?: string; port?: 'body' | 'done' | 'file' | 'folder' | 'original' | 'copied' | `category:${string}`; input?: 'destination' }[];
  rules: FolderTaskRule[];
  mode: 'shadow';
  state: 'paused';
}

export interface FolderTaskPreviewResult {
  source: string;
  destination?: string;
  status: 'proposed' | 'skipped' | 'unchanged' | 'conflict' | 'error';
  action?: FolderTaskRule['action'];
  reason: string;
  ruleId?: string;
}

export interface FolderTasksAPI {
  list(): Promise<FolderTaskDraft[]>;
  save(draft: FolderTaskDraft): Promise<FolderTaskDraft>;
  preview(draft: FolderTaskDraft, samples: string[]): Promise<{
    status: 'previewed';
    results: FolderTaskPreviewResult[];
    summary: Record<FolderTaskPreviewResult['status'], number>;
  }>;
  /** Runs a task AI request through the configured Sorlo provider in the main process. */
  runAI(input: { provider: 'openai' | 'chatgpt' | 'claude' | 'ollama'; modelName?: string; prompt: string }): Promise<{ label: string; text: string; sources: unknown[] }>;
  pickFolder(): Promise<string | null>;
  pickSamples(scope: string): Promise<string[] | null>;
}

export interface SorloPreferences {
  layoutMode: 'comfortable-list' | 'compact-list' | 'medium-icons' | 'large-icons' | 'tree';
  sortKey: 'name' | 'modified' | 'kind' | 'size' | 'recent' | 'least';
  sortDirection: 'ascending' | 'descending';
  detailsWidth: number;
  startPane: 'assistant' | 'details' | 'notes';
  previewEnabled: boolean;
  thumbnails: boolean;
  saveChatHistory: boolean;
  aiReadEnabled: boolean;
  aiCreateEnabled: boolean;
  aiEditEnabled: boolean;
  aiMoveEnabled: boolean;
  aiDeleteEnabled: boolean;
  aiModel: 'openai' | 'chatgpt' | 'claude' | 'ollama';
  aiModelName: string;
  aiClaudeModelName: string;
  aiChatGPTModelName: string;
  aiOllamaModelName: string;
  autoSummary: boolean;
  aiMode: '' | 'anywhere' | 'headings' | 'names';
  aiRecursive: boolean;
  aiTypes: string;
  aiMaxAttempts: number;
}
