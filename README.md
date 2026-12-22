# Storage DB (`0db`)

A generic background CSV and binary storage service for **Bangle.js 2** apps.

Because `0db.boot.js` starts with `0`, `bootupdate.js` orders it alphabetically before lettered app boot scripts in `.boot0`, making `global.DB` available to client apps on boot.

## API (`global.DB`)

- `DB.append(appId, namespace, row, schema?): boolean` — takes `row` as `number[]`, prepends UTC epoch milliseconds as the first value, buffers 20 records in RAM before flushing whole batches to flash, and rotates to a new file after reaching `1000` records. Throws if `appId`/`namespace` are invalid; returns `false` if a flush fails.
  - `schema` defaults to `{ format: "csv" }`. Define schemas once as module-level `const` objects to avoid per-sample allocations.
  - For binary files, pass `{ format: "bin", cols: [...] }`. Rows are buffered in RAM until reaching `2,000` bytes, then flushed as a framed `StorageFile` chunk (`[byteLen (2B uint16 LE) | baseTimestampMs (8B int64 LE) | records | crc32 (4B uint32 LE)]`, where each record starts with a 4B `uint32` LE ms delta from the previous timestamp, escaped with `0xFE` → `0xFE 0x00`, `0xFF` → `0xFE 0x01`) until the file reaches `64,000` bytes and rotates.

### Binary Column Types (`BinCol`)

| Type | Size | Range | Example Values | Typical Use |
| --- | --- | --- | --- | --- |
| `"uint8"` | 1 byte (`uint8`) | `0` to `255` (whole unsigned integers, rounded & clamped) | `0`, `72`, `100`, `220` | Heart rate (`bpm`, `confidence`), battery % |
| `"int16_3"` | 2 bytes (`int16`) | `-32.768` to `32.767` (3 decimal places; stored as `× 1000`, divide by `1000.0` on decode) | `0.012` → `12`, `-0.985` → `-985`, `1.234` → `1234`, `14.502` → `14502` | Accelerometer in g (`meanX/Y/Z`, `diffX/Y/Z`) |

- `DB.deleteFiles(filenames): number` — erases the specified closed `0db` `StorageFile`s from flash, removes them from the in-memory file set, and returns how many were erased (active working files are skipped).
- `DB.loadListOfAllFiles(): void` — scans flash once for all `0db` StorageFiles (first chunks only) and refreshes the in-memory file set.
- `DB.listSyncableFiles(): string[]` — returns all closed `0db` filenames known in memory (excluding active working files) without touching flash.
- `DB.getStorageMeta(): StorageMeta` — returns `{ totalMb, freeWritableMb, usedMb, garbageMb, freeAfterCompactMb }` from `Storage.getStats()` in megabytes (3 decimal places), so an orchestrator can decide whether to sync, delete, or compact storage.
- `DB.flushAll(): number` — flushes all buffered records across active streams to flash, rotates any non-empty files so they become syncable, and returns how many files were closed.
- `DB.compactStorage(): void` — releases cached active file handles and runs `require("Storage").compact()` to reclaim trash bytes.

## Filename Format

Files are stored directly on flash as:

`0db.<ts36>.<appId>.<namespace>.<format>` (`csv` or `bin`)

- `<ts36>` — 8-character zero-padded base-36 UTC Unix timestamp in milliseconds (sorts chronologically in alphabetical order).
- `<appId>` — up to 4 characters (no `.` or control characters).
- `<namespace>` — up to 5 characters (no `.` or control characters).

## Uploading / Updating on Bangle.js 2

1. Stop running apps and clear RAM (but runs .boot0)
   ```js
   reset()
   ```
2. Remove all listeners from reloaded .boot0
   ```js
   E.removeAllListeners()  // removes kill, init, errorFlag, etc.
   Bangle.removeAllListeners()  // removes HRM, accel, touch, lock, lcdPower, charging, etc.
   NRF.removeAllListeners()  // removes connect, disconnect, etc.
   clearInterval(); clearTimeout(); clearWatch();  // stops any active timers or button watches that might fire while bootupdate.js is rewriting .boot0.
   ```
3. Upload the new `dist/0db.boot.js` (and `dist/0db.info` if changed) to Storage.
4. Rebuild `.boot0` without executing the old `.boot0`.
   ```js
   eval(require("Storage").read("bootupdate.js"))
   ```
5. Cleanly boot
   ```js
   load()
   ```
