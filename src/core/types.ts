export const DB_ID = "0db";

export type FileFormat = "csv" | "bin";

/**
 * Binary column encoding types for `format: "bin"` files (little-endian).
 * Every binary row is automatically prefixed with an 8-byte little-endian `int64` UTC ms timestamp.
 *
 * - `"uint8"`: 1-byte unsigned integer in `0 .. 255` (rounded and clamped).
 *   Examples: `0`, `72`, `100`, `220`. Good for HR (`bpm`, `confidence`), battery %.
 * - `"int16_3"`: 2-byte signed `int16` fixed-point decimal with 3 decimal places in `-32.768 .. 32.767`
 *   (stored as `Math.round(value * 1000)`, divide by `1000.0` when decoding).
 *   Examples: `0.012` -> `12`, `-0.985` -> `-985`, `1.234` -> `1234`, `14.502` -> `14502`.
 *   Good for accelerometer readings in g (`meanX/Y/Z`, `diffX/Y/Z`).
 */
export type BinCol = "uint8" | "int16_3";

export interface CsvSchema {
  format: "csv";
  cols?: BinCol[];
}

export interface BinSchema {
  format: "bin";
  cols: BinCol[];
}

export type FileSchema = CsvSchema | BinSchema;

export interface StorageMeta {
  totalMb: number;
  freeWritableMb: number;
  usedMb: number;
  garbageMb: number;
  freeAfterCompactMb: number;
}

export interface StorageDB {
  /**
   * Appends one numeric record to the `(appId, namespace, schema.format)` stream.
   * Automatically prepends the current UTC Unix timestamp in milliseconds as the first value.
   *
   * @param appId Short app identifier (1–4 chars, no dots or control chars), e.g. `"bio"`.
   * @param namespace Stream/sensor name (1–5 chars, no dots or control chars), e.g. `"accel"`, `"hrm"`.
   * @param row Numeric values to store; for `"bin"`, order and length must match `schema.cols`.
   * @param schema Storage format blueprint (define once as a module-level `const` to avoid per-call allocations).
   *   Defaults to `{ format: "csv" }`. For binary files pass `{ format: "bin", cols: [...] }`.
   * @returns `true` on success, `false` if a flash flush failed.
   */
  append(
    appId: string,
    namespace: string,
    row: number[],
    schema?: FileSchema,
  ): boolean;
  deleteFiles(filenames: string[]): number;
  loadListOfAllFiles(): void;
  listSyncableFiles(): string[];
  getStorageMeta(): StorageMeta;
  flushAll(): number;
  compactStorage(): void;
}
