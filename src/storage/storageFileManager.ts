import { DB_ID, INDEX_PREFIX } from "../core/types";
import { isFileActive } from "../repos/streamRepo";

export const MAX_APP_LEN = 4;
export const MAX_NS_LEN = 5;
export const SEQ_LEN = 8;

export interface ParsedStorageFilename {
  appId: string;
  namespace: string;
  seqStr: string;
  timestampMs: number;
}

/**
 * Validates that a segment fits its max length and contains no dots or control characters
 * that would break filename parsing.
 */
export function isValidSegment(segment: string, maxLen: number): boolean {
  if (!segment || segment.length > maxLen) return false;
  for (let i = 0; i < segment.length; i++) {
    const code = segment.charCodeAt(i);
    if (code < 32 || segment[i] === ".") return false;
  }
  return true;
}

export function isValidAppId(appId: string): boolean {
  return isValidSegment(appId, MAX_APP_LEN);
}

export function isValidNamespace(namespace: string): boolean {
  return isValidSegment(namespace, MAX_NS_LEN);
}

/**
 * Formats a UTC millisecond timestamp as an 8-character zero-padded base-36 string.
 */
export function formatSeq(timestampMs: number): string {
  return ("00000000" + Math.floor(timestampMs).toString(36)).slice(-SEQ_LEN);
}

/**
 * Builds a filename of the form `0db.<seq8>.<appId>.<namespace>.csv`.
 */
export function buildFilename(appId: string, namespace: string, timestampMs: number): string {
  if (!isValidAppId(appId)) {
    throw new Error(`[${DB_ID}] invalid appId: ${appId}`);
  }
  if (!isValidNamespace(namespace)) {
    throw new Error(`[${DB_ID}] invalid namespace: ${namespace}`);
  }
  return `${DB_ID}.${formatSeq(timestampMs)}.${appId}.${namespace}.csv`;
}

/**
 * Creates a filename using the current (or provided) UTC millisecond timestamp in base-36.
 */
export function createNextFilename(
  appId: string,
  namespace: string,
  timestampMs?: number,
): string {
  return buildFilename(appId, namespace, timestampMs !== undefined ? timestampMs : Date.now());
}

/**
 * Parses a `0db.<seq8>.<appId>.<namespace>.csv` filename, or returns undefined if invalid.
 */
export function parseFilename(filename: string): ParsedStorageFilename | undefined {
  const parts = filename.split(".");
  if (parts.length !== 5 || parts[0] !== DB_ID || parts[4] !== "csv") {
    return undefined;
  }
  const seqStr = parts[1];
  const appId = parts[2];
  const namespace = parts[3];
  if (!isValidAppId(appId) || !isValidNamespace(namespace) || seqStr.length !== SEQ_LEN) {
    return undefined;
  }
  for (let i = 0; i < seqStr.length; i++) {
    const c = seqStr.charCodeAt(i);
    if (!((c >= 48 && c <= 57) || (c >= 97 && c <= 122))) {
      return undefined;
    }
  }
  return {
    appId,
    namespace,
    seqStr,
    timestampMs: parseInt(seqStr, 36),
  };
}

export function isStorageCsvFile(filename: string): boolean {
  return parseFilename(filename) !== undefined;
}

/**
 * Lists all unique 0db CSV filenames on flash, sorted alphabetically (which is oldest-first
 * because the zero-padded base-36 timestamp immediately follows `0db.`).
 */
export function listFiles(): string[] {
  const all = (require("Storage").list(/^0db\./) as string[] | undefined) || [];
  const uniqueNames: Record<string, boolean> = {};

  for (let i = 0; i < all.length; i++) {
    let fn = all[i];
    if (fn.length > 0) {
      const last = fn.charCodeAt(fn.length - 1);
      if (last < 32) {
        // StorageFile chunks are \x01, \x02, ...; skip chunks > 1 to avoid redundant parsing.
        if (last !== 1) continue;
        fn = fn.substring(0, fn.length - 1);
      }
    }
    if (isStorageCsvFile(fn)) {
      uniqueNames[fn] = true;
    }
  }

  const files = Object.keys(uniqueNames);
  files.sort();
  return files;
}

/**
 * Lists all unique 0db CSV filenames belonging to a specific (appId, namespace), sorted oldest-first.
 */
export function listFilesForNamespace(appId: string, namespace: string): string[] {
  return listFiles().filter((fn) => {
    const parsed = parseFilename(fn);
    return parsed !== undefined && parsed.appId === appId && parsed.namespace === namespace;
  });
}

const closedFileSizeCache: Record<string, number> = {};

export function clearFileSizeCache(): void {
  for (const k in closedFileSizeCache) {
    delete closedFileSizeCache[k];
  }
}

/**
 * Returns the byte length of a StorageFile, or 0 if it cannot be read.
 */
export function getFileSize(filename: string): number {
  const active = isFileActive(filename);
  if (!active && closedFileSizeCache[filename] !== undefined) {
    return closedFileSizeCache[filename];
  }
  try {
    const size = require("Storage").open(filename, "r").getLength() || 0;
    if (!active && size > 0) {
      closedFileSizeCache[filename] = size;
    }
    return size;
  } catch (_e) {
    return 0;
  }
}

/**
 * Returns total bytes stored across all files for a specific (appId, namespace).
 */
export function getNamespaceTotalBytes(appId: string, namespace: string): number {
  const files = listFilesForNamespace(appId, namespace);
  let total = 0;
  for (let i = 0; i < files.length; i++) {
    total += getFileSize(files[i]);
  }
  return total;
}

/**
 * Returns closed 0db CSV files eligible for pruning, ordered oldest-first.
 */
