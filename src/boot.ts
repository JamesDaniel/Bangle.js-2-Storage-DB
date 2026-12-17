import {
  append,
  compactStorage,
  deleteFiles,
  getStorageMeta,
  listSyncableFiles,
  loadListOfAllFiles,
  StorageDB,
} from "./db";

const db: StorageDB = {
  append,
  deleteFiles,
  loadListOfAllFiles,
  listSyncableFiles,
  getStorageMeta,
  compactStorage,
};

(global as unknown as { DB: StorageDB }).DB = db;
