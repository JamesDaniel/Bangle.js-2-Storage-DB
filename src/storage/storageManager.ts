import { formatUTCDate, parseDailyCsvDate } from "../core/dateUtils";
import { DB_ID, MIN_FREE_BYTES } from "../core/types";
import { removeCompletedFile, resetMetaCache } from "../repos/metaRepo";
import { clearAllStreams, invalidateOpenHandles, isFileActive } from "../repos/streamRepo";

let lowSpaceEmitted = false;

function emitLowSpace(freeBytes: number): void {
  (Bangle as unknown as { emit: (event: string, free: number) => void }).emit(
    `${DB_ID}:low_space`,
    freeBytes,
  );
}

export function resetLowSpaceState(): void {
  lowSpaceEmitted = false;
}

/**
 * Lists all unique 0db daily CSV filenames on flash, sorted chronologically (oldest date first).
 */
export function listDailyCsvFiles(): string[] {
  const all = (require("Storage").list() as string[] | undefined) || [];
  const uniqueNames: Record<string, boolean> = {};

  for (let i = 0; i < all.length; i++) {
    let fn = all[i];
    if (fn.length > 0 && fn.charCodeAt(fn.length - 1) < 32) {
      fn = fn.substring(0, fn.length - 1);
    }
    if (parseDailyCsvDate(fn)) {
      uniqueNames[fn] = true;
    }
  }

  const files = Object.keys(uniqueNames);
  files.sort((a, b) => {
    const dateA = parseDailyCsvDate(a) || a;
    const dateB = parseDailyCsvDate(b) || b;
    if (dateA !== dateB) return dateA < dateB ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });

  return files;
}

function getOldestPrunableFiles(): string[] {
  const todayStr = formatUTCDate(new Date());
  return listDailyCsvFiles().filter((fn) => {
    const fileDate = parseDailyCsvDate(fn);
    return fileDate !== undefined && fileDate !== todayStr && !isFileActive(fn);
  });
}

function pruneOldestFile(): boolean {
  const candidates = getOldestPrunableFiles();
  if (candidates.length === 0) return false;

  const oldest = candidates[0];
  try {
    console.log(`[${DB_ID}] rolling prune: erasing oldest file ${oldest}`);
    const f = require("Storage").open(oldest, "r");
    if (f && typeof f.erase === "function") {
      f.erase();
    } else {
      require("Storage").erase(oldest);
    }
    removeCompletedFile(oldest);
    return true;
  } catch (e) {
    console.log(`[${DB_ID}] error erasing ${oldest}: ${e}`);
    try {
      require("Storage").erase(oldest);
      removeCompletedFile(oldest);
      return true;
    } catch (_e2) {
      return false;
    }
  }
}

export function ensureSpace(): boolean {
  let free = require("Storage").getFree(false);

  // 1. Compact existing trash if it restores our reserve
  if (free < MIN_FREE_BYTES) {
    try {
      const stats = require("Storage").getStats(false) as
        | { freeBytes: number; trashBytes: number }
        | undefined;
      if (stats && stats.trashBytes > 4096 && stats.freeBytes + stats.trashBytes >= MIN_FREE_BYTES) {
        invalidateOpenHandles();
        resetMetaCache();
        require("Storage").compact();
        free = require("Storage").getFree(false);
      }
    } catch (e) {
      console.log(`[${DB_ID}] auto-compact error: ${e}`);
    }
  }

  // 2. Rolling FIFO: prune oldest past-day files and compact until reserve is met
  let pruneAttempts = 0;
  while (free < MIN_FREE_BYTES && pruneAttempts < 10) {
    pruneAttempts++;
    if (!pruneOldestFile()) break;

    try {
      invalidateOpenHandles();
      resetMetaCache();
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
