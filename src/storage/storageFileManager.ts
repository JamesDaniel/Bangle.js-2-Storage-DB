import {
  CsvSchema,
  FileSchema,
  OpenFileMeta,
  StorageMeta,
} from "../core/types";
import { ZeroDbFileBin } from "./zeroDbFileBin";
import { ZeroDbFileCsv } from "./zeroDbFileCsv";
import { ZeroDbFileMeta } from "./zeroDbFileMeta";

type ZeroDbFile = ZeroDbFileCsv | ZeroDbFileBin;

const BYTES_PER_MB = 1024 * 1024;
const DEFAULT_SCHEMA: CsvSchema = { format: "csv" };
const files: Record<string, ZeroDbFile> = {};
const allFiles: Record<string, boolean> = {};

function bytesToMb(bytes: number): number {
  return Math.round((bytes / BYTES_PER_MB) * 1000) / 1000;
}

/**
 * Returns flash storage capacity, writable free space, live usage, garbage (trash) space,
 * and projected free space after compacting, all in megabytes (3 decimal places).
 */
export function getStorageMeta(): StorageMeta {
  const stats = require("Storage").getStats(undefined) as {
    totalBytes?: number;
    freeBytes?: number;
    fileBytes?: number;
    trashBytes?: number;
  };
  const totalBytes = stats.totalBytes || 0;
  const freeBytes = stats.freeBytes || 0;
  const fileBytes = stats.fileBytes || 0;
  const trashBytes = stats.trashBytes || 0;
  const openFiles: Record<string, OpenFileMeta> = {};
  for (const k in files) {
    const f = files[k];
    openFiles[k] = {
      flushedRecords: f.meta.recordCount,
      bufferedRecords: f.getBufferedRecordCount(),
    };
  }
  return {
    totalMb: bytesToMb(totalBytes),
    freeWritableMb: bytesToMb(freeBytes),
    usedMb: bytesToMb(fileBytes),
    garbageMb: bytesToMb(trashBytes),
    freeAfterCompactMb: bytesToMb(freeBytes + trashBytes),
    openFiles,
  };
}

/**
 * Erases the given StorageFiles from flash and removes them from the in-memory `allFiles` set.
 * Active working files are skipped and never deleted. Returns the number of files erased.
 */
export function deleteFiles(filenames: string[]): number {
  const active: Record<string, boolean> = {};
  for (const k in files) {
    active[files[k].meta.filename] = true;
  }

  let deleted = 0;
  for (let i = 0; i < filenames.length; i++) {
    const name = filenames[i];
    if (!name || active[name]) continue;
    try {
      require("Storage").open(name, "r").erase();
      delete allFiles[name];
      deleted++;
    } catch (_e) {
      delete allFiles[name];
    }
  }
  return deleted;
}

/**
 * Compacts flash storage to reclaim deleted/trash bytes.
 * Releases cached StorageFile handles first so active streams re-open at their new flash addresses.
 */
export function compactStorage(): void {
  for (const k in files) {
    files[k].releaseHandle();
  }
  require("Storage").compact();
}

/**
 * Scans flash once for all 0db StorageFiles (first chunks only) and refreshes the in-memory
 * `allFiles` set. Not called automatically on boot.
 */
export function loadListOfAllFiles(): void {
  for (const k in allFiles) {
    delete allFiles[k];
  }
  const raw = (require("Storage").list(/^0db\..*\x01$/) as string[] | undefined) || [];
  for (let i = 0; i < raw.length; i++) {
    allFiles[raw[i].slice(0, -1)] = true;
  }
}

/**
 * Returns all closed 0db filenames currently known in memory (excludes active working files).
 * Never touches flash storage.
 */
export function listSyncableFiles(): string[] {
  const active: Record<string, boolean> = {};
  for (const k in files) {
    active[files[k].meta.filename] = true;
  }
  const syncable: string[] = [];
  for (const name in allFiles) {
    if (!active[name]) {
      syncable.push(name);
    }
  }
  return syncable;
}

/**
 * Appends one numeric record to the `(appId, namespace, schema.format)` stream,
 * prepending UTC Unix milliseconds as the first value.
 *
 * Defaults to `{ format: "csv" }` when `schema` is omitted. For binary files, pass a
 * module-level `{ format: "bin", cols: [...] }` schema (see `BinCol` in `core/types.ts`).
 */
export function append(
  appId: string,
  namespace: string,
  row: number[],
  schema: FileSchema = DEFAULT_SCHEMA,
): boolean {
  const isBin = schema.format === "bin";
  const key = ZeroDbFileMeta.makeKey(appId, namespace, isBin ? "bin" : "csv");
  let file = files[key];
  if (!file) {
    file = isBin
      ? new ZeroDbFileBin(appId, namespace, schema)
      : new ZeroDbFileCsv(appId, namespace, schema);
    files[key] = file;
  }
  const prevName = file.meta.filename;
  const ok = file.append(row);
  if (ok && file.meta.filename !== prevName) {
    allFiles[prevName] = true;
  }
  return ok;
}
