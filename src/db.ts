import { StorageDB, StorageMeta } from "./core/types";
import {
  appendToFile,
  compactStorage as compact,
  deleteFiles as eraseFiles,
  getStorageMeta as readStorageMeta,
  listSyncableFiles as listSyncable,
  loadListOfAllFiles as loadAllFileNames,
} from "./storage/storageFileManager";

export type { StorageDB, StorageMeta };

export function append(
  appId: string,
  namespace: string,
  row: (string | number)[],
): boolean {
  return appendToFile(appId, namespace, row);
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
