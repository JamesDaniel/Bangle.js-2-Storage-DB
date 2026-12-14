import { DB_ID } from "../core/types";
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
  const all = (require("Storage").list() as string[] | undefined) || [];
  const uniqueNames: Record<string, boolean> = {};

  for (let i = 0; i < all.length; i++) {
    let fn = all[i];
    if (fn.length > 0 && fn.charCodeAt(fn.length - 1) < 32) {
      fn = fn.substring(0, fn.length - 1);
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

/**
 * Returns the byte length of a StorageFile, or 0 if it cannot be read.
 */
export function getFileSize(filename: string): number {
  try {
    return require("Storage").open(filename, "r").getLength() || 0;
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

/**
 * Erases a StorageFile from flash, falling back to Storage.erase().
 */
export function eraseFile(filename: string): boolean {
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
