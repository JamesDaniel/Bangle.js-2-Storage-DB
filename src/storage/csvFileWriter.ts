import { nowUtcMs } from "../core/dateUtils";
import { CsvSchema, DB_ID } from "../core/types";
import { FileMeta } from "./fileMeta";

const FLUSH_BATCH_SIZE = 20;
const MAX_FILE_RECORDS = 1000;

/**
 * Manages buffered CSV appends, flushing, and file rotation for a single `(appId, namespace)` stream.
 */
export class CsvFileWriter {
  readonly meta: FileMeta;
  private handle: StorageFile | undefined;
  private buffer: string[];

  constructor(appId: string, namespace: string, schema: CsvSchema = { format: "csv" }) {
    this.meta = new FileMeta(appId, namespace, schema);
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
      const chunk = `${this.buffer.join("\n")}\n`;
      this.handle.write(chunk);
      this.meta.incrementRecordCount(recordCount);
      this.meta.incrementByteCount(chunk.length);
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

  flushAndRotate(): boolean {
    if (!this.flush()) return false;
    if (this.meta.recordCount > 0) {
      this.rotate();
    }
    return true;
  }

  append(row: number[]): boolean {
    const nowMs = nowUtcMs();
    this.buffer.push(`${nowMs},${row.join(",")}`);

    if (this.buffer.length < FLUSH_BATCH_SIZE) return true;

    if (!this.flush()) return false;
    if (this.meta.recordCount >= MAX_FILE_RECORDS) {
      this.rotate();
    }
    return true;
  }
}
