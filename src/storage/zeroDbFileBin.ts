import { writeCol, writeInt64LE } from "../core/bangleBinaryUtils";
import { nowUtcMs } from "../core/dateUtils";
import { BinCol, BinSchema, DB_ID } from "../core/types";
import { ZeroDbFileMeta } from "./zeroDbFileMeta";

const FLUSH_BATCH_SIZE = 20;
const MAX_FILE_RECORDS = 1000;

/**
 * Encodes a timestamp (64-bit LE int, Unix ms) followed by row values encoded per `cols`
 * using `StorageFile`-safe byte escaping.
 */
function encodeRow(timestampMs: number, row: number[], cols: BinCol[]): string {
  const bytes: number[] = [];
  writeInt64LE(bytes, timestampMs);
  for (let i = 0; i < cols.length; i++) {
    writeCol(bytes, cols[i], row[i]);
  }
  return E.toString(bytes);
}

/**
 * Manages buffered binary appends, flushing, and file rotation for a single (appId, namespace) stream.
 */
export class ZeroDbFileBin {
  readonly meta: ZeroDbFileMeta;
  private handle: StorageFile | undefined;
  private buffer: string[];

  constructor(appId: string, namespace: string, schema: BinSchema) {
    this.meta = new ZeroDbFileMeta(appId, namespace, schema);
    this.handle = undefined;
    this.buffer = [];
  }

  private flush(): boolean {
    if (this.buffer.length === 0) return true;

    try {
      if (!this.handle) {
        this.handle = require("Storage").open(this.meta.filename, "a");
      }
      const recordCount = this.buffer.length;
      const chunk = this.buffer.join("");
      this.handle.write(chunk);
      this.meta.incrementRecordCount(recordCount);
      this.buffer = [];
      return true;
    } catch (e) {
      console.log(`[${DB_ID}] flush error: ${e}`);
      this.buffer = [];
      return false;
    }
  }

  private rotate(): void {
    this.handle = undefined;
    this.meta.reset();
  }

  releaseHandle(): void {
    this.handle = undefined;
  }

  getBufferedRecordCount(): number {
    return this.buffer.length;
  }

  append(row: number[]): boolean {
    const nowMs = nowUtcMs();
    this.buffer.push(encodeRow(nowMs, row, this.meta.cols!));

    if (this.buffer.length < FLUSH_BATCH_SIZE) return true;

    if (!this.flush()) return false;
    if (this.meta.recordCount >= MAX_FILE_RECORDS) {
      this.rotate();
    }
    return true;
  }
}
