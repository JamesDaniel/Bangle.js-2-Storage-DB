export const DB_ID = "0db";
export const META_FILE = `${DB_ID}.meta.json`;
export const FLUSH_BATCH_SIZE = 20;
export const MIN_FREE_BYTES = 64 * 1024;
export const PARTITION_SEC = 1;

export interface StorageDB {
  hasStorageSpace(): boolean;
  append(
    appId: string,
    namespace: string,
    row: string | (string | number)[],
    intervalSec?: number,
  ): boolean;
  flush(appId?: string, namespace?: string): boolean;
  close(appId?: string, namespace?: string): void;
  syncManifest(): void;
  syncFile(filename: string): void;
}

export interface AppMeta {
  id: string;
  nextNsNum: number;
  namespaces: Record<string, string>;
}

export interface DbMeta {
  nextAppNum: number;
  apps: Record<string, AppMeta>;
  completed?: Record<string, boolean>;
}

export interface StreamState {
  appId: string;
  namespace: string;
  appShort: string;
  nsShort: string;
  activeFilename: string;
  activeFile: StorageFile | undefined;
  buffer: string[];
  lastRecordedSec: number;
}
