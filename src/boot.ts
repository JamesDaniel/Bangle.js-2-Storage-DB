import {
  append,
  buildIndex,
  close,
  deleteUpTo,
  flush,
  hasStorageSpace,
  resetCache,
  StorageDB,
  syncFile,
  syncManifest,
} from "./db";
import { resumeSyncOps } from "./storage/storageManager";

const db: StorageDB = {
  hasStorageSpace,
  append,
  flush,
  close,
  syncManifest,
  syncFile,
  deleteUpTo,
  buildIndex,
};

function teardown(): void {
  close();
  resetCache();
  (E as unknown as { removeListener: (e: string, fn: () => void) => void }).removeListener(
    "kill",
    teardown,
  );
  if (typeof NRF !== "undefined" && typeof (NRF as unknown as { removeListener?: unknown }).removeListener === "function") {
    (NRF as unknown as { removeListener: (e: string, fn: () => void) => void }).removeListener(
      "disconnect",
      resumeSyncOps,
    );
  }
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
  if (typeof NRF !== "undefined") {
    NRF.on("disconnect", resumeSyncOps);
  }
}

init();
