import {
  beginIndexBuild,
  endIndexBuild,
  eraseFile,
  getFileSize,
  indexFilename,
  isFileReadyToComplete,
  listFiles,
  listIndexFiles,
  parseFilename,
  writeIndexEntries,
} from "../storage/storageFileManager";
import { pauseSyncOps } from "../storage/storageManager";

/**
 * Sends the per-namespace index files (`filename,size` lines) matching `appId` / `namespace`
 * (or all) as one stream: `0DB:INDEX:BEGIN:<totalBytes>`, the lines, `0DB:INDEX:END`.
 */
export function runSyncManifest(
  prepareSync: () => void,
  appId?: string,
  namespace?: string,
): void {
  pauseSyncOps();
  prepareSync();

  try {
    const handles: StorageFile[] = [];
    let total = 0;
    const names = listIndexFiles(appId, namespace);
    for (let i = 0; i < names.length; i++) {
      const f = require("Storage").open(names[i], "r");
      const size = f.getLength() || 0;
      if (size > 0) {
        total += size;
        handles.push(f);
      }
    }

    Bluetooth.println(`0DB:INDEX:BEGIN:${total}`);

    const pipeNext = (i: number): void => {
      if (i >= handles.length) {
        Bluetooth.println("0DB:INDEX:END");
        return;
      }
      // Native pipe handles BLE TX flow control.
      handles[i].pipe(Bluetooth, {
        chunkSize: 128,
        end: false,
        complete: () => pipeNext(i + 1),
      });
    };
    pipeNext(0);
  } catch (e) {
    Bluetooth.println(`0DB:ERR:${e}`);
  }
}

export function syncFile(filename: string): void {
  pauseSyncOps();
  try {
    const f = require("Storage").open(filename, "r");
    const size = f.getLength() || 0;
    if (size === 0) {
      Bluetooth.println("0DB:SKIP");
      return;
    }
    Bluetooth.println(`0DB:BEGIN:${size}`);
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

/**
 * Erases only the files listed in the namespace index of `upToFilename`, in index order, up to
 * and including `upToFilename`; nothing is erased if it is not in that index. Then rebuilds that
 * namespace's index and prints `0DB:DEL:<count>`. Background ops stay paused until the 3-minute
 * timeout or BLE disconnect.
 */
export function deleteFilesUpTo(upToFilename: string): number {
  pauseSyncOps();
  const target = parseFilename(upToFilename);
  if (!target) {
    Bluetooth.println(`0DB:ERR:invalid filename ${upToFilename}`);
    return 0;
  }

  const toDelete: string[] = [];
  let found = false;
  try {
    const idx = require("Storage").open(indexFilename(target.appId, target.namespace), "r");
    let line = idx.readLine();
    while (line !== undefined) {
      const name = line.split(",")[0];
      if (parseFilename(name)) toDelete.push(name);
      if (name === upToFilename) {
        found = true;
        break;
      }
      line = idx.readLine();
    }
  } catch (e) {
    Bluetooth.println(`0DB:ERR:${e}`);
    return 0;
  }

  if (!found) {
    Bluetooth.println(`0DB:ERR:${upToFilename} not in index`);
    return 0;
  }

  let deleted = 0;
  for (let i = 0; i < toDelete.length; i++) {
    if (eraseFile(toDelete[i])) deleted++;
  }

  buildIndex(target.appId, target.namespace);
  Bluetooth.println(`0DB:DEL:${deleted}`);
  return deleted;
}

/**
 * Erases and rebuilds the namespace index files (all, or only matching `appId` / `namespace`)
 * from the closed, non-empty files currently on flash.
 */
export function buildIndex(appId?: string, namespace?: string): number {
  beginIndexBuild();
  const indexed: Record<string, boolean> = {};
  let count = 0;
  try {
    const existing = listIndexFiles(appId, namespace);
    for (let i = 0; i < existing.length; i++) {
      eraseFile(existing[i]);
    }

    const files = listFiles();
    const byIndex: Record<string, string[]> = {};
    for (let i = 0; i < files.length; i++) {
      const fn = files[i];
      const parsed = parseFilename(fn);
      if (!parsed) continue;
      if (appId !== undefined && parsed.appId !== appId) continue;
      if (namespace !== undefined && parsed.namespace !== namespace) continue;
      if (!isFileReadyToComplete(fn)) continue;
      const size = getFileSize(fn);
      if (size <= 0) continue;

      const idxName = indexFilename(parsed.appId, parsed.namespace);
      if (!byIndex[idxName]) byIndex[idxName] = [];
      byIndex[idxName].push(`${fn},${size}\n`);
      indexed[fn] = true;
      count++;
    }

    for (const idxName in byIndex) {
      writeIndexEntries(idxName, byIndex[idxName]);
    }
  } finally {
    endIndexBuild(indexed);
  }
  return count;
}
