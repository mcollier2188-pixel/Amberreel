import "dotenv/config";
import crypto from "crypto";
import fs from "fs";
import http from "http";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

const PRIVATE_OWNER_EMAIL = (process.env.PRIVATE_OWNER_EMAIL || "mcollier2188@gmail.com").trim().toLowerCase();

function loadFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(__dirname, "firebase-applet-config.json");
    const raw = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as { projectId?: string };
    if (raw.projectId && raw.projectId !== "remixed-project-id") {
      return raw.projectId.trim();
    }
  } catch {
    // Fall back to environment variable if config is unavailable
  }
  return (process.env.FIREBASE_PROJECT_ID || "").trim();
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
const FIREBASE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let cachedFirebaseCerts: Record<string, string> = {};
let cachedFirebaseCertsExpiry = 0;

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && Date.now() < cachedFirebaseCertsExpiry && Object.keys(cachedFirebaseCerts).length > 0) {
    return cachedFirebaseCerts;
  }
  const certRes = await fetch(FIREBASE_CERTS_URL);
  if (!certRes.ok) {
    throw new Error("Could not fetch Firebase signing certificates.");
  }
  const cacheControl = certRes.headers.get("cache-control") || "";
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;
  const certs = (await certRes.json()) as Record<string, string>;
  cachedFirebaseCerts = certs;
  cachedFirebaseCertsExpiry = Date.now() + maxAgeSec * 1000;
  return certs;
}

interface VerifiedOwnerClaims {
  uid: string;
  email: string;
}

async function verifyPrivateOwnerIdToken(token: string): Promise<VerifiedOwnerClaims> {
  if (!FIREBASE_PROJECT_ID) {
    throw Object.assign(new Error("Firebase project is not configured on the server."), { statusCode: 500 });
  }
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw Object.assign(new Error("Invalid authentication token."), { statusCode: 401 });
  }
  const [headerB64, payloadB64, signatureB64] = parts;

  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  };
  try {
    header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    throw Object.assign(new Error("Malformed authentication token."), { statusCode: 401 });
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    throw Object.assign(new Error("Unsupported authentication token algorithm."), { statusCode: 401 });
  }

  let certs = await getFirebasePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await getFirebasePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw Object.assign(new Error("Authentication signing key not recognized."), { statusCode: 401 });
  }

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const isValidSignature = verifier.verify(certPem, Buffer.from(signatureB64, "base64url"));
  if (!isValidSignature) {
    throw Object.assign(new Error("Invalid authentication signature."), { statusCode: 401 });
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    typeof payload.exp !== "number" ||
    payload.exp <= nowSec ||
    typeof payload.iat !== "number" ||
    payload.iat > nowSec + 300 ||
    (typeof payload.auth_time === "number" && payload.auth_time > nowSec + 300)
  ) {
    throw Object.assign(new Error("Your studio session expired. Please sign in again."), { statusCode: 401 });
  }

  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== expectedIssuer ||
    typeof payload.sub !== "string" ||
    !payload.sub ||
    payload.sub.length > 128
  ) {
    throw Object.assign(new Error("Authentication token audience mismatch."), { statusCode: 401 });
  }

  const tokenEmail = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (payload.email_verified !== true || !tokenEmail || tokenEmail !== PRIVATE_OWNER_EMAIL) {
    throw Object.assign(new Error("Access restricted to the private studio owner."), { statusCode: 403 });
  }

  return { uid: payload.sub, email: tokenEmail };
}

async function requirePrivateOwner(req: Request, res: Response, next: NextFunction): Promise<void> {
  const headerToken = req.header("x-firebase-auth")?.trim() || "";
  const authHeader = req.header("authorization") || "";
  const bearerToken =
    !headerToken && authHeader.startsWith("Bearer ") && !req.path.startsWith("/spotify")
      ? authHeader.slice(7).trim()
      : "";
  const token = headerToken || bearerToken;

  if (!token) {
    res.status(401).json({ error: "Private studio authentication required. Please sign in with Google." });
    return;
  }

  try {
    await verifyPrivateOwnerIdToken(token);
    next();
  } catch (err) {
    const statusCode =
      typeof err === "object" && err !== null && "statusCode" in err
        ? Number((err as { statusCode?: number }).statusCode)
        : 401;
    res.status(statusCode === 403 ? 403 : 401).json({
      error: err instanceof Error ? err.message : "Unauthorized private studio access.",
    });
  }
}

const VALID_MOOD_IDS = [
  "midnight-study",
  "rainy-cafe",
  "golden-cassette",
  "warm-jazzhop",
  "kyoto-rain",
  "bossa-study",
  "neo-soul-groove",
  "night-drive",
  "deep-drift",
  "nostalgic-tape",
];

