import { BinCol } from "./types";

const ESCAPE_BYTE = 0xfe;
const FORBIDDEN_BYTE = 0xff;
const ESCAPED_ESCAPE = 0x00;
const ESCAPED_FORBIDDEN = 0x01;
const UINT32_MOD = 0x100000000;
const UINT8_MIN = 0;
const UINT8_MAX = 255;
const INT16_MIN = -32768;
const INT16_MAX = 32767;

/**
 * Returns the unescaped byte width of a single binary column type.
 */
export function colByteSize(col: BinCol): number {
  return col === "uint8" ? 1 : 2;
}

/**
 * Escapes `0xFE` (`0xFE 0x00`) and `0xFF` (`0xFE 0x01`) in `bytes` so Espruino's
 * `StorageFile` EOF marker (`0xFF`) never appears on flash.
 */
export function escapeBytes(bytes: Uint8Array): string {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === ESCAPE_BYTE) {
      out.push(ESCAPE_BYTE, ESCAPED_ESCAPE);
    } else if (b === FORBIDDEN_BYTE) {
      out.push(ESCAPE_BYTE, ESCAPED_FORBIDDEN);
    } else {
      out.push(b);
    }
  }
  return E.toString(out);
}

/**
 * Writes a 16-bit unsigned little-endian integer directly into `buf` at `offset`.
 * Returns the new offset.
 */
export function writeUint16LE(buf: Uint8Array, offset: number, value: number): number {
  const v = value & 0xffff;
  buf[offset] = v & 0xff;
  buf[offset + 1] = (v >>> 8) & 0xff;
  return offset + 2;
}

/**
 * Writes a 32-bit unsigned little-endian integer directly into `buf` at `offset`.
 * Returns the new offset.
 */
export function writeUint32LE(buf: Uint8Array, offset: number, value: number): number {
  const v = value >>> 0;
  buf[offset] = v & 0xff;
  buf[offset + 1] = (v >>> 8) & 0xff;
  buf[offset + 2] = (v >>> 16) & 0xff;
  buf[offset + 3] = (v >>> 24) & 0xff;
  return offset + 4;
}

/**
 * Writes a 64-bit little-endian integer (exact up to `2^53 - 1`, e.g. Unix ms timestamps)
 * directly into `buf` at `offset`. Returns the new offset.
 */
export function writeInt64LE(buf: Uint8Array, offset: number, value: number): number {
  const low = value >>> 0;
  const high = Math.floor(value / UINT32_MOD) >>> 0;
  buf[offset] = low & 0xff;
  buf[offset + 1] = (low >>> 8) & 0xff;
  buf[offset + 2] = (low >>> 16) & 0xff;
  buf[offset + 3] = (low >>> 24) & 0xff;
  buf[offset + 4] = high & 0xff;
  buf[offset + 5] = (high >>> 8) & 0xff;
  buf[offset + 6] = (high >>> 16) & 0xff;
  buf[offset + 7] = (high >>> 24) & 0xff;
  return offset + 8;
}

/**
 * Writes an 8-bit unsigned integer (rounded, clamped to `0..255`) directly into `buf`
 * at `offset`. Returns the new offset.
 */
export function writeUint8(buf: Uint8Array, offset: number, value: number): number {
  let val = Math.round(value);
  if (val < UINT8_MIN) val = UINT8_MIN;
  else if (val > UINT8_MAX) val = UINT8_MAX;
  buf[offset] = val & 0xff;
  return offset + 1;
}

/**
 * Writes a 16-bit signed little-endian integer (optionally scaled, clamped to `-32768..32767`)
 * directly into `buf` at `offset`. Returns the new offset.
 */
export function writeInt16LE(
  buf: Uint8Array,
  offset: number,
  value: number,
  scale: number = 1,
): number {
  let val = Math.round(value * scale);
  if (val < INT16_MIN) val = INT16_MIN;
  else if (val > INT16_MAX) val = INT16_MAX;
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >> 8) & 0xff;
  return offset + 2;
}

/**
 * Encodes a single column value directly into `buf` at `offset` according to its `BinCol`.
 * Returns the new offset.
 */
export function writeCol(
  buf: Uint8Array,
  offset: number,
  col: BinCol,
  value: number,
): number {
  return col === "uint8"
    ? writeUint8(buf, offset, value)
    : writeInt16LE(buf, offset, value, 1000);
}
