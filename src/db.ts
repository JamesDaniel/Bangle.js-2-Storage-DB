import {
  DB_ID,
  FLUSH_BATCH_SIZE,
  StorageDB,
  StreamState,
} from "./core/types";
import {
  deleteStreamByKey,
  getOrCreateStream,
  getStreamByKey,
  getStreamKeys,
  matchesStream,
} from "./repos/streamRepo";
import { createNextFilename, isValidAppId, isValidNamespace } from "./storage/storageFileManager";
import {
  enforceNamespaceQuota,
  ensureSpace,
  resetLowSpaceState,
} from "./storage/storageManager";
import { deleteFilesUpTo, runSyncManifest, syncFile } from "./sync/sync";

export type { StorageDB };
export { deleteFilesUpTo as deleteUpTo, syncFile };

function flushStream(state: StreamState): boolean {
  if (state.buffer.length === 0) return true;
  if (!ensureSpace()) return false;

  try {
    const filename =
      state.activeFilename || createNextFilename(state.appId, state.namespace);
    if (!state.activeFile || filename !== state.activeFilename) {
      state.activeFilename = filename;
      state.activeFile = require("Storage").open(filename, "a");
    }
    const chunk = `${state.buffer.join("\n")}\n`;
    state.activeFile.write(chunk);
    state.activeBytes += chunk.length;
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

function applyStreamLimits(
  state: StreamState,
  maxFileBytes?: number,
  maxTotalBytes?: number,
): void {
  if (maxTotalBytes !== undefined && maxTotalBytes > 0) {
    state.maxTotalBytes = maxTotalBytes;
  }
  if (maxFileBytes !== undefined && maxFileBytes > 0) {
    state.maxFileBytes = maxFileBytes;
  }
  // Ensure at least two files fit inside maxTotalBytes so closed files can always be pruned.
  const maxAllowedFileBytes = Math.max(1, Math.floor(state.maxTotalBytes / 2));
  if (state.maxFileBytes > maxAllowedFileBytes) {
    state.maxFileBytes = maxAllowedFileBytes;
  }
}

export function append(
  appId: string,
  namespace: string,
  row: string | (string | number)[],
  maxFileBytes?: number,
  maxTotalBytes?: number,
): boolean {
  if (!isValidAppId(appId) || !isValidNamespace(namespace)) return false;
  if (!ensureSpace()) return false;

  const nowMs = Math.floor(Date.now());
  const state = getOrCreateStream(appId, namespace);
  applyStreamLimits(state, maxFileBytes, maxTotalBytes);

  if (!state.activeFilename) {
    enforceNamespaceQuota(state.appId, state.namespace, state.maxTotalBytes);
    state.activeFilename = createNextFilename(state.appId, state.namespace, nowMs);
    state.activeBytes = 0;
  } else if (state.activeBytes >= state.maxFileBytes) {
    if (!flushStream(state)) return false;

    state.activeFile = undefined;
    state.activeFilename = "";
    state.activeBytes = 0;
    enforceNamespaceQuota(state.appId, state.namespace, state.maxTotalBytes);
    state.activeFilename = createNextFilename(state.appId, state.namespace, nowMs);
  }

  const payload = typeof row === "string" ? row : row.join(",");
  state.buffer.push(`${nowMs},${payload}`);

  if (state.buffer.length >= FLUSH_BATCH_SIZE) {
    return flushStream(state);
  }
  return true;
}

export function flush(
  appId?: string,
  namespace?: string,
  maxFileBytes?: number,
  maxTotalBytes?: number,
): boolean {
  if (!ensureSpace()) return false;

  let ok = true;
  const keys = getStreamKeys();
  for (let i = 0; i < keys.length; i++) {
    const state = getStreamByKey(keys[i]);
    if (state && matchesStream(state, appId, namespace)) {
      applyStreamLimits(state, maxFileBytes, maxTotalBytes);
      if (!flushStream(state)) ok = false;
      if (state.activeFilename && state.activeBytes >= state.maxFileBytes) {
        state.activeFile = undefined;
        state.activeFilename = "";
        state.activeBytes = 0;
        enforceNamespaceQuota(state.appId, state.namespace, state.maxTotalBytes);
      } else if (maxTotalBytes !== undefined && maxTotalBytes > 0) {
        enforceNamespaceQuota(state.appId, state.namespace, state.maxTotalBytes);
      }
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
      state.activeBytes = 0;
      state.buffer = [];
      deleteStreamByKey(key);
    }
  }
}

export function syncManifest(): void {
  runSyncManifest(() => {
    const keys = getStreamKeys();
    for (let i = 0; i < keys.length; i++) {
      const state = getStreamByKey(keys[i]);
      if (!state) continue;
      flushStream(state);
      // Detach the active file (keeping maxFileBytes/maxTotalBytes in RAM) so all existing
      // files are closed/complete for this sync and any new appends go to a fresh file.
      state.activeFile = undefined;
      state.activeFilename = "";
      state.activeBytes = 0;
    }
  });
}

export function resetCache(): void {
  resetLowSpaceState();
}
