import { FileFormat, StorageDB, StorageMeta } from "./core/types";
import {
  appendToFile,
  compactStorage as compact,
  deleteFiles as eraseFiles,
  getStorageMeta as readStorageMeta,
  listSyncableFiles as listSyncable,
  loadListOfAllFiles as loadAllFileNames,
} from "./storage/storageFileManager";

export type { FileFormat, StorageDB, StorageMeta };

export function append(
  appId: string,
  namespace: string,
  row: number[],
  format: FileFormat = "csv",
): boolean {
  return appendToFile(appId, namespace, row, format);
}

export function deleteFiles(filenames: string[]): number {
  return eraseFiles(filenames);
}

export function loadListOfAllFiles(): void {
  loadAllFileNames();
}

export function listSyncableFiles(): string[] {
  return listSyncable();
}

export function getStorageMeta(): StorageMeta {
  return readStorageMeta();
}

export function compactStorage(): void {
  compact();
}