const VALID_INSTRUMENT_IDS = [
  "rhodes",
  "dusty-drums",
  "upright-bass",
  "muted-trumpet",
  "nylon-guitar",
  "analog-synth",
  "felt-piano",
  "kalimba",
  "vibraphone",
  "vinyl-sax",
  "cello",
  "flute",
];

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(
      new Error("Gemini API key is not configured. Please attach a billing-enabled Gemini API key in Settings > Secrets."),
      { statusCode: 500 }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function formatApiError(err: unknown): { status: number; message: string } {
  const rawMessage =
    err instanceof Error ? err.message : typeof err === "string" ? err : "Unexpected generation error.";
  const statusFromErr =
    typeof err === "object" && err !== null && "statusCode" in err
      ? Number((err as { statusCode?: number }).statusCode)
      : typeof err === "object" && err !== null && "status" in err
        ? Number((err as { status?: number }).status)
        : 500;

  if (
    rawMessage.includes("API_KEY_INVALID") ||
    rawMessage.includes("PERMISSION_DENIED") ||
    statusFromErr === 403
  ) {
    return {
      status: 403,
      message:
        "API key permission denied or invalid. Please verify your billing-enabled Gemini API key in Settings > Secrets.",
    };
  }
  if (rawMessage.includes("RESOURCE_EXHAUSTED") || statusFromErr === 429) {
    return {
      status: 429,
      message:
        "Quota limit reached for music generation. Ensure a billing-enabled Gemini API key is selected in Settings > Secrets, or retry in a moment.",
    };
  }
  if (rawMessage.includes("NOT_FOUND") || statusFromErr === 404) {
    return {
      status: 404,
      message:
        "The selected Gemini or Lyria model was unavailable for this API key. Check that your key has access in Settings > Secrets.",
    };
  }

  return {
    status: statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 500,
    message: rawMessage,
  };
}

interface AnalyzeSceneBody {
  imageBase64?: string;
  mimeType?: string;
}

interface GenerateMusicBody {
  moodLabel?: string;
  moodCue?: string;
  bpm?: number;
  instruments?: string[];
  lengthMode?: "clip" | "pro";
  customPrompt?: string;
  titleHint?: string;
  instrumentalOnly?: boolean;
  variationIndex?: number;
  sceneImage?: {
    base64: string;
    mimeType: string;
  } | null;
}

interface GenerateCoverBody {
  title?: string;
  moodLabel?: string;
  instruments?: string[];
  sceneCaption?: string;
}

const VARIATION_CUES: Record<number, string> = {
  1: "Variation Take A: grounded classic analog lo-fi pocket with balanced warm chord voicings.",
  2: "Variation Take B: slightly airier melodic upper voicings, gentle jazz chord inversions, and relaxed off-beat percussion accents.",
  3: "Variation Take C: deeper warm sub-bass pocket, intimate muted harmonies, and dreamy late-night tape shimmer.",
};

const SPOTIFY_SCOPES = [
  "streaming",
  "user-read-private",
  "user-read-email",
  "user-read-playback-state",
  "user-modify-playback-state",
  "playlist-read-private",
  "playlist-read-collaborative",
].join(" ");

interface SpotifySession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  displayName: string;
  product: string;
  email: string;
}

const spotifySessions = new Map<string, SpotifySession>();
const spotifyOAuthStates = new Map<string, number>();

function getAppBaseUrl(): string {
  const raw = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (raw && (raw.startsWith("https://") || raw.startsWith("http://"))) {
    return raw;
  }
  return `http://localhost:${PORT}`;
}

function getSpotifyRedirectUri(): string {
  return `${getAppBaseUrl()}/auth/spotify/callback`;
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  if (!h || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h === "::1" || h.startsWith("[")) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31)
    ) {
      return true;
    }
  }
  return false;
}

