import { initializeApp } from "firebase/app";
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from "firebase/auth";
import type { User } from "firebase/auth";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import { DEFAULT_MASTERING_FX } from "../data/studioPresets";
import type {
  FocusStreakStats,
  FocusTask,
  PomodoroDurations,
  StreamItem,
  StudioTrack,
  StudyPlaylist,
} from "../types/studio";
import { getLocalDateStamp } from "./trackDb";

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  "ai-studio-amberreel-c4b53d87-a2f8-4b32-9923-612ab6340208";
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);

export const PRIVATE_OWNER_EMAIL = "mcollier2188@gmail.com";

export function isAuthorizedOwner(user: User | null): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return user.email.trim().toLowerCase() === PRIVATE_OWNER_EMAIL;
}

export async function getFirebaseAuthHeaders(): Promise<Record<string, string>> {
  const current = auth.currentUser;
  if (!current || !isAuthorizedOwner(current)) {
    throw new Error("Please sign in with your authorized Google account to use this private studio.");
  }
  const idToken = await current.getIdToken();
  return { "X-Firebase-Auth": idToken };
}

export const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
];

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });
WORKSPACE_SCOPES.forEach((scope) => googleProvider.addScope(scope));

// In-memory only OAuth access token cache (never persisted to localStorage/sessionStorage)
let cachedWorkspaceToken: string | null = null;

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceToken = null;
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity test (per Firebase integration guidelines)
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
void testConnection();

export async function signInWithGoogle(): Promise<{ user: User; accessToken: string | null }> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedWorkspaceToken = credential?.accessToken ?? null;
  return { user: result.user, accessToken: cachedWorkspaceToken };
}

export async function signOutAccount(): Promise<void> {
  cachedWorkspaceToken = null;
  await signOut(auth);
}

function clampString(val: string | undefined, max: number, fallback = ""): string {
  const clean = (val ?? fallback).trim();
  return clean.length > max ? clean.slice(0, max) : clean;
}

