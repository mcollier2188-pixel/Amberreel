import type { StudioTrack } from "../types/studio";
import { formatTimecode } from "./api";
import { studioAudio } from "./audioEngine";

export type VideoAspect = "16:9" | "9:16";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function generateLicenseCardPng(track: StudioTrack, creatorName: string): Promise<Blob> {
  const width = 1200;
  const height = 760;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");

  // Warm charcoal background
  ctx.fillStyle = "#121110";
  ctx.fillRect(0, 0, width, height);

  // Subtle brushed inner frame
  ctx.fillStyle = "#1A1917";
  ctx.beginPath();
  ctx.roundRect(40, 40, width - 80, height - 80, 18);
  ctx.fill();

  ctx.strokeStyle = "rgba(229, 154, 60, 0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(40, 40, width - 80, height - 80, 18);
  ctx.stroke();

  // Header brand + certificate ID
  ctx.fillStyle = "#E59A3C";
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText("AMBERREEL STUDIO", 84, 108);

  ctx.fillStyle = "#9A9286";
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.textAlign = "right";
  ctx.fillText(`CERTIFICATE ${track.licenseId}`, width - 84, 108);
  ctx.textAlign = "left";

  // Horizontal rule
  ctx.strokeStyle = "rgba(243, 239, 232, 0.1)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(84, 134);
  ctx.lineTo(width - 84, 134);
  ctx.stroke();

  // Optional cover thumbnail on right
  const artworkSrc = track.coverArtDataUrl || track.sceneThumbnailUrl;
  if (artworkSrc) {
    const img = await loadImage(artworkSrc);
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(width - 310, 168, 226, 226, 12);
      ctx.clip();
      const scale = Math.max(226 / img.width, 226 / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, width - 310 + (226 - dw) / 2, 168 + (226 - dh) / 2, dw, dh);
      ctx.restore();

      ctx.strokeStyle = "rgba(243, 239, 232, 0.14)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(width - 310, 168, 226, 226, 12);
      ctx.stroke();
    }
  }

  // Main Certificate Heading
  ctx.fillStyle = "#9A9286";
  ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText("Royalty-Free Master Audio License", 84, 194);

  ctx.fillStyle = "#F3EFE8";
  ctx.font = '700 44px "Bricolage Grotesque", sans-serif';
  const titleText = track.title.length > 28 ? `${track.title.slice(0, 27)}...` : track.title;
  ctx.fillText(titleText, 84, 252);

  // Metadata rows
  const createdDate = new Date(track.createdAt).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const fields: Array<[string, string]> = [
    ["Licensee / Creator", creatorName || "AmberReel Studio Creator"],
    ["Musical Spec", `${track.bpm} BPM  ·  ${track.moodLabel}  ·  ${formatTimecode(track.durationSeconds)}`],
    ["Instrumentation", track.instruments.join(", ") || "Analog Lo-Fi Ensemble"],
    ["Issued Date", createdDate],
    ["Engine Provenance", track.modelUsed === "lyria-3-pro-preview" ? "Lyria 3 Pro Master" : "Lyria 3 Clip Loop"],
  ];

  let y = 312;
  for (const [label, value] of fields) {
    ctx.fillStyle = "#9A9286";
    ctx.font = '500 14px "JetBrains Mono", monospace';
    ctx.fillText(label.toUpperCase(), 84, y);

    ctx.fillStyle = "#F3EFE8";
    ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(value.slice(0, 62), 296, y);
    y += 40;
  }

  // License terms box
  ctx.fillStyle = "#121110";
  ctx.beginPath();
  ctx.roundRect(84, 532, width - 168, 124, 12);
  ctx.fill();
  ctx.strokeStyle = "rgba(243, 239, 232, 0.08)";
  ctx.stroke();

  ctx.fillStyle = "#F0AE52";
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText("PERPETUAL ROYALTY-FREE USAGE CLEARANCE", 108, 566);

  ctx.fillStyle = "#C9C2B8";
  ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    "Cleared for worldwide commercial & non-commercial synchronization across YouTube, livestreams,",
    108,
    598
  );
  ctx.fillText(
    "podcasts, study videos, social reels, and indie media. No recurring royalties or attribution required.",
    108,
    624
  );

  // Footer verification line
  ctx.fillStyle = "#9A9286";
  ctx.font = '400 13px "JetBrains Mono", monospace';
  ctx.fillText(`Track ID: ${track.id}`, 84, 694);
  ctx.textAlign = "right";
  ctx.fillText("Generated in AmberReel Analog Beat Studio", width - 84, 694);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode license card PNG."));
    }, "image/png");
  });
}

