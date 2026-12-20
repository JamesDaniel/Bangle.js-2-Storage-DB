import { StorageDB } from "./core/types";
import {
  append,
  compactStorage,
  deleteFiles,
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
  compactStorage,
};

(global as unknown as { DB: StorageDB }).DB = db;