function clampNum(val: number | undefined, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function sanitizeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

export async function ensureCloudUserProfile(
  user: User,
  durations: PomodoroDurations,
  completedSessions: number,
  localStreaks?: FocusStreakStats
): Promise<{ durations: PomodoroDurations; completedSessions: number; streakStats: FocusStreakStats }> {
  const path = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  const today = getLocalDateStamp();
  const baseStreaks: FocusStreakStats = localStreaks ?? {
    currentStreakDays: 0,
    longestStreakDays: 0,
    lastFocusDate: "",
    todayFocusDate: today,
    todayFocusMinutes: 0,
    totalFocusMinutes: 0,
  };
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const cloudTodaySame = String(data.todayFocusDate || "") === today;
      const mergedStreaks: FocusStreakStats = {
        currentStreakDays: Math.max(
          baseStreaks.currentStreakDays,
          Math.round(clampNum(data.currentStreakDays, 0, 10000, 0))
        ),
        longestStreakDays: Math.max(
          baseStreaks.longestStreakDays,
          Math.round(clampNum(data.longestStreakDays, 0, 10000, 0))
        ),
        lastFocusDate: clampString(
          String(data.lastFocusDate || baseStreaks.lastFocusDate || ""),
          16,
          ""
        ),
        todayFocusDate: today,
        todayFocusMinutes: Math.max(
          baseStreaks.todayFocusDate === today ? baseStreaks.todayFocusMinutes : 0,
          cloudTodaySame ? Math.round(clampNum(data.todayFocusMinutes, 0, 1440, 0)) : 0
        ),
        totalFocusMinutes: Math.max(
          baseStreaks.totalFocusMinutes,
          Math.round(clampNum(data.totalFocusMinutes, 0, 10000000, 0))
        ),
      };
      return {
        durations: {
          focus: clampNum(data.pomodoroFocusMin, 1, 90, durations.focus),
          shortBreak: clampNum(data.pomodoroShortMin, 1, 60, durations.shortBreak),
          longBreak: clampNum(data.pomodoroLongMin, 1, 90, durations.longBreak),
        },
        completedSessions: Math.max(
          completedSessions,
          Math.round(clampNum(data.completedFocusSessions, 0, 100000, 0))
        ),
        streakStats: mergedStreaks,
      };
    }

    await setDoc(ref, {
      ownerId: user.uid,
      displayName: clampString(user.displayName || "AmberReel Creator", 80, "AmberReel Creator"),
      completedFocusSessions: Math.round(clampNum(completedSessions, 0, 100000, 0)),
      pomodoroFocusMin: Math.round(clampNum(durations.focus, 1, 90, 25)),
      pomodoroShortMin: Math.round(clampNum(durations.shortBreak, 1, 60, 5)),
      pomodoroLongMin: Math.round(clampNum(durations.longBreak, 1, 90, 15)),
      currentStreakDays: Math.round(clampNum(baseStreaks.currentStreakDays, 0, 10000, 0)),
      longestStreakDays: Math.round(clampNum(baseStreaks.longestStreakDays, 0, 10000, 0)),
      lastFocusDate: clampString(baseStreaks.lastFocusDate, 16, ""),
      todayFocusDate: today,
      todayFocusMinutes: Math.round(clampNum(baseStreaks.todayFocusMinutes, 0, 1440, 0)),
      totalFocusMinutes: Math.round(clampNum(baseStreaks.totalFocusMinutes, 0, 10000000, 0)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { durations, completedSessions, streakStats: baseStreaks };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncCloudProfileStats(
  uid: string,
  displayName: string,
  durations: PomodoroDurations,
  completedSessions: number,
  streakStats?: FocusStreakStats
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    displayName: clampString(displayName || "AmberReel Creator", 80, "AmberReel Creator"),
    completedFocusSessions: Math.round(clampNum(completedSessions, 0, 100000, 0)),
    pomodoroFocusMin: Math.round(clampNum(durations.focus, 1, 90, 25)),
    pomodoroShortMin: Math.round(clampNum(durations.shortBreak, 1, 60, 5)),
    pomodoroLongMin: Math.round(clampNum(durations.longBreak, 1, 90, 15)),
    updatedAt: serverTimestamp(),
  };
  if (streakStats) {
    payload.currentStreakDays = Math.round(clampNum(streakStats.currentStreakDays, 0, 10000, 0));
    payload.longestStreakDays = Math.round(clampNum(streakStats.longestStreakDays, 0, 10000, 0));
    payload.lastFocusDate = clampString(streakStats.lastFocusDate, 16, "");
    payload.todayFocusDate = clampString(streakStats.todayFocusDate || getLocalDateStamp(), 16, getLocalDateStamp());
    payload.todayFocusMinutes = Math.round(clampNum(streakStats.todayFocusMinutes, 0, 1440, 0));
    payload.totalFocusMinutes = Math.round(clampNum(streakStats.totalFocusMinutes, 0, 10000000, 0));
  }
  try {
    await updateDoc(doc(db, "users", uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncTrackToCloud(uid: string, track: StudioTrack): Promise<void> {
  const safeTrackId = sanitizeId(track.id);
  const path = `users/${uid}/tracks/${safeTrackId}`;
  const ref = doc(db, "users", uid, "tracks", safeTrackId);
  const fx = track.masteringFx ?? DEFAULT_MASTERING_FX;
  const foley = track.savedFoley ?? {
    rain: 20,
    vinyl: 30,
    cafe: 0,
    fireplace: 0,
    nightWind: 0,
    softKeys: 0,
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        title: clampString(track.title, 120, "Untitled Tape"),
        isFavorite: Boolean(track.isFavorite),
        durationSeconds: clampNum(track.durationSeconds, 0, 1800, 30),
        trimStartSec: clampNum(track.trimStartSec, 0, 1800, 0),
        trimEndSec: clampNum(track.trimEndSec, 0, 1800, track.durationSeconds || 30),
        loopCrossfadeSec: clampNum(track.loopCrossfadeSec, 0, 4, 0.35),
        eqLowDb: clampNum(fx.eqLowDb, -12, 12, 0),
        eqMidDb: clampNum(fx.eqMidDb, -12, 12, 0),
        eqHighDb: clampNum(fx.eqHighDb, -12, 12, 0),
        tapeWarmth: clampNum(fx.tapeWarmth, 0, 100, 22),
        reverbMix: clampNum(fx.reverbMix, 0, 100, 14),
        rainLevel: clampNum(foley.rain, 0, 100, 0),
        vinylLevel: clampNum(foley.vinyl, 0, 100, 0),
        cafeLevel: clampNum(foley.cafe, 0, 100, 0),
        fireplaceLevel: clampNum(foley.fireplace, 0, 100, 0),
        nightWindLevel: clampNum(foley.nightWind, 0, 100, 0),
        softKeysLevel: clampNum(foley.softKeys, 0, 100, 0),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        title: clampString(track.title, 120, "Untitled Tape"),
        lengthMode: track.lengthMode === "pro" ? "pro" : "clip",
        durationSeconds: clampNum(track.durationSeconds, 0, 1800, 30),
        bpm: Math.round(clampNum(track.bpm, 40, 200, 76)),
        moodId: clampString(track.moodId, 48, "midnight-study"),
        moodLabel: clampString(track.moodLabel, 64, "Midnight Study"),
        instruments: (track.instruments ?? []).slice(0, 12).map((s) => clampString(s, 48, "Rhodes EP")),
        promptSummary: clampString(track.promptSummary, 1500, ""),
        notesText: clampString(track.notesText, 1500, ""),
        modelUsed: clampString(track.modelUsed, 64, "lyria-3-clip-preview"),
        isFavorite: Boolean(track.isFavorite),
        takeGroupId: clampString(track.takeGroupId || "", 128, ""),
        takeLabel: clampString(track.takeLabel || "", 16, ""),
        licenseId: clampString(track.licenseId, 48, `AR-${new Date().getFullYear()}-000001`),
        trimStartSec: clampNum(track.trimStartSec, 0, 1800, 0),
        trimEndSec: clampNum(track.trimEndSec, 0, 1800, track.durationSeconds || 30),
        loopCrossfadeSec: clampNum(track.loopCrossfadeSec, 0, 4, 0.35),
        eqLowDb: clampNum(fx.eqLowDb, -12, 12, 0),
        eqMidDb: clampNum(fx.eqMidDb, -12, 12, 0),
        eqHighDb: clampNum(fx.eqHighDb, -12, 12, 0),
        tapeWarmth: clampNum(fx.tapeWarmth, 0, 100, 22),
        reverbMix: clampNum(fx.reverbMix, 0, 100, 14),
        rainLevel: clampNum(foley.rain, 0, 100, 0),
        vinylLevel: clampNum(foley.vinyl, 0, 100, 0),
        cafeLevel: clampNum(foley.cafe, 0, 100, 0),
        fireplaceLevel: clampNum(foley.fireplace, 0, 100, 0),
        nightWindLevel: clampNum(foley.nightWind, 0, 100, 0),
        softKeysLevel: clampNum(foley.softKeys, 0, 100, 0),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTrackFromCloud(uid: string, trackId: string): Promise<void> {
  const safeTrackId = sanitizeId(trackId);
  const path = `users/${uid}/tracks/${safeTrackId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "tracks", safeTrackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncPlaylistToCloud(uid: string, playlist: StudyPlaylist): Promise<void> {
  const safeId = sanitizeId(playlist.id);
  const path = `users/${uid}/playlists/${safeId}`;
  const ref = doc(db, "users", uid, "playlists", safeId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        name: clampString(playlist.name, 80, "Study Radio"),
        trackIds: (playlist.trackIds ?? []).slice(0, 50).map((id) => sanitizeId(id)),
        crossfadeSec: clampNum(playlist.crossfadeSec, 0, 12, 4),
        shuffle: Boolean(playlist.shuffle),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        name: clampString(playlist.name, 80, "Study Radio"),
        trackIds: (playlist.trackIds ?? []).slice(0, 50).map((id) => sanitizeId(id)),
        crossfadeSec: clampNum(playlist.crossfadeSec, 0, 12, 4),
        shuffle: Boolean(playlist.shuffle),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePlaylistFromCloud(uid: string, playlistId: string): Promise<void> {
  const safeId = sanitizeId(playlistId);
  const path = `users/${uid}/playlists/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "playlists", safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToCloudTracks(
  uid: string,
  onTracks: (cloudTracks: StudioTrack[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/tracks`;
  const q = query(collection(db, "users", uid, "tracks"), where("ownerId", "==", uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: StudioTrack[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdMs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
        const updatedMs = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : createdMs;
        const duration = Number(data.durationSeconds) || 30;
        return {
          id: d.id,
          title: String(data.title || "Cloud Tape"),
          createdAt: createdMs,
          updatedAt: updatedMs,
          lengthMode: data.lengthMode === "pro" ? "pro" : "clip",
          durationSeconds: duration,
          bpm: Number(data.bpm) || 76,
          moodId: String(data.moodId || "midnight-study"),
          moodLabel: String(data.moodLabel || "Midnight Study"),
          instruments: Array.isArray(data.instruments) ? data.instruments.map(String) : [],
          promptSummary: String(data.promptSummary || ""),
          notesText: String(data.notesText || ""),
          modelUsed: String(data.modelUsed || "lyria-3-clip-preview"),
          audioBlob: null,
          mimeType: "audio/mpeg",
          isFavorite: Boolean(data.isFavorite),
          takeGroupId: data.takeGroupId ? String(data.takeGroupId) : undefined,
          takeLabel: data.takeLabel ? String(data.takeLabel) : undefined,
          licenseId: String(data.licenseId || `AR-${new Date().getFullYear()}-CLOUD`),
          trimStartSec: Number(data.trimStartSec) || 0,
          trimEndSec: Number(data.trimEndSec) > 0 ? Number(data.trimEndSec) : duration,
          loopCrossfadeSec: Number(data.loopCrossfadeSec) || 0.35,
          masteringFx: {
            eqLowDb: Number(data.eqLowDb) || 0,
            eqMidDb: Number(data.eqMidDb) || 0,
            eqHighDb: Number(data.eqHighDb) || 0,
            tapeWarmth: Number(data.tapeWarmth) || 0,
            reverbMix: Number(data.reverbMix) || 0,
            tapeFlutter: DEFAULT_MASTERING_FX.tapeFlutter,
            busComp: DEFAULT_MASTERING_FX.busComp,
            stereoWidth: DEFAULT_MASTERING_FX.stereoWidth,
            reverbSpace: DEFAULT_MASTERING_FX.reverbSpace,
            eqPreset: "custom",
          },
          savedFoley: {
            rain: Number(data.rainLevel) || 0,
            vinyl: Number(data.vinylLevel) || 0,
            cafe: Number(data.cafeLevel) || 0,
            fireplace: Number(data.fireplaceLevel) || 0,
            nightWind: Number(data.nightWindLevel) || 0,
            softKeys: Number(data.softKeysLevel) || 0,
          },
          syncedToCloud: true,
        };
      });
      onTracks(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeToCloudPlaylists(
  uid: string,
  onPlaylists: (playlists: StudyPlaylist[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/playlists`;
  const q = query(collection(db, "users", uid, "playlists"), where("ownerId", "==", uid), limit(30));

  return onSnapshot(
    q,
    (snapshot) => {
      const lists: StudyPlaylist[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdMs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
        const updatedMs = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : createdMs;
        return {
          id: d.id,
          name: String(data.name || "Study Radio"),
          trackIds: Array.isArray(data.trackIds) ? data.trackIds.map(String) : [],
          crossfadeSec: Number(data.crossfadeSec) || 4,
          shuffle: Boolean(data.shuffle),
          createdAt: createdMs,
          updatedAt: updatedMs,
        };
      });
      onPlaylists(lists);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

function clampHttpsUrl(url: string | undefined, max: number): string {
  const clean = (url ?? "").trim().slice(0, max);
  if (!clean) return "";
  if (clean.startsWith("https://")) return clean;
  return "";
}

export async function syncStreamItemToCloud(uid: string, item: StreamItem): Promise<void> {
  const safeId = sanitizeId(item.id);
  const path = `users/${uid}/streamItems/${safeId}`;
  const ref = doc(db, "users", uid, "streamItems", safeId);
  const safeUrl = clampHttpsUrl(item.url, 500);
  if (!safeUrl) {
    throw new Error("Only secure HTTPS stream URLs can be synced to cloud.");
  }

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        title: clampString(item.title, 140, "Saved Stream"),
        subtitle: clampString(item.subtitle, 140, ""),
        artworkUrl: clampHttpsUrl(item.artworkUrl, 500),
        isFavorite: Boolean(item.isFavorite),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        source: [
          "youtube",
          "spotify",
          "soundcloud",
          "radio",
          "video",
          "dailymotion",
          "vimeo",
          "peertube",
        ].includes(item.source)
          ? item.source
          : "youtube",
        kind: ["track", "playlist", "station", "video"].includes(item.kind) ? item.kind : "track",
        title: clampString(item.title, 140, "Saved Stream"),
        subtitle: clampString(item.subtitle, 140, ""),
        url: safeUrl,
        externalId: clampString(item.externalId, 200, safeId),
        artworkUrl: clampHttpsUrl(item.artworkUrl, 500),
        durationSeconds: clampNum(item.durationSeconds, 0, 86400, 0),
        isFavorite: Boolean(item.isFavorite),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStreamItemFromCloud(uid: string, itemId: string): Promise<void> {
  const safeId = sanitizeId(itemId);
  const path = `users/${uid}/streamItems/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "streamItems", safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToCloudStreamItems(
  uid: string,
  onItems: (items: StreamItem[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/streamItems`;
  const q = query(collection(db, "users", uid, "streamItems"), where("ownerId", "==", uid), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: StreamItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdMs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
        const updatedMs = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : createdMs;
        const source =
          data.source === "youtube" ||
          data.source === "spotify" ||
          data.source === "soundcloud" ||
          data.source === "radio" ||
          data.source === "video" ||
          data.source === "dailymotion" ||
          data.source === "vimeo" ||
          data.source === "peertube"
            ? data.source
            : "youtube";
        const kind =
          data.kind === "playlist" || data.kind === "station" || data.kind === "video"
            ? data.kind
            : "track";
        return {
          id: d.id,
          source,
          kind,
          title: String(data.title || "Saved Stream"),
          subtitle: String(data.subtitle || ""),
          url: String(data.url || ""),
          externalId: String(data.externalId || d.id),
          artworkUrl: String(data.artworkUrl || ""),
          durationSeconds: Number(data.durationSeconds) || 0,
          isFavorite: Boolean(data.isFavorite),
          syncedToCloud: true,
          createdAt: createdMs,
          updatedAt: updatedMs,
        };
      });
      onItems(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function syncFocusTaskToCloud(uid: string, task: FocusTask): Promise<void> {
  const safeId = sanitizeId(task.id);
  const path = `users/${uid}/focusTasks/${safeId}`;
  const ref = doc(db, "users", uid, "focusTasks", safeId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        title: clampString(task.title, 140, "Focus Task"),
        completed: Boolean(task.completed),
        activeForSession: Boolean(task.activeForSession),
        completedPomodoros: Math.round(clampNum(task.completedPomodoros, 0, 500, 0)),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        title: clampString(task.title, 140, "Focus Task"),
        completed: Boolean(task.completed),
        activeForSession: Boolean(task.activeForSession),
        completedPomodoros: Math.round(clampNum(task.completedPomodoros, 0, 500, 0)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteFocusTaskFromCloud(uid: string, taskId: string): Promise<void> {
  const safeId = sanitizeId(taskId);
  const path = `users/${uid}/focusTasks/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "focusTasks", safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToCloudFocusTasks(
  uid: string,
  onTasks: (tasks: FocusTask[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/focusTasks`;
  const q = query(collection(db, "users", uid, "focusTasks"), where("ownerId", "==", uid), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: FocusTask[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdMs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
        const updatedMs = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : createdMs;
        return {
          id: d.id,
          title: String(data.title || "Focus Task"),
          completed: Boolean(data.completed),
          activeForSession: Boolean(data.activeForSession),
          completedPomodoros: Math.max(0, Math.round(Number(data.completedPomodoros) || 0)),
          createdAt: createdMs,
          updatedAt: updatedMs,
          syncedToCloud: true,
        };
      });
      onTasks(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
