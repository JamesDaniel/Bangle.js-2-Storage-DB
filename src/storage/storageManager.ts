import { DB_ID, MIN_FREE_BYTES } from "../core/types";
import { clearAllStreams, invalidateOpenHandles } from "../repos/streamRepo";
import {
  eraseFile,
  getFileSize,
  getNamespaceTotalBytes,
  getOldestPrunableFiles,
  getOldestPrunableFilesForNamespace,
} from "./storageFileManager";

const SYNC_PAUSE_MS = 3 * 60 * 1000;
let lowSpaceEmitted = false;
let syncOpsPaused = false;
let syncPauseTimer: ReturnType<typeof setTimeout> | undefined;

export function pauseSyncOps(): void {
  syncOpsPaused = true;
  if (syncPauseTimer !== undefined) {
    clearTimeout(syncPauseTimer);
  }
  syncPauseTimer = setTimeout(resumeSyncOps, SYNC_PAUSE_MS);
}

export function resumeSyncOps(): void {
  syncOpsPaused = false;
  if (syncPauseTimer !== undefined) {
    clearTimeout(syncPauseTimer);
    syncPauseTimer = undefined;
  }
}

function emitLowSpace(freeBytes: number): void {
  (Bangle as unknown as { emit: (event: string, free: number) => void }).emit(
    `${DB_ID}:low_space`,
    freeBytes,
  );
}

export function resetLowSpaceState(): void {
  lowSpaceEmitted = false;
}

function pruneOldestStorageFile(): boolean {
  const candidates = getOldestPrunableFiles();
  if (candidates.length === 0) return false;

  const oldest = candidates[0];
  console.log(`[${DB_ID}] rolling prune: erasing oldest file ${oldest}`);
  return eraseFile(oldest);
}

/**
 * Enforces the per-namespace storage ceiling by erasing the oldest closed files
 * belonging only to `(appId, namespace)` until total bytes are below `maxTotalBytes`.
 */
export function enforceNamespaceQuota(
  appId: string,
  namespace: string,
  maxTotalBytes: number,
): void {
  if (syncOpsPaused) return;
  let total = getNamespaceTotalBytes(appId, namespace);
  if (total < maxTotalBytes) return;

  let attempts = 0;
  while (total >= maxTotalBytes && attempts < 20) {
    attempts++;
    const candidates = getOldestPrunableFilesForNamespace(appId, namespace);
    if (candidates.length === 0) break;

    const oldest = candidates[0];
    const size = getFileSize(oldest);
    console.log(`[${DB_ID}] namespace prune (${appId}.${namespace}): erasing ${oldest}`);
    if (!eraseFile(oldest)) break;

    total -= size;
  }
}

export function ensureSpace(): boolean {
  let free = require("Storage").getFree(false);
  if (syncOpsPaused) {
    if (free >= MIN_FREE_BYTES) return true;
    // Files erased by a sync leave "trash" that only compaction frees. Compaction is deferred
    // while paused, so count trash as available rather than failing (which makes the sensors
    // stop recording). The compaction itself runs on the first append after the pause ends.
    try {
      const stats = require("Storage").getStats(false) as
        | { freeBytes: number; trashBytes: number }
        | undefined;
      return !!stats && stats.freeBytes + stats.trashBytes >= MIN_FREE_BYTES;
    } catch (_e) {
      return false;
    }
  }

  // 1. Compact existing trash if it restores our reserve
  if (free < MIN_FREE_BYTES) {
    try {
      const stats = require("Storage").getStats(false) as
        | { freeBytes: number; trashBytes: number }
        | undefined;
      if (stats && stats.trashBytes > 4096 && stats.freeBytes + stats.trashBytes >= MIN_FREE_BYTES) {
        invalidateOpenHandles();
        require("Storage").compact();
        free = require("Storage").getFree(false);
      }
    } catch (e) {
      console.log(`[${DB_ID}] auto-compact error: ${e}`);
    }
  }

  // 2. Rolling FIFO: prune oldest closed files and compact until reserve is met
  let pruneAttempts = 0;
  while (free < MIN_FREE_BYTES && pruneAttempts < 10) {
    pruneAttempts++;
    if (!pruneOldestStorageFile()) break;

    try {
      invalidateOpenHandles();
      require("Storage").compact();
      free = require("Storage").getFree(false);
    } catch (e) {
      console.log(`[${DB_ID}] compact after prune error: ${e}`);
      break;
    }
  }

  if (free < MIN_FREE_BYTES) {
    clearAllStreams();
    if (!lowSpaceEmitted) {
      lowSpaceEmitted = true;
      emitLowSpace(free);
    }
    return false;
  }

  lowSpaceEmitted = false;
  return true;
}
