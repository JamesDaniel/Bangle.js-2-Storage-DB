import { nowUtcMs } from "../core/dateUtils";
import {
  BinCol,
  DB_ID,
  FileFormat,
  FileSchema,
} from "../core/types";

const PREFIX = DB_ID;
const MAX_APP_LEN = 4;
const MAX_NS_LEN = 5;
const SEQ_LEN = 8;

/**
 * Validates that a segment fits its max length and contains no dots or control characters
 * that would break filename parsing.
 */
function isValidSegment(segment: string, maxLen: number): boolean {
  if (!segment || segment.length > maxLen) return false;
  for (let i = 0; i < segment.length; i++) {
    const code = segment.charCodeAt(i);
    if (code < 32 || segment[i] === ".") return false;
  }
  return true;
}

/**
 * Formats a UTC millisecond timestamp as an 8-character zero-padded base-36 string.
 */
function formatSeq(timestampMs: number): string {
  return (`00000000${timestampMs.toString(36)}`).slice(-SEQ_LEN);
}

/**
 * Pure metadata and naming rules for a 0db storage file (`0db.<seq8>.<appId>.<namespace>.<format>`).
 * Performs no flash I/O.
 */
export class FileMeta {
  static readonly PREFIX = PREFIX;

  readonly key: string;
  readonly appId: string;
  readonly namespace: string;
  readonly format: FileFormat;
  readonly cols: BinCol[] | undefined;
  timestampMs: number;
  filename: string;
  recordCount: number;
  byteCount: number;

  constructor(appId: string, namespace: string, schema: FileSchema) {
    if (!isValidSegment(appId, MAX_APP_LEN)) {
      throw new Error(`[${PREFIX}] invalid appId: ${appId}`);
    }
    if (!isValidSegment(namespace, MAX_NS_LEN)) {
      throw new Error(`[${PREFIX}] invalid namespace: ${namespace}`);
    }
    this.key = FileMeta.makeKey(appId, namespace, schema.format);
    this.appId = appId;
    this.namespace = namespace;
    this.format = schema.format;
    this.cols = schema.cols;
    this.timestampMs = 0;
    this.filename = "";
    this.recordCount = 0;
    this.byteCount = 0;
    this.reset();
  }

  static makeKey(appId: string, namespace: string, format: FileFormat): string {
    return `${appId}.${namespace}.${format}`;
  }

  reset(): void {
    this.timestampMs = nowUtcMs();
    this.filename = `${PREFIX}.${formatSeq(this.timestampMs)}.${this.appId}.${this.namespace}.${this.format}`;
    this.recordCount = 0;
    this.byteCount = 0;
  }

  incrementRecordCount(count: number): void {
    this.recordCount += count;
  }

  incrementByteCount(bytes: number): void {
    this.byteCount += bytes;
  }
}