export function generateLicenseReceiptTxt(track: StudioTrack, creatorName: string): Blob {
  const dateStr = new Date(track.createdAt).toISOString().split("T")[0];
  const lines = [
    "================================================================",
    "AMBERREEL STUDIO — ROYALTY-FREE AUDIO LICENSE RECEIPT",
    "================================================================",
    `Certificate ID : ${track.licenseId}`,
    `Track Title    : ${track.title}`,
    `Track ID       : ${track.id}`,
    `Creator        : ${creatorName || "AmberReel Studio Creator"}`,
    `Issued Date    : ${dateStr}`,
    `Musical Spec   : ${track.bpm} BPM | ${track.moodLabel} | ${formatTimecode(track.durationSeconds)}`,
    `Instruments    : ${track.instruments.join(", ")}`,
    `Audio Engine   : ${track.modelUsed}`,
    "",
    "GRANT OF RIGHTS:",
    "This soundtrack master is cleared for royalty-free personal and",
    "commercial synchronization in YouTube videos, livestreams, podcasts,",
    "study streams, TikTok/Reels, and editorial projects worldwide.",
    "",
    "Suggested Credit (optional):",
    `Music: "${track.title}" crafted in AmberReel Studio (${track.licenseId})`,
    "================================================================",
  ];
  return new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
}

export interface VideoExportOptions {
  track: StudioTrack;
  aspect: VideoAspect;
  durationSec: number;
  startAtSec: number;
  onProgress: (pct: number) => void;
  signal: AbortSignal;
  startPlaybackAt: (sec: number) => Promise<void>;
  pausePlayback: () => void;
}