export function getOldestPrunableFiles(): string[] {
  return listFiles().filter((fn) => !isFileActive(fn));
}

/**
 * Returns closed 0db CSV files for a specific (appId, namespace) eligible for pruning, oldest-first.
 */
export function getOldestPrunableFilesForNamespace(appId: string, namespace: string): string[] {
  return listFilesForNamespace(appId, namespace).filter((fn) => !isFileActive(fn));
}

/**
 * Returns true when a 0db CSV file is no longer active and can be marked complete.
 */
export function isFileReadyToComplete(filename: string): boolean {
  return isStorageCsvFile(filename) && !isFileActive(filename);
}

/** Per-(appId, namespace) index file, e.g. `0db.idx.bio.hrm`. */
export function indexFilename(appId: string, namespace: string): string {
  return `${INDEX_PREFIX}.${appId}.${namespace}`;
}

function stripChunkSuffix(fn: string): string | undefined {
  if (fn.length === 0) return undefined;
  const last = fn.charCodeAt(fn.length - 1);
  if (last >= 32) return fn;
  return last === 1 ? fn.substring(0, fn.length - 1) : undefined;
}

/**
 * Lists index filenames (`0db.idx.<appId>.<namespace>`), optionally for one app / namespace.
 */
export function listIndexFiles(appId?: string, namespace?: string): string[] {
  const all = (require("Storage").list(/^0db\.idx\./) as string[] | undefined) || [];
  const unique: Record<string, boolean> = {};
  for (let i = 0; i < all.length; i++) {
    const fn = stripChunkSuffix(all[i]);
    if (!fn) continue;
    const parts = fn.split(".");
    if (parts.length !== 4) continue;
    if (appId !== undefined && parts[2] !== appId) continue;
    if (namespace !== undefined && parts[3] !== namespace) continue;
    unique[fn] = true;
  }
  const names = Object.keys(unique);
  names.sort();
  return names;
}

let indexBuilding = false;
let pendingIndexEntries: { filename: string; size: number }[] = [];

function writeIndexLines(idxName: string, lines: string[]): void {
  if (lines.length === 0) return;
  try {
    const idx = require("Storage").open(idxName, "a");
    for (let i = 0; i < lines.length; i++) {
      idx.write(lines[i]);
    }
  } catch (e) {
    console.log(`[${DB_ID}] index append error: ${e}`);
  }
}

function writeIndexEntry(filename: string, size: number): void {
  const parsed = parseFilename(filename);
  if (!parsed) return;
  writeIndexLines(indexFilename(parsed.appId, parsed.namespace), [`${filename},${size}\n`]);
}

/**
 * Records a CLOSED file in its namespace index. Only call once the file will never be appended
 * to again. While an index is being (re)built, entries are queued and written afterwards.
 */
export function appendIndexEntry(filename: string, size: number): void {
  if (!filename || size <= 0) return;
  if (indexBuilding) {
    pendingIndexEntries.push({ filename, size });
    return;
  }
  writeIndexEntry(filename, size);
}

export function beginIndexBuild(): void {
  indexBuilding = true;
}

/**
 * Ends an index build and writes entries queued while it was running. Files the build already
 * indexed are skipped to avoid duplicates.
 */
export function endIndexBuild(alreadyIndexed: Record<string, boolean>): void {
  indexBuilding = false;
  const pending = pendingIndexEntries;
  pendingIndexEntries = [];
  for (let i = 0; i < pending.length; i++) {
    if (!alreadyIndexed[pending[i].filename]) {
      writeIndexEntry(pending[i].filename, pending[i].size);
    }
  }
}

/**
 * Writes index lines to one index file using a single open handle (used by buildIndex).
 */
export function writeIndexEntries(idxName: string, entries: string[]): void {
  writeIndexLines(idxName, entries);
}

const lastFileMs: Record<string, number> = {};
const lastRowMs: Record<string, number> = {};

function loadStreamClock(appId: string, namespace: string): string {
  const key = `${appId}.${namespace}`;
  if (lastFileMs[key] === undefined) {
    const files = listFilesForNamespace(appId, namespace);
    let latest = 0;
    if (files.length > 0) {
      const parsed = parseFilename(files[files.length - 1]);
      if (parsed) latest = parsed.timestampMs;
    }
    lastFileMs[key] = latest;
    lastRowMs[key] = latest;
  }
  return key;
}

/**
 * Sanity check: returns false if `nowMs` is earlier than the newest row/file already recorded
 * for this stream (e.g. the clock was set backwards). Such rows must not be stored.
 */
export function acceptRowTime(appId: string, namespace: string, nowMs: number): boolean {
  const key = loadStreamClock(appId, namespace);
  if (nowMs < lastRowMs[key]) return false;
  lastRowMs[key] = nowMs;
  return true;
}

/**
 * Returns the timestamp to use for a new file: never earlier than, or equal to, the newest
 * existing file of this stream, so filenames are unique and strictly increasing.
 */
export function nextFileMs(appId: string, namespace: string, nowMs: number): number {
  const key = loadStreamClock(appId, namespace);
  const ms = nowMs > lastFileMs[key] ? nowMs : lastFileMs[key] + 1;
  lastFileMs[key] = ms;
  return ms;
}

/**
 * Erases a StorageFile from flash, falling back to Storage.erase().
 */
export function eraseFile(filename: string): boolean {
  delete closedFileSizeCache[filename];
  try {
    const f = require("Storage").open(filename, "r");
    if (f && typeof f.erase === "function") {
      f.erase();
    } else {
      require("Storage").erase(filename);
    }
    return true;
  } catch (_e) {
    try {
      require("Storage").erase(filename);
      return true;
    } catch (_e2) {
      return false;
    }
  }
}
