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
  | { type: 'error'; code: 'invalid-format' | 'locked' | 'malformed'; message: string };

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

export interface AskSorloScope { folder?: string; files?: string[]; recursive?: boolean }
export interface AskSorloFilters { from?: string; to?: string; mode?: '' | 'anywhere' | 'headings' | 'names'; types?: string }
export interface AskSorloFile { path: string; name: string }
export interface AskSorloExcerpt { text: string; location: string; key: string }
export interface AskSorloSource extends AskSorloFile { id: number; excerpts: AskSorloExcerpt[] }
export interface AskSorloAnswer { label: string; text: string; sources: AskSorloSource[]; omitted?: number }
export interface AskSorloResult {
  matches: Array<AskSorloFile & { confidence: boolean; excerpts: AskSorloExcerpt[] }>;
  checked: AskSorloFile[];
  unchecked: Array<AskSorloFile & { reason: string }>;
  limited: boolean;
  find: boolean;
  breakdown: boolean;
  mode: 'anywhere' | 'headings' | 'names';
}
export interface AskSorloAPI {
  settings(): Promise<{ configuredLocal: string | null; configuredHosted: string | null; permission: 'always' | 'conversation' | null }>;
  session(conversation: string): Promise<void>;
  revoke(): Promise<void>;
  run(input: { id: string; conversation: string; question: string; scope: AskSorloScope; filters: AskSorloFilters }): Promise<{ result: AskSorloResult; answer: AskSorloAnswer; canRedo: boolean }>;
  hostedPreview(request: string): Promise<{ token: string; provider: string; model: string; question: string; sources: AskSorloSource[]; omitted: number; permission: 'always' | 'conversation' | null } | null>;
  runHosted(request: string, token: string, permission: 'always' | 'conversation' | 'existing'): Promise<AskSorloAnswer>;
  stop(request: string, hostedOnly: boolean): Promise<void>;
  sourceStatus(paths: string[]): Promise<Array<'available' | 'missing' | 'unavailable'>>;
  onProgress(callback: (progress: { id: string; type: 'searching' | 'evidence'; count: number; ready?: boolean }) => void): () => void;
}

declare global {
  interface Window { filemeadow: FilemeadowAPI; askSorlo?: AskSorloAPI }
}
