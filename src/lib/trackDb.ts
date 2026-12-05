import { DEFAULT_MASTERING_FX } from "../data/studioPresets";
import type { MixerSettings, PomodoroDurations, StreamItem, StudioTrack, StudyPlaylist } from "../types/studio";

const DB_NAME = "amberreel-studio-db";
const DB_VERSION = 3;
const TRACKS_STORE = "tracks";
const PLAYLISTS_STORE = "playlists";
const STREAM_ITEMS_STORE = "streamItems";

const POMODORO_PREFS_KEY = "amberreel:pomodoro-durations";
const MIXER_PREFS_KEY = "amberreel:mixer-defaults";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not supported in this browser."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TRACKS_STORE)) {
        const store = db.createObjectStore(TRACKS_STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
      if (!db.objectStoreNames.contains(PLAYLISTS_STORE)) {
        const store = db.createObjectStore(PLAYLISTS_STORE, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
      }
      if (!db.objectStoreNames.contains(STREAM_ITEMS_STORE)) {
        const store = db.createObjectStore(STREAM_ITEMS_STORE, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open studio library database."));
  });
}

function hydrateTrackDefaults(raw: StudioTrack): StudioTrack {
  const duration = Number(raw.durationSeconds) || 30;
  return {
    ...raw,
    licenseId: raw.licenseId || `AR-${new Date(raw.createdAt || Date.now()).getFullYear()}-${raw.id.slice(0, 6).toUpperCase()}`,
    trimStartSec: Number.isFinite(raw.trimStartSec) ? raw.trimStartSec : 0,
    trimEndSec: Number.isFinite(raw.trimEndSec) && raw.trimEndSec > 0 ? raw.trimEndSec : duration,
    loopCrossfadeSec: Number.isFinite(raw.loopCrossfadeSec) ? raw.loopCrossfadeSec : 0.35,
    masteringFx: raw.masteringFx ? { ...DEFAULT_MASTERING_FX, ...raw.masteringFx } : { ...DEFAULT_MASTERING_FX },
  };
}

export async function getAllTracks(): Promise<StudioTrack[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, "readonly");
    const store = tx.objectStore(TRACKS_STORE);
    const request = store.getAll();
    request.onsuccess = () => {
      const items = (request.result as StudioTrack[])
        .map(hydrateTrackDefaults)
        .sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    request.onerror = () => reject(request.error ?? new Error("Failed to load library tracks."));
  });
}

export async function saveTrack(track: StudioTrack): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, "readwrite");
    tx.objectStore(TRACKS_STORE).put(hydrateTrackDefaults(track));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to save track."));
  });
}

export async function deleteTrack(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, "readwrite");
    tx.objectStore(TRACKS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to delete track."));
  });
}

export async function getAllPlaylists(): Promise<StudyPlaylist[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PLAYLISTS_STORE, "readonly");
    const request = tx.objectStore(PLAYLISTS_STORE).getAll();
    request.onsuccess = () => {
      const items = (request.result as StudyPlaylist[]).sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    request.onerror = () => reject(request.error ?? new Error("Failed to load playlists."));
  });
}

export async function savePlaylist(playlist: StudyPlaylist): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PLAYLISTS_STORE, "readwrite");
    tx.objectStore(PLAYLISTS_STORE).put(playlist);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to save playlist."));
  });
}

export async function deletePlaylist(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PLAYLISTS_STORE, "readwrite");
    tx.objectStore(PLAYLISTS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to delete playlist."));
  });
}

export async function getAllStreamItems(): Promise<StreamItem[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STREAM_ITEMS_STORE, "readonly");
    const request = tx.objectStore(STREAM_ITEMS_STORE).getAll();
    request.onsuccess = () => {
      const items = (request.result as StreamItem[]).sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    request.onerror = () => reject(request.error ?? new Error("Failed to load saved streams."));
  });
}

export async function saveStreamItem(item: StreamItem): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STREAM_ITEMS_STORE, "readwrite");
    tx.objectStore(STREAM_ITEMS_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to save stream item."));
  });
}

export async function deleteStreamItem(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STREAM_ITEMS_STORE, "readwrite");
    tx.objectStore(STREAM_ITEMS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to delete stream item."));
  });
}

export function loadPomodoroDurations(): PomodoroDurations {
  try {
    const raw = localStorage.getItem(POMODORO_PREFS_KEY);
    if (!raw) return { focus: 25, shortBreak: 5, longBreak: 15 };
    const parsed = JSON.parse(raw) as Partial<PomodoroDurations>;
    return {
      focus: Math.max(5, Math.min(90, Number(parsed.focus) || 25)),
      shortBreak: Math.max(1, Math.min(30, Number(parsed.shortBreak) || 5)),
      longBreak: Math.max(5, Math.min(60, Number(parsed.longBreak) || 15)),
    };
  } catch {
    return { focus: 25, shortBreak: 5, longBreak: 15 };
  }
}

export function savePomodoroDurations(durations: PomodoroDurations): void {
  try {
    localStorage.setItem(POMODORO_PREFS_KEY, JSON.stringify(durations));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMixerDefaults(): Partial<MixerSettings> | null {
  try {
    const raw = localStorage.getItem(MIXER_PREFS_KEY);
    return raw ? (JSON.parse(raw) as Partial<MixerSettings>) : null;
  } catch {
    return null;
  }
}

export function saveMixerDefaults(settings: MixerSettings): void {
  try {
    localStorage.setItem(MIXER_PREFS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}
