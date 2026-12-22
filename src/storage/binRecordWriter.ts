import {
  colByteSize,
  writeCol,
  writeUint32LE,
} from "../core/bangleBinaryUtils";
import { BinCol } from "../core/types";

const DELTA_TIMESTAMP_BYTES = 4;

/**
 * Stateful binary record writer for a single frame cycle.
 *
 * Tracks `lastTimestampMs` across records in the current frame and encodes each record
 * as a 4-byte little-endian `uint32` millisecond delta followed by each column value
 * according to `cols`. Call `reset()` when starting a new frame.
 */
export class BinRecordWriter {
  private readonly cols: BinCol[];
  private readonly recordBytes: number;
  private lastTimestampMs: number | undefined;

  constructor(cols: BinCol[]) {
    this.cols = cols;
    let size = DELTA_TIMESTAMP_BYTES;
    for (let i = 0; i < cols.length; i++) {
      size += colByteSize(cols[i]);
    }
    this.recordBytes = size;
    this.lastTimestampMs = undefined;
  }

  encode(timestampMs: number, row: number[]): Uint8Array {
    let deltaMs = 0;
    if (this.lastTimestampMs === undefined) {
      this.lastTimestampMs = timestampMs;
    } else {
      const diff = timestampMs - this.lastTimestampMs;
      deltaMs = diff > 0 ? diff : 0;
      this.lastTimestampMs += deltaMs;
    }

    const bytes = new Uint8Array(this.recordBytes);
    let offset = writeUint32LE(bytes, 0, deltaMs);
    for (let i = 0; i < this.cols.length; i++) {
      offset = writeCol(bytes, offset, this.cols[i], row[i]);
    }
    return bytes;
  }

  reset(): void {
    this.lastTimestampMs = undefined;
  }
}
