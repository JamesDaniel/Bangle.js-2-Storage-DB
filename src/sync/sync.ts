import {
  eraseFile,
  isFileReadyToComplete,
  listFiles,
  listFilesForNamespace,
  parseFilename,
} from "../storage/storageFileManager";

export function runSyncManifest(prepareSync: () => void): void {
  prepareSync();

  const names = listFiles();
  const files: { name: string; size: number; complete: boolean }[] = [];

  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    if (!isFileReadyToComplete(name)) continue;
    try {
      const size = require("Storage").open(name, "r").getLength() || 0;
      if (size > 0) {
        files.push({ name, size, complete: true });
      }
    } catch (_e) {
      // Skip unreadable file
    }
  }

  Bluetooth.println(`0DB:MANIFEST:${JSON.stringify({ files })}`);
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

export function deleteFilesUpTo(upToFilename: string): number {
  const target = parseFilename(upToFilename);
  if (!target) {
    Bluetooth.println(`0DB:ERR:invalid filename ${upToFilename}`);
    return 0;
  }

  const files = listFilesForNamespace(target.appId, target.namespace);
  let deleted = 0;
  for (let i = 0; i < files.length; i++) {
    const fn = files[i];
    const parsed = parseFilename(fn);
    if (parsed && parsed.seqStr <= target.seqStr && isFileReadyToComplete(fn)) {
      if (eraseFile(fn)) {
        deleted++;
      }
    }
  }

  Bluetooth.println(`0DB:DEL:${deleted}`);
  return deleted;
}
