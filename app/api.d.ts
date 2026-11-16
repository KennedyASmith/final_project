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

export interface FilemeadowAPI {
  getPlaces(): Promise<{
    home: string;
    places: Array<{ name: string; path: string; icon: string; group: string; driveLetter?: string; storage?: { total: number; free: number; used: number } | null }>;
    platform: string;
    separator: string;
  }>;
  getDrives(): Promise<Array<{ name: string; path: string; icon: string; group: string; driveLetter?: string; storage?: { total: number; free: number; used: number } | null }>>;
  completeDirectories(pathPrefix: string): Promise<string[]>;
  listChildren(path: string, query: string): Promise<FileEntry[]>;
  systemIcon(path: string, size: 'small' | 'normal' | 'large'): Promise<string | null>;
  imageThumbnail(path: string, size: number): Promise<string | null>;
  videoThumbnail(path: string, size: number): Promise<string | null>;
  moveItem(source: string, destinationDirectory: string): Promise<{ status: 'moved' | 'unchanged'; source: string; destination: string }>;
  moveItems(sources: string[], destinationDirectory: string): Promise<Array<{ status: 'moved' | 'unchanged'; source: string; destination: string }>>;
  copyItems(sources: string[], destinationDirectory: string): Promise<Array<{ status: 'copied'; source: string; destination: string }>>;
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

declare global {
  interface Window { filemeadow: FilemeadowAPI }
}
