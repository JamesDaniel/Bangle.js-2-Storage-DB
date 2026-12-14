import { DEFAULT_MAX_FILE_BYTES, DEFAULT_MAX_TOTAL_BYTES, StreamState } from "../core/types";

let streams: Record<string, StreamState> = {};

export function getOrCreateStream(appId: string, namespace: string): StreamState {
  const key = `${appId}\0${namespace}`;
  let state = streams[key];
  if (!state) {
    state = {
      appId,
      namespace,
      activeFilename: "",
      activeFile: undefined,
      activeBytes: 0,
      maxFileBytes: DEFAULT_MAX_FILE_BYTES,
      maxTotalBytes: DEFAULT_MAX_TOTAL_BYTES,
      buffer: [],
    };
    streams[key] = state;
  }
  return state;
}

export function getStreamKeys(): string[] {
  return Object.keys(streams);
}

export function getStreamByKey(key: string): StreamState | undefined {
  return streams[key];
}

export function deleteStreamByKey(key: string): void {
  delete streams[key];
}

export function invalidateOpenHandles(): void {
  for (const key in streams) {
    streams[key].activeFile = undefined;
  }
}

export function clearAllStreams(): void {
  for (const key in streams) {
    const state = streams[key];
    state.activeFile = undefined;
    state.activeFilename = "";
    state.activeBytes = 0;
    state.buffer = [];
  }
  streams = {};
}

export function isFileActive(fn: string): boolean {
  for (const key in streams) {
    if (streams[key].activeFilename === fn) return true;
  }
  return false;
}

export function matchesStream(state: StreamState, appId?: string, namespace?: string): boolean {
  if (appId !== undefined && state.appId !== appId) return false;
  if (namespace !== undefined && state.namespace !== namespace) return false;
  return true;
}
