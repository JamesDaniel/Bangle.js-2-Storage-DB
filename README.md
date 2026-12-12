# Storage DB (`0db`)

A generic background CSV storage service for **Bangle.js 2** apps.

Because `0db.boot.js` starts with `0`, `bootupdate.js` orders it alphabetically before lettered app boot scripts in `.boot0`, making `global.DB` available to client apps on boot.

## API (`global.DB`)

- `DB.hasStorageSpace(): boolean` — returns `true` when free flash is at least 64 KB.
- `DB.append(appId, namespace, row): boolean` — prepends UTC `HH:MM:SS` as the first column, buffers up to 20 rows in RAM, and rotates daily UTC files (`0db.<aN>.<fN>.YYYYMMDD.csv`). Returns `false` and emits `0db:low_space` if free storage drops below 64 KB.
- `DB.flush(appId?, namespace?): boolean` — flushes buffered rows for a stream, an app, or all open streams.
- `DB.close(appId?, namespace?): void` — flushes and releases file handles/buffers from RAM (also runs automatically on `E.on("kill")`).

## Metadata (`0db.meta.json`)

Maps each client `appId` (e.g. `a1`) and `namespace` (e.g. `f1`) to short file IDs so filenames stay well within the Bangle.js 2 `StorageFile` 27-character limit.
