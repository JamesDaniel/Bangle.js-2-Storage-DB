import { formatUTCDate, parseDailyCsvDate } from "../core/dateUtils";
import { loadMeta, markFileCompleted } from "../repos/metaRepo";
import { listDailyCsvFiles } from "../storage/storageManager";

export function runSyncManifest(flushAll: () => boolean): void {
  flushAll();

  const names = listDailyCsvFiles();
  const todayStr = formatUTCDate(new Date());
  const meta = loadMeta();
  const files: { name: string; size: number; complete: boolean }[] = [];

  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const fileDate = parseDailyCsvDate(name);
    if (fileDate && fileDate < todayStr && !(meta.completed && meta.completed[name])) {
      markFileCompleted(name);
    }
    const complete = !!(meta.completed && meta.completed[name]);
    try {
      const size = require("Storage").open(name, "r").getLength() || 0;
      files.push({ name, size, complete });
    } catch (_e) {
      files.push({ name, size: 0, complete });
    }
  }

  Bluetooth.println(`0DB:MANIFEST:${JSON.stringify({ meta, files })}`);
}

export function syncFile(filename: string): void {
  try {
    const f = require("Storage").open(filename, "r");
    const size = f.getLength() || 0;
    Bluetooth.println(`0DB:BEGIN:${size}`);
    if (size === 0) {
      Bluetooth.println("0DB:EOF");
      return;
    }
    // Use Espruino's native C-level pipe so BLE TX flow control is handled automatically.
    f.pipe(Bluetooth, {
      chunkSize: 128,
      end: false,
      complete: () => {
        Bluetooth.println("0DB:EOF");
      },
    });
  } catch (e) {
    Bluetooth.println(`0DB:ERR:${e}`);
  }
}
