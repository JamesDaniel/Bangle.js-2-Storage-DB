# Storage DB (`0db`)

A generic background CSV storage service for **Bangle.js 2** apps.

Because `0db.boot.js` starts with `0`, `bootupdate.js` orders it alphabetically before lettered app boot scripts in `.boot0`, making `global.DB` available to client apps on boot.

## API (`global.DB`)

- `DB.hasStorageSpace(): boolean` — returns `true` when free flash is at least 64 KB (after compacting or pruning oldest closed files if needed).
- `DB.append(appId, namespace, row, maxFileBytes?, maxTotalBytes?): boolean` — prepends UTC epoch milliseconds as the first column, buffers up to 20 rows in RAM, rotates files when `activeBytes >= maxFileBytes` (default `32 KB`, clamped to `<= maxTotalBytes / 2`), and prunes oldest closed files in that `(appId, namespace)` when total size reaches `maxTotalBytes` (default `3 MB`). Returns `false` and emits `0db:low_space` if global free storage drops below 64 KB or if `appId`/`namespace` are invalid.
- `DB.flush(appId?, namespace?, maxFileBytes?, maxTotalBytes?): boolean` — flushes buffered rows (and optionally updates `maxFileBytes`/`maxTotalBytes` in memory) for a stream, an app, or all open streams.
- `DB.close(appId?, namespace?): void` — flushes and releases file handles/buffers from RAM (also runs automatically on `E.on("kill")`).
- `DB.syncManifest(): void` — flushes all streams and prints `0DB:MANIFEST:{"files":[...]}` over `Bluetooth` (`complete` is inferred when a file is no longer active).
- `DB.syncFile(filename): void` — streams a `StorageFile` over `Bluetooth` (`0DB:BEGIN:<size>`, piped data, `0DB:EOF`).
- `DB.deleteUpTo(filename): number` — erases all closed `0db` CSV files in the same `(appId, namespace)` with sequence `<=` `filename` and prints `0DB:DEL:<count>`.

## Filename Format

Files are stored directly on flash as:

`0db.<seq8>.<appId>.<namespace>.csv`

- `<seq8>` — 8-character zero-padded base-36 UTC millisecond creation timestamp (sorts chronologically in alphabetical order).
- `<appId>` — up to 4 characters (no `.` or control characters).
- `<namespace>` — up to 5 characters (no `.` or control characters).
