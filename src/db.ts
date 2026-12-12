import { getDailyFilename, pad2, toUTC } from "./core/dateUtils";
import { DB_ID, FLUSH_BATCH_SIZE, PARTITION_SEC, StorageDB, StreamState } from "./core/types";
import { markFileCompleted, resetMetaCache } from "./repos/metaRepo";
import {
  deleteStreamByKey,
  getOrCreateStream,
  getStreamByKey,
  getStreamKeys,
  matchesStream,
} from "./repos/streamRepo";
import { ensureSpace, resetLowSpaceState } from "./storage/storageManager";
import { runSyncManifest, syncFile } from "./sync/sync";

export type { StorageDB };
export { syncFile };

function flushStream(state: StreamState, date?: Date): boolean {
  if (state.buffer.length === 0) return true;
  if (!ensureSpace()) return false;

  try {
    const filename =
      state.activeFilename || getDailyFilename(state.appShort, state.nsShort, date || new Date());
    if (!state.activeFile || filename !== state.activeFilename) {
      state.activeFilename = filename;
      state.activeFile = require("Storage").open(filename, "a");
    }
    state.activeFile.write(`${state.buffer.join("\n")}\n`);
    state.buffer = [];
    return true;
  } catch (e) {
    console.log(`[${DB_ID}] flush error: ${e}`);
    state.buffer = [];
    return false;
  }
}

export function hasStorageSpace(): boolean {
  return ensureSpace();
}

export function append(
  appId: string,
  namespace: string,
  row: string | (string | number)[],
  intervalSec?: number,
): boolean {
  if (!ensureSpace()) return false;

  const now = new Date();
  const nowSec = Math.floor(now.getTime() / 1000);
  const state = getOrCreateStream(appId, namespace);
  const interval = intervalSec && intervalSec > PARTITION_SEC ? intervalSec : PARTITION_SEC;

  if (state.lastRecordedSec >= 0 && nowSec < state.lastRecordedSec + interval) {
    return true;
  }
  state.lastRecordedSec = nowSec;

  const nextFilename = getDailyFilename(state.appShort, state.nsShort, now);

  if (!state.activeFilename) {
    state.activeFilename = nextFilename;
  } else if (nextFilename !== state.activeFilename) {
    const prevFilename = state.activeFilename;
    if (!flushStream(state)) return false;

    markFileCompleted(prevFilename);
    state.activeFilename = nextFilename;
    state.activeFile = undefined;
  }

  const utc = toUTC(now);
  const timeStr = `${pad2(utc.getHours())}:${pad2(utc.getMinutes())}:${pad2(utc.getSeconds())}`;
  const payload = typeof row === "string" ? row : row.join(",");
  state.buffer.push(`${timeStr},${payload}`);

  if (state.buffer.length >= FLUSH_BATCH_SIZE) {
    return flushStream(state, now);
  }
  return true;
}

export function flush(appId?: string, namespace?: string): boolean {
  if (!ensureSpace()) return false;

  let ok = true;
  const keys = getStreamKeys();
  for (let i = 0; i < keys.length; i++) {
    const state = getStreamByKey(keys[i]);
    if (state && matchesStream(state, appId, namespace)) {
      if (!flushStream(state)) ok = false;
    }
  }
  return ok;
}

export function close(appId?: string, namespace?: string): void {
  const keys = getStreamKeys();
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const state = getStreamByKey(key);
    if (!state) continue;
    if (matchesStream(state, appId, namespace)) {
      flushStream(state);
      state.activeFile = undefined;
      state.activeFilename = "";
      state.buffer = [];
      deleteStreamByKey(key);
    }
  }
}

export function syncManifest(): void {
  runSyncManifest(() => flush());
}

export function resetCache(): void {
  resetMetaCache();
  resetLowSpaceState();
}
