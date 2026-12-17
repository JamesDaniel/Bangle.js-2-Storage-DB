# Storage DB (`0db`)

A generic background CSV storage service for **Bangle.js 2** apps.

Because `0db.boot.js` starts with `0`, `bootupdate.js` orders it alphabetically before lettered app boot scripts in `.boot0`, making `global.DB` available to client apps on boot.

## API (`global.DB`)

- `DB.append(appId, namespace, row): boolean` — takes `row` as `(string | number)[]`, prepends UTC epoch milliseconds as the first column, buffers 20 rows in RAM before flushing whole batches to flash, and rotates to a new file after reaching `1000` lines. Throws if `appId`/`namespace` are invalid; returns `false` if a flush fails.
- `DB.deleteFiles(filenames): number` — erases the specified closed `0db` `StorageFile`s from flash, removes them from the in-memory file set, and returns how many were erased (active working files are skipped).
- `DB.loadListOfAllFiles(): void` — scans flash once for all `0db` StorageFiles (first chunks only) and refreshes the in-memory file set.
- `DB.listSyncableFiles(): string[]` — returns all closed `0db` filenames known in memory (excluding active working files) without touching flash.
- `DB.getStorageMeta(): StorageMeta` — returns `{ totalMb, freeWritableMb, usedMb, garbageMb, freeAfterCompactMb }` from `Storage.getStats()` in megabytes (3 decimal places) so an orchestrator can decide whether to sync, delete, or compact storage.
- `DB.compactStorage(): void` — releases cached active file handles and runs `require("Storage").compact()` to reclaim trash bytes.

## Filename Format

Files are stored directly on flash as:

`0db.<seq8>.<appId>.<namespace>.csv`

- `<seq8>` — 8-character zero-padded base-36 UTC millisecond creation timestamp (sorts chronologically in alphabetical order).
- `<appId>` — up to 4 characters (no `.` or control characters).
- `<namespace>` — up to 5 characters (no `.` or control characters).

## Uploading / Updating on Bangle.js 2

When updating `0db.boot.js` over the Espruino IDE / REPL, avoid running `load("bootupdate.js")` directly while client apps (like `bio`) are active—`load("bootupdate.js")` executes the old `.boot0` first and then overwrites it underneath running apps.

Instead, use:

1. Stop running apps and clear RAM:
   ```js
   reset()
   ```
2. Upload the new `dist/0db.boot.js` (and `dist/0db.info` if changed) to Storage.
3. Rebuild `.boot0` without executing the old `.boot0`, then boot cleanly:
   ```js
   eval(require("Storage").read("bootupdate.js"));load()
   ```
