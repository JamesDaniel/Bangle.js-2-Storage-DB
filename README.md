# Storage DB (`0db`)

A generic background CSV storage service for **Bangle.js 2** apps.

Because `0db.boot.js` starts with `0`, `bootupdate.js` orders it alphabetically before lettered app boot scripts in `.boot0`, making `global.DB` available to client apps on boot.

## API (`global.DB`)

- `DB.hasStorageSpace(): boolean` — returns `true` when free flash is at least 64 KB (after compacting or pruning oldest closed files if needed).
- `DB.append(appId, namespace, row, maxFileBytes?, maxTotalBytes?): boolean` — prepends UTC epoch milliseconds as the first column, buffers up to 20 rows in RAM, rotates files when `activeBytes >= maxFileBytes` (default `32 KB`, clamped to `<= maxTotalBytes / 2`), and prunes oldest closed files in that `(appId, namespace)` when total size reaches `maxTotalBytes` (default `3 MB`). Returns `false` and emits `0db:low_space` if global free storage drops below 64 KB or if `appId`/`namespace` are invalid.
- `DB.flush(appId?, namespace?, maxFileBytes?, maxTotalBytes?): boolean` — flushes buffered rows (and optionally updates `maxFileBytes`/`maxTotalBytes` in memory) for a stream, an app, or all open streams.
- `DB.close(appId?, namespace?): void` — flushes and releases file handles/buffers from RAM (also runs automatically on `E.on("kill")`).
- `DB.syncManifest(appId?, namespace?): void` — pauses background quota/compaction (3-minute sliding timeout, also ended by BLE disconnect), flushes and closes matching active files (new rows go to new files), and pipes the matching per-namespace index files `0db.idx.<appId>.<namespace>` (`filename,size\n` lines, closed files only) wrapped in `0DB:INDEX:BEGIN:<totalSize>` / `0DB:INDEX:END`.
- `DB.syncFile(filename): void` — resets the 3-minute pause and pipes `filename` over `Bluetooth` (`0DB:BEGIN:<size>` … `0DB:EOF`), or prints `0DB:SKIP` if missing/empty.
- `DB.buildIndex(appId?, namespace?): number` — erases and rebuilds the matching per-namespace index files from closed, non-empty `0db` CSV files on flash. Appends made during a build are queued and written afterwards. Run once after installing.
- `DB.deleteUpTo(filename): number` — erases only the files listed in that file's namespace index, in index order, up to and including `filename` (nothing is erased and `0DB:ERR:` is printed if it is not in the index), rebuilds that namespace index and prints `0DB:DEL:<count>`.

## Filename Format

Files are stored directly on flash as:

`0db.<seq8>.<appId>.<namespace>.csv`

- `<seq8>` — 8-character zero-padded base-36 UTC millisecond creation timestamp (sorts chronologically in alphabetical order).
- `<appId>` — up to 4 characters (no `.` or control characters).
- `<namespace>` — up to 5 characters (no `.` or control characters).


## Time sanity

`DB.append` silently drops rows whose time is earlier than the newest row/file already recorded for that `(appId, namespace)`, and new filenames are always strictly later than the newest existing file. The newest time is loaded from flash once per boot per stream, and is kept in RAM after that.
