export const DB_ID = "0db";
export const INDEX_PREFIX = `${DB_ID}.idx`;
export const FLUSH_BATCH_SIZE = 20;
export const MIN_FREE_BYTES = 64 * 1024;
export const DEFAULT_MAX_FILE_BYTES = 32 * 1024;
export const DEFAULT_MAX_TOTAL_BYTES = 3 * 1024 * 1024;

export interface StorageDB {
  hasStorageSpace(): boolean;
  append(
    appId: string,
    namespace: string,
    row: string | (string | number)[],
    maxFileBytes?: number,
    maxTotalBytes?: number,
  ): boolean;
  flush(
    appId?: string,
    namespace?: string,
    maxFileBytes?: number,
    maxTotalBytes?: number,
  ): boolean;
  close(appId?: string, namespace?: string): void;
  syncManifest(appId?: string, namespace?: string): void;
  syncFile(filename: string): void;
  deleteUpTo(filename: string): number;
  buildIndex(appId?: string, namespace?: string): number;
}

export interface StreamState {
  appId: string;
  namespace: string;
  activeFilename: string;
  activeFile: StorageFile | undefined;
  activeBytes: number;
  maxFileBytes: number;
  maxTotalBytes: number;
  buffer: string[];
}