function parseCookieHeader(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function getSpotifySessionId(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  return parseCookieHeader(req.headers.cookie, "amberreel_sp_sid");
}

async function getValidSpotifySession(req: Request): Promise<{ sid: string; session: SpotifySession } | null> {
  const sid = getSpotifySessionId(req);
  if (!sid) return null;
  const session = spotifySessions.get(sid);
  if (!session) return null;

  if (Date.now() < session.expiresAt - 60_000) {
    return { sid, session };
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret || !session.refreshToken) {
    spotifySessions.delete(sid);
    return null;
  }

  try {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: session.refreshToken,
      }),
    });
    if (!tokenRes.ok) {
      spotifySessions.delete(sid);
      return null;
    }
    const refreshed = (await tokenRes.json()) as {
      access_token: string;
      expires_in: number;
      refresh_token?: string;
    };
    session.accessToken = refreshed.access_token;
    session.expiresAt = Date.now() + (refreshed.expires_in || 3600) * 1000;
    if (refreshed.refresh_token) {
      session.refreshToken = refreshed.refresh_token;
    }
    return { sid, session };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "20mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      privateMode: true,
    });
  });

  // Enforce private single-owner authentication across every studio API endpoint
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    void requirePrivateOwner(req, res, next);
  });

  // Safe Universal Streaming URL Resolver (YouTube, YouTube Music, Spotify, SoundCloud, Direct HTTPS Radio)
  app.post("/api/streams/resolve", async (req: Request, res: Response) => {
    try {
      const rawUrl = String((req.body as { url?: string } | undefined)?.url || "").trim();
      if (!rawUrl || rawUrl.length > 500) {
        res.status(400).json({ error: "Please paste a valid HTTPS streaming link." });
        return;
      }

      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: "That link does not look like a valid URL." });
        return;
      }

      if (parsed.protocol !== "https:" || isBlockedHost(parsed.hostname)) {
        res.status(400).json({ error: "Only public HTTPS streaming links are supported." });
        return;
      }

      const host = parsed.hostname.toLowerCase();

      // 1. YouTube & YouTube Music
      if (
        host === "youtube.com" ||
        host === "www.youtube.com" ||
        host === "m.youtube.com" ||
        host === "music.youtube.com" ||
        host === "youtu.be"
      ) {
        const listId = parsed.searchParams.get("list")?.trim() || "";
        let videoId = parsed.searchParams.get("v")?.trim() || "";
        if (!videoId && host === "youtu.be") {
          videoId = parsed.pathname.replace(/^\/+/, "").split("/")[0] || "";
        }
        if (!videoId && parsed.pathname.startsWith("/shorts/")) {
          videoId = parsed.pathname.split("/")[2] || "";
        }

        const isPlaylist = Boolean(listId && /^[a-zA-Z0-9_-]{10,64}$/.test(listId) && !videoId);
        const isValidVideo = Boolean(videoId && /^[a-zA-Z0-9_-]{6,32}$/.test(videoId));

        if (!isPlaylist && !isValidVideo) {
          res.status(400).json({
            error: "Paste a YouTube / YouTube Music song link (watch?v=...) or playlist link (playlist?list=...).",
          });
          return;
        }

        const canonicalUrl = isPlaylist
          ? `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`
          : `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

        let title = isPlaylist ? "YouTube Music Playlist" : "YouTube Track";
        let subtitle = host === "music.youtube.com" ? "YouTube Music" : "YouTube";
        let artworkUrl = isValidVideo ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "";

        try {
          const oembedRes = await fetch(
            `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(canonicalUrl)}`
          );
          if (oembedRes.ok) {
            const meta = (await oembedRes.json()) as {
              title?: string;
              author_name?: string;
              thumbnail_url?: string;
            };
            if (meta.title) title = meta.title.slice(0, 140);
            if (meta.author_name) subtitle = `${meta.author_name.slice(0, 90)} · YouTube`;
            if (meta.thumbnail_url && meta.thumbnail_url.startsWith("https://")) {
              artworkUrl = meta.thumbnail_url;
            }
          }
        } catch {
          // Graceful fallback to extracted ID metadata
        }

        res.json({
          source: "youtube",
          kind: isPlaylist ? "playlist" : "track",
          title,
          subtitle,
          url: canonicalUrl,
          externalId: isPlaylist ? listId : videoId,
          artworkUrl,
          durationSeconds: 0,
        });
        return;
      }

      // 2. Spotify Track / Playlist / Album
      if (host === "open.spotify.com") {
        const match = /^\/(?:intl-[a-z]{2}\/)?(track|playlist|album)\/([a-zA-Z0-9]{10,32})/.exec(parsed.pathname);
        if (!match) {
          res.status(400).json({
            error: "Paste an open.spotify.com track, album, or playlist link.",
          });
          return;
        }
        const spType = match[1];
        const spId = match[2];
        const canonicalUrl = `https://open.spotify.com/${spType}/${spId}`;

        let title = `Spotify ${spType === "playlist" ? "Playlist" : spType === "album" ? "Album" : "Track"}`;
        let subtitle = "Spotify";
        let artworkUrl = "";

        try {
          const oembedRes = await fetch(
            `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`
          );
          if (oembedRes.ok) {
            const meta = (await oembedRes.json()) as {
              title?: string;
              provider_name?: string;
              thumbnail_url?: string;
            };
            if (meta.title) title = meta.title.slice(0, 140);
            if (meta.provider_name) subtitle = `${meta.provider_name} · ${spType}`;
            if (meta.thumbnail_url && meta.thumbnail_url.startsWith("https://")) {
              artworkUrl = meta.thumbnail_url;
            }
          }
        } catch {
          // Fallback metadata
        }

        res.json({
          source: "spotify",
          kind: spType === "track" ? "track" : "playlist",
          title,
          subtitle,
          url: canonicalUrl,
          externalId: `spotify:${spType}:${spId}`,
          artworkUrl,
          durationSeconds: 0,
        });
        return;
      }

      // 3. SoundCloud Track or Set
      if (host === "soundcloud.com" || host === "www.soundcloud.com" || host === "m.soundcloud.com") {
        const canonicalUrl = `https://soundcloud.com${parsed.pathname}`;
        const isPlaylist = parsed.pathname.includes("/sets/");
        let title = "SoundCloud Stream";
        let subtitle = "SoundCloud";
        let artworkUrl = "";

        try {
          const oembedRes = await fetch(
            `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(canonicalUrl)}`
          );
          if (oembedRes.ok) {
            const meta = (await oembedRes.json()) as {
              title?: string;
              author_name?: string;
              thumbnail_url?: string;
            };
            if (meta.title) title = meta.title.slice(0, 140);
            if (meta.author_name) subtitle = `${meta.author_name.slice(0, 90)} · SoundCloud`;
            if (meta.thumbnail_url && meta.thumbnail_url.startsWith("https://")) {
              artworkUrl = meta.thumbnail_url;
            }
          }
        } catch {
          // Fallback metadata
        }

        res.json({
          source: "soundcloud",
          kind: isPlaylist ? "playlist" : "track",
          title,
          subtitle,
          url: canonicalUrl,
          externalId: canonicalUrl.slice(0, 200),
          artworkUrl,
          durationSeconds: 0,
        });
        return;
      }

      // 4. Dailymotion Video (dailymotion.com/video/:id, dai.ly/:id, geo.dailymotion.com/player.html?video=:id)
      if (
        host === "dailymotion.com" ||
        host === "www.dailymotion.com" ||
        host === "dai.ly" ||
        host === "geo.dailymotion.com"
      ) {
        let dmId = "";
        if (host === "dai.ly") {
          dmId = parsed.pathname.split("/").filter(Boolean)[0] || "";
        } else if (host === "geo.dailymotion.com") {
          dmId = parsed.searchParams.get("video") || "";
        } else {
          const dmMatch = /\/(?:embed\/)?video\/([a-zA-Z0-9]+)/.exec(parsed.pathname);
          dmId = dmMatch?.[1] || "";
        }

        if (!/^[a-zA-Z0-9]{4,24}$/.test(dmId)) {
          res.status(400).json({ error: "Paste a valid Dailymotion video URL (e.g. dailymotion.com/video/x...)." });
          return;
        }

        const canonicalUrl = `https://www.dailymotion.com/video/${dmId}`;
        let title = "Dailymotion Video";
        let subtitle = "Dailymotion";
        let artworkUrl = "";

        try {
          const oembedRes = await fetch(
            `https://www.dailymotion.com/services/oembed?url=${encodeURIComponent(canonicalUrl)}`
          );
          if (oembedRes.ok) {
            const meta = (await oembedRes.json()) as {
              title?: string;
              author_name?: string;
              thumbnail_url?: string;
            };
            if (meta.title) title = meta.title.slice(0, 140);
            if (meta.author_name) subtitle = `${meta.author_name.slice(0, 90)} · Dailymotion`;
            if (meta.thumbnail_url && meta.thumbnail_url.startsWith("https://")) {
              artworkUrl = meta.thumbnail_url;
            }
          }
        } catch {
          // Fallback metadata
        }

        res.json({
          source: "dailymotion",
          kind: "video",
          title,
          subtitle,
          url: canonicalUrl,
          externalId: dmId,
          artworkUrl,
          durationSeconds: 0,
        });
        return;
      }

      // 5. Vimeo Public Video
      if (host === "vimeo.com" || host === "www.vimeo.com" || host === "player.vimeo.com") {
        const vmMatch = /\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/)?(\d{5,15})/.exec(parsed.pathname);
        const vimeoId = vmMatch?.[1] || "";
        if (!vimeoId) {
          res.status(400).json({ error: "Paste a valid Vimeo video link (e.g. vimeo.com/123456789)." });
          return;
        }
        const canonicalUrl = `https://vimeo.com/${vimeoId}`;
        let title = "Vimeo Video";
        let subtitle = "Vimeo";
        let artworkUrl = "";
        let durationSeconds = 0;

        try {
          const oembedRes = await fetch(
            `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(canonicalUrl)}`
          );
          if (oembedRes.ok) {
            const meta = (await oembedRes.json()) as {
              title?: string;
              author_name?: string;
              thumbnail_url?: string;
              duration?: number;
            };
            if (meta.title) title = meta.title.slice(0, 140);
            if (meta.author_name) subtitle = `${meta.author_name.slice(0, 90)} · Vimeo`;
            if (meta.thumbnail_url && meta.thumbnail_url.startsWith("https://")) {
              artworkUrl = meta.thumbnail_url;
            }
            if (typeof meta.duration === "number" && Number.isFinite(meta.duration)) {
              durationSeconds = Math.max(0, Math.round(meta.duration));
            }
          }
        } catch {
          // Fallback metadata
        }

        res.json({
          source: "vimeo",
          kind: "video",
          title,
          subtitle,
          url: canonicalUrl,
          externalId: vimeoId,
          artworkUrl,
          durationSeconds,
        });
        return;
      }

      // 6. PeerTube Public Video (/w/:shortId or /videos/watch/:id on any public HTTPS PeerTube instance)
      const ptMatch = /^\/(?:w|videos\/watch|videos\/embed)\/([a-zA-Z0-9_-]{6,48})/.exec(parsed.pathname);
      if (ptMatch) {
        const ptId = ptMatch[1];
        const canonicalUrl = `https://${host}/videos/watch/${ptId}`;
        const embedUrl = `https://${host}/videos/embed/${ptId}`;
        res.json({
          source: "peertube",
          kind: "video",
          title: `PeerTube Video (${host})`,
          subtitle: `${host} · PeerTube Public Video`,
          url: canonicalUrl,
          externalId: embedUrl,
          artworkUrl: "",
          durationSeconds: 0,
        });
        return;
      }

      // 7. Direct Public HTTPS HTML5 Video (.mp4, .webm, .ogv, .m4v, .mov) — client <video> plays directly through Web Audio Analog DSP
      const pathSlug = parsed.pathname.split("/").filter(Boolean).pop() || host;
      const cleanTitle = decodeURIComponent(pathSlug)
        .replace(/\.[a-z0-9]{2,5}$/i, "")
        .replace(/[-_]+/g, " ")
        .trim()
        .slice(0, 100);

      if (/\.(mp4|webm|ogv|m4v|mov)$/i.test(parsed.pathname)) {
        res.json({
          source: "video",
          kind: "video",
          title: cleanTitle ? cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1) : "HTML5 Video Stream",
          subtitle: `${host} · HTML5 Video (Analog EQ & VU)`,
          url: parsed.toString(),
          externalId: pathSlug.slice(0, 120),
          artworkUrl: "",
          durationSeconds: 0,
        });
        return;
      }

      // 8. Direct Public HTTPS Audio / Internet Radio Stream (no server fetch — client <audio> plays directly through Web Audio DSP)
      res.json({
        source: "radio",
        kind: "station",
        title: cleanTitle ? cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1) : host,
        subtitle: `${host} · Direct Analog DSP Stream`,
        url: parsed.toString(),
        externalId: host.slice(0, 120),
        artworkUrl: "",
        durationSeconds: 0,
      });
    } catch {
      res.status(500).json({ error: "Could not resolve that streaming URL." });
    }
  });

  // Zero-Key Dailymotion Public Video Search Proxy
  app.get("/api/dailymotion/search", async (req: Request, res: Response) => {
    const q = String(req.query.q || "").trim().slice(0, 120);
    const limitRaw = Number(req.query.limit || 10);
    const limit = Math.max(1, Math.min(16, Number.isFinite(limitRaw) ? Math.round(limitRaw) : 10));

    if (!q) {
      res.status(400).json({ error: "Enter a search query to browse Dailymotion videos." });
      return;
    }

    try {
      const params = new URLSearchParams({
        search: q,
        limit: String(limit),
        fields: "id,title,duration,thumbnail_360_url,thumbnail_url,embed_url,url,owner.screenname",
        flags: "no_explicit",
      });

      const dmRes = await fetch(`https://api.dailymotion.com/videos?${params.toString()}`);
      if (!dmRes.ok) {
        res.status(dmRes.status).json({ error: "Dailymotion search returned an error. Try again shortly." });
        return;
      }

      const payload = (await dmRes.json()) as {
        list?: Array<{
          id?: string;
          title?: string;
          duration?: number;
          thumbnail_360_url?: string;
          thumbnail_url?: string;
          embed_url?: string;
          url?: string;
          "owner.screenname"?: string;
        }>;
      };

      const results = (payload.list || [])
        .filter((item) => Boolean(item.id && /^[a-zA-Z0-9]{4,24}$/.test(item.id)))
        .map((item) => {
          const dmId = item.id!;
          const thumb =
            item.thumbnail_360_url?.startsWith("https://")
              ? item.thumbnail_360_url
              : item.thumbnail_url?.startsWith("https://")
                ? item.thumbnail_url
                : "";
          return {
            id: `dm_${dmId}`,
            externalId: dmId,
            title: (item.title || "Dailymotion Video").slice(0, 140),
            channelTitle: (item["owner.screenname"] || "Dailymotion").slice(0, 80),
            durationSeconds: typeof item.duration === "number" && Number.isFinite(item.duration) ? Math.max(0, Math.round(item.duration)) : 0,
            artworkUrl: thumb,
            url: `https://www.dailymotion.com/video/${dmId}`,
            embedUrl: `https://geo.dailymotion.com/player.html?video=${dmId}`,
          };
        });

      res.json({ results });
    } catch {
      res.status(502).json({ error: "Could not reach Dailymotion video search." });
    }
  });

  // YouTube Data API v3 Search & Playlist Inspection (optional YOUTUBE_API_KEY)
  app.get("/api/youtube/status", (_req: Request, res: Response) => {
    res.json({ configured: Boolean(process.env.YOUTUBE_API_KEY) });
  });

  app.get("/api/youtube/search", async (req: Request, res: Response) => {
    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: "YouTube search requires YOUTUBE_API_KEY in Settings > Secrets. You can still paste any YouTube or YouTube Music link directly.",
        needsKey: true,
      });
      return;
    }

    const q = String(req.query.q || "").trim().slice(0, 120);
    const kind = req.query.type === "playlist" ? "playlist" : "video";
    if (!q) {
      res.status(400).json({ error: "Enter a search query for YouTube Music." });
      return;
    }

    try {
      const params = new URLSearchParams({
        part: "snippet",
        q,
        type: kind,
        maxResults: "12",
        key: apiKey,
      });
      if (kind === "video") {
        params.set("videoEmbeddable", "true");
        params.set("videoCategoryId", "10");
      }

      const ytRes = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`);
      const payload = (await ytRes.json()) as {
        error?: { message?: string };
        items?: Array<{
          id?: { videoId?: string; playlistId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
          };
        }>;
      };

      if (!ytRes.ok) {
        res.status(ytRes.status).json({ error: payload.error?.message || "YouTube search failed." });
        return;
      }

      const results = (payload.items || [])
        .map((item) => {
          const externalId = kind === "playlist" ? item.id?.playlistId : item.id?.videoId;
          if (!externalId) return null;
          const url =
            kind === "playlist"
              ? `https://www.youtube.com/playlist?list=${externalId}`
              : `https://www.youtube.com/watch?v=${externalId}`;
          return {
            id: `yt_${externalId}`,
            kind: kind === "playlist" ? ("playlist" as const) : ("track" as const),
            externalId,
            title: (item.snippet?.title || "YouTube Track").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"'),
            channelTitle: item.snippet?.channelTitle || "YouTube",
            artworkUrl:
              item.snippet?.thumbnails?.high?.url ||
              item.snippet?.thumbnails?.medium?.url ||
              (kind === "video" ? `https://i.ytimg.com/vi/${externalId}/hqdefault.jpg` : ""),
            url,
          };
        })
        .filter((v): v is NonNullable<typeof v> => Boolean(v));

      res.json({ results });
    } catch {
      res.status(502).json({ error: "Could not reach YouTube Data API." });
    }
  });

  app.get("/api/youtube/playlist", async (req: Request, res: Response) => {
    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: "Playlist tracklisting requires YOUTUBE_API_KEY. You can still play the full YouTube playlist directly.",
        needsKey: true,
      });
      return;
    }

    const listId = String(req.query.listId || "").trim();
    if (!/^[a-zA-Z0-9_-]{10,64}$/.test(listId)) {
      res.status(400).json({ error: "Invalid YouTube playlist ID." });
      return;
    }

    try {
      const params = new URLSearchParams({
        part: "snippet",
        playlistId: listId,
        maxResults: "25",
        key: apiKey,
      });
      const ytRes = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${params.toString()}`);
      const payload = (await ytRes.json()) as {
        error?: { message?: string };
        items?: Array<{
          snippet?: {
            title?: string;
            videoOwnerChannelTitle?: string;
            channelTitle?: string;
            resourceId?: { videoId?: string };
            thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
          };
        }>;
      };

      if (!ytRes.ok) {
        res.status(ytRes.status).json({ error: payload.error?.message || "Could not load playlist items." });
        return;
      }

      const items = (payload.items || [])
        .map((item) => {
          const videoId = item.snippet?.resourceId?.videoId;
          if (!videoId || item.snippet?.title === "Private video" || item.snippet?.title === "Deleted video") {
            return null;
          }
          return {
            id: `yt_${videoId}`,
            kind: "track" as const,
            externalId: videoId,
            title: item.snippet?.title || "YouTube Track",
            channelTitle: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || "YouTube",
            artworkUrl:
              item.snippet?.thumbnails?.high?.url ||
              item.snippet?.thumbnails?.medium?.url ||
              `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            url: `https://www.youtube.com/watch?v=${videoId}`,
          };
        })
        .filter((v): v is NonNullable<typeof v> => Boolean(v));

      res.json({ items });
    } catch {
      res.status(502).json({ error: "Could not load YouTube playlist tracks." });
    }
  });

  // Spotify OAuth (Popup Flow + Iframe-Safe Cookie + In-Memory Bearer Session)
  app.get("/api/spotify/status", async (req: Request, res: Response) => {
    const configured = Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
    const active = configured ? await getValidSpotifySession(req) : null;
    const base = getAppBaseUrl();
    res.json({
      configured,
      connected: Boolean(active),
      displayName: active?.session.displayName,
      product: active?.session.product,
      email: active?.session.email,
      callbackUrlDev: `${base}/auth/spotify/callback`,
    });
  });

  app.get("/api/spotify/auth-url", (_req: Request, res: Response) => {
    const clientId = process.env.SPOTIFY_CLIENT_ID;
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error: "Spotify OAuth is not configured yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings > Secrets.",
        callbackUrl: getSpotifyRedirectUri(),
      });
      return;
    }

    // Prune stale states older than 10 minutes
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [k, ts] of spotifyOAuthStates.entries()) {
      if (ts < cutoff) spotifyOAuthStates.delete(k);
    }

    const state = crypto.randomBytes(16).toString("hex");
    spotifyOAuthStates.set(state, Date.now());

    const params = new URLSearchParams({
      client_id: clientId,
      response_type: "code",
      redirect_uri: getSpotifyRedirectUri(),
      scope: SPOTIFY_SCOPES,
      state,
      show_dialog: "true",
    });

    res.json({
      url: `https://accounts.spotify.com/authorize?${params.toString()}`,
      redirectUri: getSpotifyRedirectUri(),
    });
  });

  const handleSpotifyCallback = async (req: Request, res: Response) => {
    const code = String(req.query.code || "");
    const state = String(req.query.state || "");
    const errorParam = String(req.query.error || "");

    const renderPopupClose = (payload: Record<string, unknown>, message: string) => {
      const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.send(`<!DOCTYPE html><html><body style="background:#121110;color:#F3EFE8;font-family:sans-serif;padding:24px;">
        <p>${message}</p>
        <script>
          if (window.opener) {
            window.opener.postMessage(${safeJson}, '*');
            window.close();
          }
        </script>
      </body></html>`);
    };

    if (errorParam || !code || !state || !spotifyOAuthStates.has(state)) {
      renderPopupClose(
        { type: "OAUTH_AUTH_ERROR", provider: "spotify", error: errorParam || "Authorization cancelled or invalid state." },
        "Spotify sign-in was cancelled. You can close this window."
      );
      return;
    }
    spotifyOAuthStates.delete(state);

    const clientId = process.env.SPOTIFY_CLIENT_ID;
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      renderPopupClose(
        { type: "OAUTH_AUTH_ERROR", provider: "spotify", error: "Spotify credentials are missing on the server." },
        "Spotify configuration missing. You can close this window."
      );
      return;
    }

    try {
      const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
      const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
        method: "POST",
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: getSpotifyRedirectUri(),
        }),
      });

      const tokenData = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        error_description?: string;
      };

      if (!tokenRes.ok || !tokenData.access_token) {
        renderPopupClose(
          { type: "OAUTH_AUTH_ERROR", provider: "spotify", error: tokenData.error_description || "Token exchange failed." },
          "Could not complete Spotify sign-in. You can close this window."
        );
        return;
      }

      const meRes = await fetch("https://api.spotify.com/v1/me", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const me = meRes.ok
        ? ((await meRes.json()) as { display_name?: string; product?: string; email?: string })
        : {};

      const sid = crypto.randomBytes(24).toString("hex");
      spotifySessions.set(sid, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token || "",
        expiresAt: Date.now() + (tokenData.expires_in || 3600) * 1000,
        displayName: me.display_name || "Spotify Listener",
        product: me.product || "free",
        email: me.email || "",
      });

      res.setHeader(
        "Set-Cookie",
        `amberreel_sp_sid=${encodeURIComponent(sid)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=86400`
      );

      renderPopupClose(
        {
          type: "OAUTH_AUTH_SUCCESS",
          provider: "spotify",
          sessionToken: sid,
          displayName: me.display_name || "Spotify Listener",
          product: me.product || "free",
        },
        "Spotify connected! Returning to AmberReel..."
      );
    } catch {
      renderPopupClose(
        { type: "OAUTH_AUTH_ERROR", provider: "spotify", error: "Unexpected error during Spotify sign-in." },
        "Spotify sign-in failed. You can close this window."
      );
    }
  };

  app.get(["/auth/spotify/callback", "/auth/spotify/callback/"], handleSpotifyCallback);

  app.get("/api/spotify/token", async (req: Request, res: Response) => {
    const active = await getValidSpotifySession(req);
    if (!active) {
      res.status(401).json({ error: "Connect Spotify to stream with the Web Playback SDK." });
      return;
    }
    res.json({
      accessToken: active.session.accessToken,
      product: active.session.product,
      expiresAt: active.session.expiresAt,
    });
  });

  app.get("/api/spotify/playlists", async (req: Request, res: Response) => {
    const active = await getValidSpotifySession(req);
    if (!active) {
      res.status(401).json({ error: "Spotify session not active." });
      return;
    }
    try {
      const spRes = await fetch("https://api.spotify.com/v1/me/playlists?limit=24", {
        headers: { Authorization: `Bearer ${active.session.accessToken}` },
      });
      if (!spRes.ok) {
        res.status(spRes.status).json({ error: "Could not load Spotify playlists." });
        return;
      }
      const data = (await spRes.json()) as {
        items?: Array<{
          id: string;
          name: string;
          description?: string;
          uri: string;
          owner?: { display_name?: string };
          tracks?: { total?: number };
          images?: Array<{ url: string }>;
          external_urls?: { spotify?: string };
        }>;
      };
      const playlists = (data.items || []).map((pl) => ({
        id: pl.id,
        name: pl.name,
        description: pl.description || "",
        ownerName: pl.owner?.display_name || "Spotify",
        trackCount: pl.tracks?.total || 0,
        artworkUrl: pl.images?.[0]?.url || "",
        externalUrl: pl.external_urls?.spotify || `https://open.spotify.com/playlist/${pl.id}`,
        uri: pl.uri,
      }));
      res.json({ playlists });
    } catch {
      res.status(502).json({ error: "Could not reach Spotify API." });
    }
  });

  app.get("/api/spotify/playlists/:playlistId/tracks", async (req: Request, res: Response) => {
    const active = await getValidSpotifySession(req);
    if (!active) {
      res.status(401).json({ error: "Spotify session not active." });
      return;
    }
    const playlistId = String(req.params.playlistId || "").trim();
    if (!/^[a-zA-Z0-9]{10,40}$/.test(playlistId)) {
      res.status(400).json({ error: "Invalid Spotify playlist ID." });
      return;
    }
    try {
      const spRes = await fetch(
        `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/tracks?limit=30`,
        {
          headers: { Authorization: `Bearer ${active.session.accessToken}` },
        }
      );
      if (!spRes.ok) {
        res.status(spRes.status).json({ error: "Could not load Spotify playlist tracks." });
        return;
      }
      const data = (await spRes.json()) as {
        items?: Array<{
          track?: {
            id?: string;
            uri?: string;
            name?: string;
            duration_ms?: number;
            preview_url?: string | null;
            artists?: Array<{ name?: string }>;
            album?: { name?: string; images?: Array<{ url: string }> };
            external_urls?: { spotify?: string };
          };
        }>;
      };
      const tracks = (data.items || [])
        .map((row) => row.track)
        .filter((t): t is NonNullable<typeof t> => Boolean(t?.id && t?.uri))
        .map((t) => ({
          id: t.id!,
          uri: t.uri!,
          title: t.name || "Spotify Track",
          artist: (t.artists || []).map((a) => a.name).filter(Boolean).join(", ") || "Spotify",
          album: t.album?.name || "",
          durationSeconds: Math.round((t.duration_ms || 0) / 1000),
          artworkUrl: t.album?.images?.[0]?.url || "",
          externalUrl: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
          previewUrl: t.preview_url || null,
        }));
      res.json({ tracks });
    } catch {
      res.status(502).json({ error: "Could not load tracks from Spotify." });
    }
  });

  app.post("/api/spotify/disconnect", (req: Request, res: Response) => {
    const sid = getSpotifySessionId(req);
    if (sid) spotifySessions.delete(sid);
    res.setHeader(
      "Set-Cookie",
      "amberreel_sp_sid=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0"
    );
    res.json({ ok: true });
  });

  app.post("/api/analyze-scene", async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = (req.body ?? {}) as AnalyzeSceneBody;
      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({ error: "Please provide a scene image to analyze." });
        return;
      }
      const safeMime = mimeType && ALLOWED_IMAGE_MIMES.has(mimeType) ? mimeType : "image/jpeg";
      const ai = createGeminiClient();

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: imageBase64,
              },
            },
            {
              text:
                "You are an analog lo-fi beat producer scoring a scene photo for a study soundtrack studio. " +
                "Inspect the lighting, atmosphere, weather, and setting in this image and return a musical preset. " +
                `Choose moodId strictly from: ${VALID_MOOD_IDS.join(", ")}. ` +
                `Choose 2 to 4 instrument IDs strictly from: ${VALID_INSTRUMENT_IDS.join(", ")}. ` +
                "Choose a study-friendly BPM integer between 64 and 112. " +
                "Also recommend ambient foley mix levels (0 to 70 integers) for rain, vinyl crackle, cafe murmur, fireplace, night wind, and soft keyboard keys that match the scene.",
            },
          ],
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: "An evocative 2 to 4 word soundtrack title matching the photograph.",
              },
              moodId: {
                type: Type.STRING,
                description: "One of the valid mood IDs.",
              },
              bpm: {
                type: Type.INTEGER,
                description: "Tempo in BPM between 64 and 112.",
              },
              instruments: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "2 to 4 matching instrument IDs.",
              },
              sceneCaption: {
                type: Type.STRING,
                description: "One concise atmospheric sentence describing the scene for music generation.",
              },
              suggestedFoley: {
                type: Type.OBJECT,
                properties: {
                  rain: { type: Type.INTEGER },
                  vinyl: { type: Type.INTEGER },
                  cafe: { type: Type.INTEGER },
                  fireplace: { type: Type.INTEGER },
                  nightWind: { type: Type.INTEGER },
                  softKeys: { type: Type.INTEGER },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText) as {
        title?: string;
        moodId?: string;
        bpm?: number;
        instruments?: string[];
        sceneCaption?: string;
        suggestedFoley?: {
          rain?: number;
          vinyl?: number;
          cafe?: number;
          fireplace?: number;
          nightWind?: number;
          softKeys?: number;
        };
      };

      const safeMoodId = VALID_MOOD_IDS.includes(parsed.moodId ?? "")
        ? (parsed.moodId as string)
        : "midnight-study";
      const safeBpm = Math.max(60, Math.min(120, Math.round(Number(parsed.bpm) || 76)));
      const safeInstruments = (Array.isArray(parsed.instruments) ? parsed.instruments : [])
        .filter((id) => VALID_INSTRUMENT_IDS.includes(id))
        .slice(0, 4);

      const clampFoley = (n?: number, fallback = 0) => Math.max(0, Math.min(80, Math.round(Number(n) || fallback)));

      res.json({
        title: (parsed.title || "Midnight Tape Sketch").trim(),
        moodId: safeMoodId,
        bpm: safeBpm,
        instruments: safeInstruments.length > 0 ? safeInstruments : ["rhodes", "dusty-drums", "upright-bass"],
        sceneCaption: (parsed.sceneCaption || "Warm late-night atmosphere scored on analog magnetic tape.").trim(),
        suggestedFoley: {
          rain: clampFoley(parsed.suggestedFoley?.rain, 20),
          vinyl: clampFoley(parsed.suggestedFoley?.vinyl, 32),
          cafe: clampFoley(parsed.suggestedFoley?.cafe, 0),
          fireplace: clampFoley(parsed.suggestedFoley?.fireplace, 0),
          nightWind: clampFoley(parsed.suggestedFoley?.nightWind, 0),
          softKeys: clampFoley(parsed.suggestedFoley?.softKeys, 0),
        },
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/generate-cover", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as GenerateCoverBody;
      const title = (body.title || "Midnight Tape").trim();
      const moodLabel = (body.moodLabel || "Midnight Study").trim();
      const instruments = Array.isArray(body.instruments) ? body.instruments.slice(0, 4).join(", ") : "Rhodes electric piano";
      const sceneCaption = (body.sceneCaption || "").trim();

      const prompt = [
        "Square 1:1 vinyl album cover art photograph for an analog lo-fi study beat release.",
        `Atmosphere and mood: ${moodLabel}, evoked by "${title}".`,
        sceneCaption ? `Visual scene inspiration: ${sceneCaption}` : "",
        `Musical warmth inspired by ${instruments}.`,
        "Aesthetic: moody dark charcoal shadows, warm tungsten amber light highlights, tactile 35mm Leica film grain, shallow depth of field, cozy editorial still life or nocturnal urban window framing.",
        "Strictly NO text, NO typography, NO letters, NO logos, and NO watermarks anywhere in the image.",
      ]
        .filter(Boolean)
        .join(" ");

      const ai = createGeminiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite-image",
        contents: {
          parts: [{ text: prompt }],
        },
        config: {
          imageConfig: {
            aspectRatio: "1:1",
          },
        },
      });

      let coverDataUrl = "";
      let mimeType = "image/png";
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          mimeType = part.inlineData.mimeType ?? "image/png";
          coverDataUrl = `data:${mimeType};base64,${part.inlineData.data}`;
          break;
        }
      }

      if (!coverDataUrl) {
        res.status(502).json({ error: "Cover art model did not return an image. Try regenerating." });
        return;
      }

      res.json({ coverDataUrl, mimeType });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/generate-music", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as GenerateMusicBody;
      const lengthMode = body.lengthMode === "pro" ? "pro" : "clip";
      const model = lengthMode === "pro" ? "lyria-3-pro-preview" : "lyria-3-clip-preview";
      const bpm = Math.max(58, Math.min(130, Math.round(Number(body.bpm) || 76)));
      const moodLabel = (body.moodLabel || "Midnight Study").trim();
      const moodCue = (body.moodCue || "warm analog lo-fi chillhop with tape saturation and soft Rhodes harmonics").trim();
      const instrumentList =
        Array.isArray(body.instruments) && body.instruments.length > 0
          ? body.instruments.map((s) => String(s).trim()).filter(Boolean).join(", ")
          : "warm Rhodes electric piano, dusty boom-bap drums, deep upright bass";
      const customPrompt = (body.customPrompt || "").trim();
      const instrumentalOnly = body.instrumentalOnly !== false;
      const variationIndex = Number(body.variationIndex) || 0;

      const structureDirective =
        lengthMode === "clip"
          ? "Compose a cohesive, seamless 30-second lo-fi study loop with steady groove, consistent harmonic pocket, and clean turnaround suitable for continuous looping."
          : "Compose a rich, full-length royalty-free lo-fi study soundtrack with gentle dynamic progression, relaxed intro, steady hypnotic main groove, subtle melodic variations, and a warm tape-faded outro.";

      const vocalDirective = instrumentalOnly
        ? "Strictly instrumental only with no vocals, no lyrics, and no singing."
        : "Allow subtle wordless atmospheric vocal chops or airy hums if fitting, keeping the mix unobtrusive for focus.";

      const promptParts = [
        structureDirective,
        `Mood and aesthetic: ${moodLabel} — ${moodCue}.`,
        `Tempo: ${bpm} BPM with relaxed analog pocket and subtle swing.`,
        `Featured instrumentation: ${instrumentList}.`,
        "Production aesthetic: warm magnetic tape saturation, soft high-frequency roll-off, intimate room depth, cozy stereo width, zero harsh transients.",
        vocalDirective,
      ];

      if (variationIndex && VARIATION_CUES[variationIndex]) {
        promptParts.push(VARIATION_CUES[variationIndex]);
      }

      if (customPrompt) {
        promptParts.push(`Creator direction: ${customPrompt}`);
      }

      if (body.sceneImage?.base64) {
        promptParts.push(
          "Let the attached scene photograph guide the emotional color, lighting mood, and acoustic ambience of this composition."
        );
      }

      const fullPrompt = promptParts.join(" ");
      const ai = createGeminiClient();

      const contents =
        body.sceneImage?.base64 && ALLOWED_IMAGE_MIMES.has(body.sceneImage.mimeType)
          ? {
              parts: [
                { text: fullPrompt },
                {
                  inlineData: {
                    data: body.sceneImage.base64,
                    mimeType: body.sceneImage.mimeType,
                  },
                },
              ],
            }
          : fullPrompt;

      const stream = await ai.models.generateContentStream({
        model,
        contents,
      });

      const audioChunks: Buffer[] = [];
      let notesText = "";
      let mimeType = "audio/mpeg";

      for await (const chunk of stream) {
        const parts = chunk.candidates?.[0]?.content?.parts;
        if (!parts) continue;
        for (const part of parts) {
          if (part.inlineData?.data) {
            if (audioChunks.length === 0 && part.inlineData.mimeType) {
              mimeType = part.inlineData.mimeType;
            }
            audioChunks.push(Buffer.from(part.inlineData.data, "base64"));
          }
          if (part.text) {
            notesText += part.text;
          }
        }
      }

      if (audioChunks.length === 0) {
        res.status(502).json({
          error: "Lyria returned an empty audio stream. Try adjusting your prompt or retrying in a moment.",
        });
        return;
      }

      const audioBase64 = Buffer.concat(audioChunks).toString("base64");
      const audioDataUrl = `data:${mimeType};base64,${audioBase64}`;

      res.json({
        audioDataUrl,
        mimeType,
        notesText: notesText.trim(),
        modelUsed: model,
        promptUsed: fullPrompt,
        title: (body.titleHint || `${moodLabel} Tape ${bpm}`).trim(),
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === "true" ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`AmberReel studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start AmberReel server:", err);
  process.exit(1);
});