export async function renderLoopingVideo(opts: VideoExportOptions): Promise<{ blob: Blob; ext: string }> {
  const { track, aspect, durationSec, startAtSec, onProgress, signal, startPlaybackAt, pausePlayback } = opts;

  if (typeof MediaRecorder === "undefined") {
    throw new Error("Video recording is not supported in this browser.");
  }

  const width = aspect === "16:9" ? 1280 : 720;
  const height = aspect === "16:9" ? 720 : 1280;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to initialize video canvas.");

  const artworkSrc = track.coverArtDataUrl || track.sceneThumbnailUrl || "";
  const artworkImg = artworkSrc ? await loadImage(artworkSrc) : null;

  const audioStream = studioAudio.getMediaStream();
  if (!audioStream) {
    throw new Error("Studio audio stream unavailable for recording.");
  }

  const canvasStream = canvas.captureStream(30);
  const combined = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...audioStream.getAudioTracks(),
  ]);

  const candidates = [
    { mime: "video/mp4;codecs=avc1,mp4a.40.2", ext: "mp4" },
    { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
    { mime: "video/webm;codecs=vp8,opus", ext: "webm" },
    { mime: "video/webm", ext: "webm" },
  ];
  const chosen = candidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) ?? { mime: "", ext: "webm" };

  const recorder = chosen.mime
    ? new MediaRecorder(combined, { mimeType: chosen.mime, videoBitsPerSecond: 4_200_000 })
    : new MediaRecorder(combined);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const recordDurationMs = Math.max(3000, Math.min(60_000, Math.round(durationSec * 1000)));
  const analyser = studioAudio.getAnalyser();
  const freqData = analyser ? new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)) : null;

  await startPlaybackAt(startAtSec);

  return new Promise((resolve, reject) => {
    let rafId = 0;
    let stopped = false;
    const startedAt = performance.now();

    const finish = (cancelled: boolean) => {
      if (stopped) return;
      stopped = true;
      window.cancelAnimationFrame(rafId);
      pausePlayback();
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
      if (cancelled) {
        reject(new Error("Video export cancelled."));
      }
    };

    signal.addEventListener("abort", () => finish(true), { once: true });

    recorder.onstop = () => {
      if (signal.aborted) return;
      const blob = new Blob(chunks, { type: chosen.mime || "video/webm" });
      resolve({ blob, ext: chosen.ext });
    };

    recorder.onerror = () => {
      finish(true);
      reject(new Error("Video recorder encountered an encoding error."));
    };

    const drawFrame = () => {
      if (stopped) return;
      const elapsedMs = performance.now() - startedAt;
      const progress = Math.min(1, elapsedMs / recordDurationMs);
      onProgress(Math.round(progress * 100));

      // 1. Background image with slow Ken Burns drift or warm studio charcoal gradient
      ctx.fillStyle = "#121110";
      ctx.fillRect(0, 0, width, height);

      if (artworkImg) {
        const zoom = 1.04 + 0.06 * Math.sin(progress * Math.PI);
        const baseScale = Math.max(width / artworkImg.width, height / artworkImg.height) * zoom;
        const dw = artworkImg.width * baseScale;
        const dh = artworkImg.height * baseScale;
        ctx.drawImage(artworkImg, (width - dw) / 2, (height - dh) / 2, dw, dh);
      } else {
        const grad = ctx.createRadialGradient(width * 0.5, height * 0.35, 60, width * 0.5, height * 0.5, width * 0.8);
        grad.addColorStop(0, "#2B241C");
        grad.addColorStop(1, "#0E0D0C");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // 2. Measured dark contrast scrim
      const scrim = ctx.createLinearGradient(0, 0, 0, height);
      scrim.addColorStop(0, "rgba(18, 17, 16, 0.45)");
      scrim.addColorStop(0.5, "rgba(18, 17, 16, 0.35)");
      scrim.addColorStop(1, "rgba(18, 17, 16, 0.90)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);

      // 3. Top studio label
      const padX = aspect === "16:9" ? 64 : 48;
      ctx.fillStyle = "rgba(243, 239, 232, 0.72)";
      ctx.font = '600 18px "JetBrains Mono", monospace';
      ctx.fillText("AMBERREEL STUDIO", padX, 64);

      ctx.textAlign = "right";
      ctx.fillStyle = "#F0AE52";
      ctx.fillText(`${track.bpm} BPM`, width - padX, 64);
      ctx.textAlign = "left";

      // 4. Track title & subtitle near lower third
      const bottomBase = height - (aspect === "16:9" ? 175 : 220);
      ctx.fillStyle = "#F3EFE8";
      ctx.font = aspect === "16:9" ? '700 46px "Bricolage Grotesque", sans-serif' : '700 38px "Bricolage Grotesque", sans-serif';
      const clippedTitle = track.title.length > 32 ? `${track.title.slice(0, 31)}...` : track.title;
      ctx.fillText(clippedTitle, padX, bottomBase);

      ctx.fillStyle = "#B8B0A4";
      ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${track.moodLabel}  ·  ${track.instruments.slice(0, 3).join(" · ")}`, padX, bottomBase + 34);

      // 5. Reactive live amber waveform bars
      const barCount = aspect === "16:9" ? 72 : 48;
      const waveY = bottomBase + 92;
      const waveW = width - padX * 2;
      const gap = 5;
      const barW = Math.max(4, (waveW - gap * (barCount - 1)) / barCount);

      if (analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
      }

      for (let i = 0; i < barCount; i++) {
        const binIdx = freqData ? Math.min(freqData.length - 1, Math.floor((i / barCount) * (freqData.length * 0.7))) : 0;
        const val = freqData ? freqData[binIdx] / 255 : 0.2;
        const h = Math.max(8, val * 76);
        const x = padX + i * (barW + gap);
        ctx.fillStyle = i / barCount <= progress ? "#E59A3C" : "rgba(243, 239, 232, 0.28)";
        ctx.beginPath();
        ctx.roundRect(x, waveY - h / 2, barW, h, 3);
        ctx.fill();
      }

      if (elapsedMs >= recordDurationMs) {
        finish(false);
        return;
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    recorder.start(250);
    rafId = window.requestAnimationFrame(drawFrame);
  });
}
