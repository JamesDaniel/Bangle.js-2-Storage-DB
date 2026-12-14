import {
  append,
  close,
  deleteUpTo,
  flush,
  hasStorageSpace,
  resetCache,
  StorageDB,
  syncFile,
  syncManifest,
} from "./db";

const db: StorageDB = {
  hasStorageSpace,
  append,
  flush,
  close,
  syncManifest,
  syncFile,
  deleteUpTo,
};

function teardown(): void {
  close();
  resetCache();
  (E as unknown as { removeListener: (e: string, fn: () => void) => void }).removeListener(
    "kill",
    teardown,
  );
}

function init(): void {
  const prev = (global as unknown as { __0dbTeardown?: () => void }).__0dbTeardown;
  if (typeof prev === "function") {
    try {
      prev();
    } catch (_e) {
      // Ignore stale flash-mapped teardown from a replaced .boot0
    }
  }
  (global as unknown as { __0dbTeardown?: () => void }).__0dbTeardown = teardown;
  (global as unknown as { DB: StorageDB }).DB = db;

  E.on("kill", teardown);
}

init();
