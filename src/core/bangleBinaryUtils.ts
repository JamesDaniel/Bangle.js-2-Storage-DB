import { BinCol } from "./types";

const ESCAPE_BYTE = 0xfe;
const FORBIDDEN_BYTE = 0xff;
const ESCAPED_ESCAPE = 0x00;
const ESCAPED_FORBIDDEN = 0x01;
const UINT32_MOD = 0x100000000;
const INT16_MIN = -32768;
const INT16_MAX = 32767;

/**
 * Appends a single byte to `out`, escaping `0xFE` and `0xFF` so `0xFF` (Espruino `StorageFile`
 * end-of-file marker) never appears in flash:
 * - `0xFE` -> `0xFE 0x00`
 * - `0xFF` -> `0xFE 0x01`
 */
export function pushEscapedByte(out: number[], byte: number): void {
  const b = byte & 0xff;
  if (b === ESCAPE_BYTE) {
    out.push(ESCAPE_BYTE, ESCAPED_ESCAPE);
  } else if (b === FORBIDDEN_BYTE) {
    out.push(ESCAPE_BYTE, ESCAPED_FORBIDDEN);
  } else {
    out.push(b);
  }
}

/**
 * Appends a 64-bit little-endian integer (exact up to `2^53 - 1`, e.g. Unix ms timestamps)
 * to `out` with `StorageFile`-safe byte escaping.
 */
export function writeInt64LE(out: number[], value: number): void {
  const low = value >>> 0;
  const high = Math.floor(value / UINT32_MOD) >>> 0;
  pushEscapedByte(out, low);
  pushEscapedByte(out, low >>> 8);
  pushEscapedByte(out, low >>> 16);
  pushEscapedByte(out, low >>> 24);
  pushEscapedByte(out, high);
  pushEscapedByte(out, high >>> 8);
  pushEscapedByte(out, high >>> 16);
  pushEscapedByte(out, high >>> 24);
}

/**
 * Appends a 16-bit signed little-endian integer (optionally scaled, clamped to `-32768..32767`)
 * to `out` with `StorageFile`-safe byte escaping.
 */
export function writeInt16LE(out: number[], value: number, scale: number = 1): void {
  let val = Math.round(value * scale);
  if (val < INT16_MIN) val = INT16_MIN;
  else if (val > INT16_MAX) val = INT16_MAX;
  pushEscapedByte(out, val);
  pushEscapedByte(out, val >> 8);
}

/**
 * Encodes a single column value into `out` according to its `BinCol` schema type.
 */
export function writeCol(out: number[], col: BinCol, value: number): void {
  if (col === "decimal3") {
    writeInt16LE(out, value, 1000);
  } else {
    writeInt16LE(out, value);
  }
}
