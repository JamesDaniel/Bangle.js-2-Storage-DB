import { nowUtcMs } from "../core/dateUtils";
import { DB_ID, MAX_FILE_LINES } from "../core/types";

const PREFIX = DB_ID;
const POSTFIX = "csv";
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
 * Pure metadata and naming rules for a 0db storage file (`0db.<seq8>.<appId>.<namespace>.csv`).
 * Performs no flash I/O.
 */
export class ZeroDbFileMeta {
  static readonly PREFIX = PREFIX;
  static readonly POSTFIX = POSTFIX;

  readonly key: string;
  readonly appId: string;
  readonly namespace: string;
  timestampMs: number;
  filename: string;
  lineCount: number;

  constructor(appId: string, namespace: string) {
    if (!isValidSegment(appId, MAX_APP_LEN)) {
      throw new Error(`[${PREFIX}] invalid appId: ${appId}`);
    }
    if (!isValidSegment(namespace, MAX_NS_LEN)) {
      throw new Error(`[${PREFIX}] invalid namespace: ${namespace}`);
    }
    this.key = ZeroDbFileMeta.makeKey(appId, namespace);
    this.appId = appId;
    this.namespace = namespace;
    this.timestampMs = 0;
    this.filename = "";
    this.lineCount = 0;
    this.reset();
  }

  static makeKey(appId: string, namespace: string): string {
    return `${appId}.${namespace}`;
  }

  reset(): void {
    this.timestampMs = nowUtcMs();
    this.filename = `${PREFIX}.${formatSeq(this.timestampMs)}.${this.appId}.${this.namespace}.${POSTFIX}`;
    this.lineCount = 0;
  }

  incrementLineCount(count: number): void {
    this.lineCount += count;
  }

  isFull(): boolean {
    return this.lineCount >= MAX_FILE_LINES;
  }
}
