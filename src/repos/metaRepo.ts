import { DbMeta, META_FILE } from "../core/types";

let metaCache: DbMeta | undefined;

export function loadMeta(): DbMeta {
  if (!metaCache) {
    const saved = require("Storage").readJSON(META_FILE, true) as Partial<DbMeta> | undefined;
    metaCache = {
      nextAppNum: saved && typeof saved.nextAppNum === "number" ? saved.nextAppNum : 1,
      apps: saved && saved.apps ? saved.apps : {},
      completed: saved && saved.completed ? saved.completed : {},
    };
  }
  if (!metaCache.completed) {
    metaCache.completed = {};
  }
  return metaCache;
}

export function saveMeta(meta: DbMeta): void {
  require("Storage").writeJSON(META_FILE, meta);
}

export function resetMetaCache(): void {
  metaCache = undefined;
}

export function resolveShortIds(appId: string, namespace: string): { appShort: string; nsShort: string } {
  const meta = loadMeta();
  let dirty = false;

  let appMeta = meta.apps[appId];
  if (!appMeta) {
    appMeta = {
      id: `a${meta.nextAppNum}`,
      nextNsNum: 1,
      namespaces: {},
    };
    meta.nextAppNum += 1;
    meta.apps[appId] = appMeta;
    dirty = true;
  }

  let nsShort = appMeta.namespaces[namespace];
  if (!nsShort) {
    nsShort = `f${appMeta.nextNsNum}`;
    appMeta.nextNsNum += 1;
    appMeta.namespaces[namespace] = nsShort;
    dirty = true;
  }

  if (dirty) {
    saveMeta(meta);
  }

  return { appShort: appMeta.id, nsShort };
}

export function markFileCompleted(filename: string): void {
  const meta = loadMeta();
  if (!meta.completed) meta.completed = {};
  if (meta.completed[filename]) return;
  meta.completed[filename] = true;
  saveMeta(meta);
}

export function removeCompletedFile(filename: string): void {
  const meta = loadMeta();
  if (meta.completed && meta.completed[filename]) {
    delete meta.completed[filename];
    saveMeta(meta);
  }
}
