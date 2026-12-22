import {
  CsvSchema,
  FileSchema,
  StorageMeta,
} from "../core/types";
import { BinFileWriter } from "./binFileWriter";
import { CsvFileWriter } from "./csvFileWriter";
import { FileMeta } from "./fileMeta";

type FileWriter = CsvFileWriter | BinFileWriter;

const BYTES_PER_MB = 1024 * 1024;
const DEFAULT_SCHEMA: CsvSchema = { format: "csv" };
const files: Record<string, FileWriter> = {};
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
  return {
    totalMb: bytesToMb(totalBytes),
    freeWritableMb: bytesToMb(freeBytes),
    usedMb: bytesToMb(fileBytes),
    garbageMb: bytesToMb(trashBytes),
    freeAfterCompactMb: bytesToMb(freeBytes + trashBytes),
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
 * Flushes all buffered records across every active stream to flash and rotates any non-empty
 * active files so they become immediately syncable. Returns the number of files closed.
 */
export function flushAll(): number {
  let closed = 0;
  for (const k in files) {
    const file = files[k];
    const prevName = file.meta.filename;
    const ok = file.flushAndRotate();
    if (ok && file.meta.filename !== prevName) {
      allFiles[prevName] = true;
      closed++;
    }
  }
  return closed;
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
  const raw =
    (require("Storage").list(/^0db\..*\.(csv|bin)\x01$/) as string[] | undefined) || [];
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
  const key = FileMeta.makeKey(appId, namespace, schema.format);
  let file = files[key];
  if (!file) {
    if (schema.format === "bin") {
      file = new BinFileWriter(appId, namespace, schema);
    } else {
      file = new CsvFileWriter(appId, namespace, schema);
    }
    files[key] = file;
  }
  const prevName = file.meta.filename;
  const ok = file.append(row);
  if (ok && file.meta.filename !== prevName) {
    allFiles[prevName] = true;
  }
  return ok;
}
