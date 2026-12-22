import {
  escapeBytes,
  writeInt64LE,
  writeUint16LE,
  writeUint32LE,
} from "../core/bangleBinaryUtils";
import { BinCol, DB_ID } from "../core/types";
import { BinRecordWriter } from "./binRecordWriter";

const HEADER_BYTES = 10; // 2B byteLen (uint16 LE) + 8B baseTimestampMs (int64 LE)
const TRAILER_BYTES = 4; // 4B crc32 (uint32 LE)
const FLUSH_BYTE_SIZE = 2000;
const MIN_FREE_JSVARS = 500;

/**
 * Pure in-memory binary frame writer. Performs no flash I/O.
 *
 * Buffers delta-timestamped records until reaching `FLUSH_BYTE_SIZE`, then serializes a
 * single `StorageFile`-escaped frame:
 * `[byteLen (2B uint16 LE) | baseTimestampMs (8B int64 LE) | records | crc32 (4B uint32 LE)]`.
 */
export class BinFrameWriter {
  private readonly record: BinRecordWriter;
  private buffer: Uint8Array[];
  private bufferedBytes: number;
  private baseTimestampMs: number;

  constructor(cols: BinCol[]) {
    this.record = new BinRecordWriter(cols);
    this.buffer = [];
    this.bufferedBytes = 0;
    this.baseTimestampMs = 0;
  }

  private hasEnoughMemory(): boolean {
    const mem = process.memory(false) as { free?: number };
    return (mem.free || 0) >= MIN_FREE_JSVARS;
  }

  isEmpty(): boolean {
    return this.buffer.length === 0;
  }

  isFull(): boolean {
    return this.bufferedBytes >= FLUSH_BYTE_SIZE;
  }

  append(timestampMs: number, row: number[]): boolean {
    if (!this.hasEnoughMemory()) {
      console.log(`[${DB_ID}] bin append skipped: low memory`);
      return false;
    }

    if (this.buffer.length === 0) {
      this.baseTimestampMs = timestampMs;
    }

    const encoded = this.record.encode(timestampMs, row);
    this.buffer.push(encoded);
    this.bufferedBytes += encoded.length;
    return true;
  }

  /**
   * Serializes the buffered records into a `StorageFile`-escaped frame with a 10-byte header
   * (`byteLen` + `baseTimestampMs`) and 4-byte LE CRC32 trailer. Returns `undefined` if free
   * memory is too low.
   */
  encode(): string | undefined {
    if (!this.hasEnoughMemory()) {
      console.log(`[${DB_ID}] bin flush skipped: low memory`);
      return undefined;
    }

    const bodyLen = HEADER_BYTES + this.bufferedBytes;
    const frame = new Uint8Array(bodyLen + TRAILER_BYTES);
    let offset = writeUint16LE(frame, 0, this.bufferedBytes);
    offset = writeInt64LE(frame, offset, this.baseTimestampMs);
    for (let i = 0; i < this.buffer.length; i++) {
      frame.set(this.buffer[i], offset);
      offset += this.buffer[i].length;
    }
    const crc = E.CRC32(frame.subarray(0, bodyLen)) as number;
    writeUint32LE(frame, bodyLen, crc);

    return escapeBytes(frame);
  }

  reset(): void {
    this.buffer = [];
    this.bufferedBytes = 0;
    this.baseTimestampMs = 0;
    this.record.reset();
  }
}
