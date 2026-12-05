import { getFirebaseAuthHeaders } from "./firebase";
import type {
  DailymotionSearchResult,
  SpotifyConnectionStatus,
  SpotifyPlaylistSummary,
  SpotifyTrackItem,
  StreamItem,
  YouTubeSearchResult,
} from "../types/studio";

// Strictly in-memory Spotify session token (never persisted to localStorage/sessionStorage)
let inMemorySpotifySessionToken: string | null = null;

export function setSpotifySessionToken(token: string | null): void {
  inMemorySpotifySessionToken = token;
}

export function getSpotifySessionToken(): string | null {
  return inMemorySpotifySessionToken;
}

async function combinedSpotifyHeaders(): Promise<Record<string, string>> {
  const firebaseHeaders = await getFirebaseAuthHeaders();
  return inMemorySpotifySessionToken
    ? { ...firebaseHeaders, Authorization: `Bearer ${inMemorySpotifySessionToken}` }
    : firebaseHeaders;
}

export async function resolveStreamUrl(url: string): Promise<StreamItem> {
  const authHeaders = await getFirebaseAuthHeaders();
  const res = await fetch("/api/streams/resolve", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders },
    body: JSON.stringify({ url }),
  });
  const data = (await res.json()) as Partial<StreamItem> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || "Could not resolve streaming link.");
  }
  const now = Date.now();
  return {
    id: `stream_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
    source: data.source || "youtube",
    kind: data.kind || "track",
    title: data.title || "Untitled Stream",
    subtitle: data.subtitle || "",
    url: data.url || url,
    externalId: data.externalId || String(now),
    artworkUrl: data.artworkUrl || "",
    durationSeconds: Number(data.durationSeconds) || 0,
    isFavorite: false,
    createdAt: now,
    updatedAt: now,
  };
}

export async function fetchYouTubeStatus(): Promise<{ configured: boolean }> {
  const authHeaders = await getFirebaseAuthHeaders();
  const res = await fetch("/api/youtube/status", { headers: authHeaders });
  if (!res.ok) return { configured: false };
  return (await res.json()) as { configured: boolean };
}

export async function searchYouTubeMusic(
  query: string,
  type: "video" | "playlist" = "video"
): Promise<YouTubeSearchResult[]> {
  const authHeaders = await getFirebaseAuthHeaders();
  const params = new URLSearchParams({ q: query, type });
  const res = await fetch(`/api/youtube/search?${params.toString()}`, { headers: authHeaders });
  const data = (await res.json()) as { results?: YouTubeSearchResult[]; error?: string };
  if (!res.ok) {
    throw new Error(data.error || "YouTube search failed.");
  }
  return data.results || [];
}

export async function fetchYouTubePlaylistTracks(listId: string): Promise<YouTubeSearchResult[]> {
  const authHeaders = await getFirebaseAuthHeaders();
  const params = new URLSearchParams({ listId });
  const res = await fetch(`/api/youtube/playlist?${params.toString()}`, { headers: authHeaders });
  const data = (await res.json()) as { items?: YouTubeSearchResult[]; error?: string };
  if (!res.ok) {
    throw new Error(data.error || "Could not load YouTube playlist tracks.");
  }
  return data.items || [];
}

export async function searchDailymotionVideos(
  query: string,
  limit = 10
): Promise<DailymotionSearchResult[]> {
  const authHeaders = await getFirebaseAuthHeaders();
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  const res = await fetch(`/api/dailymotion/search?${params.toString()}`, { headers: authHeaders });
  const data = (await res.json()) as { results?: DailymotionSearchResult[]; error?: string };
  if (!res.ok) {
    throw new Error(data.error || "Dailymotion search failed.");
  }
  return data.results || [];
}

export async function fetchSpotifyStatus(): Promise<SpotifyConnectionStatus> {
  const headers = await combinedSpotifyHeaders();
  const res = await fetch("/api/spotify/status", {
    headers,
    credentials: "include",
  });
  if (!res.ok) {
    return { configured: false, connected: false };
  }
  return (await res.json()) as SpotifyConnectionStatus;
}

export async function fetchSpotifyAuthUrl(): Promise<{ url: string; redirectUri: string }> {
  const authHeaders = await getFirebaseAuthHeaders();
  const res = await fetch("/api/spotify/auth-url", { headers: authHeaders });
  const data = (await res.json()) as { url?: string; redirectUri?: string; error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error || "Could not start Spotify OAuth.");
  }
  return { url: data.url, redirectUri: data.redirectUri || "" };
}

export async function fetchSpotifyAccessToken(): Promise<{ accessToken: string; product: string }> {
  const headers = await combinedSpotifyHeaders();
  const res = await fetch("/api/spotify/token", {
    headers,
    credentials: "include",
  });
  const data = (await res.json()) as { accessToken?: string; product?: string; error?: string };
  if (!res.ok || !data.accessToken) {
    throw new Error(data.error || "Spotify session expired.");
  }
  return { accessToken: data.accessToken, product: data.product || "free" };
}

export async function fetchSpotifyPlaylists(): Promise<SpotifyPlaylistSummary[]> {
  const headers = await combinedSpotifyHeaders();
  const res = await fetch("/api/spotify/playlists", {
    headers,
    credentials: "include",
  });
  const data = (await res.json()) as { playlists?: SpotifyPlaylistSummary[]; error?: string };
  if (!res.ok) {
    throw new Error(data.error || "Could not load Spotify playlists.");
  }
  return data.playlists || [];
}

export async function fetchSpotifyPlaylistTracks(playlistId: string): Promise<SpotifyTrackItem[]> {
  const headers = await combinedSpotifyHeaders();
  const res = await fetch(`/api/spotify/playlists/${encodeURIComponent(playlistId)}/tracks`, {
    headers,
    credentials: "include",
  });
  const data = (await res.json()) as { tracks?: SpotifyTrackItem[]; error?: string };
  if (!res.ok) {
    throw new Error(data.error || "Could not load Spotify tracks.");
  }
  return data.tracks || [];
}

export async function disconnectSpotifyAccount(): Promise<void> {
  try {
    const headers = await combinedSpotifyHeaders();
    await fetch("/api/spotify/disconnect", {
      method: "POST",
      headers,
      credentials: "include",
    });
  } finally {
    inMemorySpotifySessionToken = null;
  }
}

export async function startSpotifyDevicePlayback(
  accessToken: string,
  deviceId: string,
  uri: string
): Promise<void> {
  const isContext = uri.includes(":playlist:") || uri.includes(":album:");
  const body = isContext ? { context_uri: uri } : { uris: [uri] };
  const res = await fetch(
    `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  );
  if (!res.ok && res.status !== 204) {
    const errText = await res.text().catch(() => "");
    throw new Error(errText || "Could not start Spotify playback on browser player.");
  }
}
