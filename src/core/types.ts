export const DB_ID = "0db";
export const FLUSH_BATCH_SIZE = 20;
export const MAX_FILE_LINES = 1000;

export type FileFormat = "csv" | "bin";

export interface OpenFileMeta {
  flushedLines: number;
  bufferedLines: number;
}

export interface StorageMeta {
  totalMb: number;
  freeWritableMb: number;
  usedMb: number;
  garbageMb: number;
  freeAfterCompactMb: number;
  openFiles: Record<string, OpenFileMeta>;
}

export interface StorageDB {
  append(
    appId: string,
    namespace: string,
    row: number[],
    format?: FileFormat,
  ): boolean;
  deleteFiles(filenames: string[]): number;
  loadListOfAllFiles(): void;
  listSyncableFiles(): string[];
  getStorageMeta(): StorageMeta;
  compactStorage(): void;
}
