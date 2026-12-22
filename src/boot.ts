import { StorageDB } from "./core/types";
import {
  append,
  compactStorage,
  deleteFiles,
  flushAll,
  getStorageMeta,
  listSyncableFiles,
  loadListOfAllFiles,
} from "./storage/storageFileManager";

const db: StorageDB = {
  append,
  deleteFiles,
  loadListOfAllFiles,
  listSyncableFiles,
  getStorageMeta,
  flushAll,
  compactStorage,
};

(global as unknown as { DB: StorageDB }).DB = db;
