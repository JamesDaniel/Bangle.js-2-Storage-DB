import { nowUtcMs } from "../core/dateUtils";
import { BinSchema, DB_ID } from "../core/types";
import { BinFrameWriter } from "./binFrameWriter";
import { FileMeta } from "./fileMeta";

const MAX_FILE_BYTES = 64000;

/**
 * Manages flash file handles, flushing framed chunks, and file rotation for a single
 * `(appId, namespace)` binary `StorageFile` stream.
 */
export class BinFileWriter {
  readonly meta: FileMeta;
  private handle: StorageFile | undefined;
  private readonly frame: BinFrameWriter;

  constructor(appId: string, namespace: string, schema: BinSchema) {
    this.meta = new FileMeta(appId, namespace, schema);
    this.handle = undefined;
    this.frame = new BinFrameWriter(schema.cols);
  }

  private flush(): boolean {
    if (this.frame.isEmpty()) return true;

    try {
      const encoded = this.frame.encode();
      if (encoded === undefined) return false;

      if (!this.handle) {
        this.handle = require("Storage").open(this.meta.filename, "a");
      }
      this.handle.write(encoded);
      this.meta.incrementByteCount(encoded.length);
      this.frame.reset();
      return true;
    } catch (e) {
      console.log(`[${DB_ID}] bin flush error: ${e}`);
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
    if (this.meta.byteCount > 0) {
      this.rotate();
    }
    return true;
  }

  append(row: number[]): boolean {
    if (!this.frame.append(nowUtcMs(), row)) return false;

    if (!this.frame.isFull()) return true;

    if (!this.flush()) return false;
    if (this.meta.byteCount >= MAX_FILE_BYTES) {
      this.rotate();
    }
    return true;
  }
}
