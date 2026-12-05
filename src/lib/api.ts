import { getFirebaseAuthHeaders } from "./firebase";
import type { FoleyLevels, SceneImageAttachment, TrackLengthMode } from "../types/studio";

export interface SceneAnalysisResult {
  title: string;
  moodId: string;
  bpm: number;
  instruments: string[];
  sceneCaption: string;
  suggestedFoley: FoleyLevels;
}

export interface GenerateMusicRequest {
  moodLabel: string;
  moodCue: string;
  bpm: number;
  instruments: string[];
  lengthMode: TrackLengthMode;
  customPrompt: string;
  titleHint: string;
  instrumentalOnly: boolean;
  variationIndex?: number;
  sceneImage: { base64: string; mimeType: string } | null;
}

export interface GenerateMusicResponse {
  audioDataUrl: string;
  mimeType: string;
  notesText: string;
  modelUsed: string;
  promptUsed: string;
  title: string;
}

export interface GenerateCoverRequest {
  title: string;
  moodLabel: string;
  instruments: string[];
  sceneCaption?: string;
}

export interface GenerateCoverResponse {
  coverDataUrl: string;
  mimeType: string;
}

export async function analyzeScenePhoto(imageBase64: string, mimeType: string): Promise<SceneAnalysisResult> {
  const authHeaders = await getFirebaseAuthHeaders();
  const res = await fetch("/api/analyze-scene", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders },
    body: JSON.stringify({ imageBase64, mimeType }),
  });
  const data = (await res.json()) as SceneAnalysisResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || "Could not analyze the scene photograph.");
  }
  return data;
}

export async function generateStudioMusic(payload: GenerateMusicRequest): Promise<GenerateMusicResponse> {
  const authHeaders = await getFirebaseAuthHeaders();
  const res = await fetch("/api/generate-music", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as GenerateMusicResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || "Music generation failed.");
  }
  return data;
}

export async function generateCoverArt(payload: GenerateCoverRequest): Promise<GenerateCoverResponse> {
  const authHeaders = await getFirebaseAuthHeaders();
  const res = await fetch("/api/generate-cover", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as GenerateCoverResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || "Cover art generation failed.");
  }
  return data;
}

export function generateLicenseId(): string {
  const year = new Date().getFullYear();
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `AR-${year}-${rand}`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = /data:([^;]+);base64/.exec(header || "");
  const mime = mimeMatch ? mimeMatch[1] : "audio/mpeg";
  const binary = atob(base64 || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function fileToSceneAttachment(file: File): Promise<SceneImageAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const [, base64 = ""] = dataUrl.split(",");
      resolve({
        name: file.name,
        dataUrl,
        base64,
        mimeType: file.type || "image/jpeg",
      });
    };
    reader.onerror = () => reject(new Error("Could not read the selected image file."));
    reader.readAsDataURL(file);
  });
}

export async function urlToSceneAttachment(url: string, name: string, caption?: string): Promise<SceneImageAttachment> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Could not load starter scene image.");
  }
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to encode starter scene image."));
    reader.readAsDataURL(blob);
  });
  const [, base64 = ""] = dataUrl.split(",");
  return {
    name,
    dataUrl,
    base64,
    mimeType: blob.type || "image/jpeg",
    caption,
  };
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function sanitizeFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "amberreel-track"
  );
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatPreciseTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}
