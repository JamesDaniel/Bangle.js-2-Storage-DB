import { nowUtcMs } from "../core/dateUtils";
import { DB_ID, FLUSH_BATCH_SIZE } from "../core/types";
import { ZeroDbFileMeta } from "./zeroDbFileMeta";

/**
 * Manages buffered CSV appends, flushing, and file rotation for a single (appId, namespace) stream.
 */
export class ZeroDbFileCsv {
  readonly meta: ZeroDbFileMeta;
  private handle: StorageFile | undefined;
  private buffer: string[];

  constructor(appId: string, namespace: string) {
    this.meta = new ZeroDbFileMeta(appId, namespace, "csv");
    this.handle = undefined;
    this.buffer = [];
  }

  private flush(): boolean {
    if (this.buffer.length === 0) return true;

    try {
      if (!this.handle) {
        this.handle = require("Storage").open(this.meta.filename, "a");
      }
      const lineCount = this.buffer.length;
      const chunk = `${this.buffer.join("\n")}\n`;
      this.handle.write(chunk);
      this.meta.incrementLineCount(lineCount);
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

  getBufferLength(): number {
    return this.buffer.length;
  }

  append(row: number[]): boolean {
    const nowMs = nowUtcMs();
    this.buffer.push(`${nowMs},${row.join(",")}`);

    if (this.buffer.length < FLUSH_BATCH_SIZE) return true;

    if (!this.flush()) return false;
    if (this.meta.isFull()) {
      this.rotate();
    }
    return true;
  }
}
