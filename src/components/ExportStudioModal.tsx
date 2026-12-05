import { useEffect, useRef, useState } from "react";
import { Award, Download, Film, FileText, FolderUp, Loader2, Music, X } from "lucide-react";
import type { StudioTrack } from "../types/studio";
import { formatPreciseTimecode, sanitizeFilename, triggerDownload } from "../lib/api";
import {
  generateLicenseCardPng,
  generateLicenseReceiptTxt,
  renderLoopingVideo,
  type VideoAspect,
} from "../lib/exportTools";

type ExportTab = "audio" | "video" | "license";

interface ExportStudioModalProps {
  isOpen: boolean;
  initialTab?: ExportTab;
  track: StudioTrack | null;
  defaultCreatorName: string;
  isExportingWav: boolean;
  isSavingToDrive: boolean;
  onClose: () => void;
  onExportMp3: (track: StudioTrack) => void;
  onExportMixedWav: (track: StudioTrack) => void;
  onSaveToGoogleDrive: (track: StudioTrack, format: "mp3" | "wav") => Promise<void>;
  onStartPlaybackAt: (sec: number) => Promise<void>;
  onPausePlayback: () => void;
  onNotice: (type: "success" | "error", text: string) => void;
}

export function ExportStudioModal({
  isOpen,
  initialTab = "audio",
  track,
  defaultCreatorName,
  isExportingWav,
  isSavingToDrive,
  onClose,
  onExportMp3,
  onExportMixedWav,
  onSaveToGoogleDrive,
  onStartPlaybackAt,
  onPausePlayback,
  onNotice,
}: ExportStudioModalProps) {
  const [tab, setTab] = useState<ExportTab>(initialTab);
  const [aspect, setAspect] = useState<VideoAspect>("16:9");
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [creatorName, setCreatorName] = useState(defaultCreatorName || "AmberReel Creator");
  const [isExportingLicense, setIsExportingLicense] = useState(false);
  const [pendingDriveSave, setPendingDriveSave] = useState<"mp3" | "wav" | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setPendingDriveSave(null);
      if (defaultCreatorName) {
        setCreatorName(defaultCreatorName);
      }
    }
  }, [isOpen, initialTab, defaultCreatorName]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isRecordingVideo && !isSavingToDrive) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isRecordingVideo, isSavingToDrive, onClose]);

  if (!isOpen || !track) return null;

  const trimmedStart = Math.max(0, track.trimStartSec || 0);
  const trimmedEnd =
    track.trimEndSec > trimmedStart ? track.trimEndSec : track.durationSeconds || 30;
  const loopLenSec = Math.max(2, trimmedEnd - trimmedStart);
  const videoDurationSec = Math.min(30, loopLenSec);

  const handleRenderVideo = async () => {
    if (!track.audioBlob || isRecordingVideo) return;
    setIsRecordingVideo(true);
    setVideoProgress(0);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { blob, ext } = await renderLoopingVideo({
        track,
        aspect,
        durationSec: videoDurationSec,
        startAtSec: trimmedStart,
        onProgress: setVideoProgress,
        signal: controller.signal,
        startPlaybackAt: onStartPlaybackAt,
        pausePlayback: onPausePlayback,
      });
      triggerDownload(blob, `${sanitizeFilename(track.title)}-${aspect.replace(":", "x")}.${ext}`);
      onNotice("success", `Exported ${aspect} looping video for "${track.title}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Video export failed.";
      if (!msg.includes("cancelled")) {
        onNotice("error", msg);
      }
    } finally {
      setIsRecordingVideo(false);
      abortRef.current = null;
    }
  };

  const handleCancelVideo = () => {
    abortRef.current?.abort();
  };

  const handleDownloadLicensePng = async () => {
    setIsExportingLicense(true);
    try {
      const blob = await generateLicenseCardPng(track, creatorName.trim() || "AmberReel Creator");
      triggerDownload(blob, `${sanitizeFilename(track.title)}-license-${track.licenseId}.png`);
      onNotice("success", `Downloaded royalty-free license card (${track.licenseId}).`);
    } catch {
      onNotice("error", "Could not generate license card PNG.");
    } finally {
      setIsExportingLicense(false);
    }
  };

  const handleDownloadLicenseTxt = () => {
    const blob = generateLicenseReceiptTxt(track, creatorName.trim() || "AmberReel Creator");
    triggerDownload(blob, `${sanitizeFilename(track.title)}-license-${track.licenseId}.txt`);
    onNotice("success", `Downloaded text license receipt (${track.licenseId}).`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export Studio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl rounded-xl border border-[#F3EFE8]/[0.12] bg-[#1A1917] p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#F3EFE8]/[0.08]">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#F3EFE8]">Export Studio</h2>
            <p className="mt-0.5 text-xs text-[#9A9286] truncate">
              {track.title} · {track.bpm} BPM · Loop {formatPreciseTimecode(loopLenSec)}
            </p>
          </div>
          <button
            type="button"
            disabled={isRecordingVideo}
            onClick={onClose}
            aria-label="Close export modal"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] p-1">
          {(
            [
              ["audio", "Audio Masters", Music],
              ["video", "Looping Video", Film],
              ["license", "License Card", Award],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              disabled={isRecordingVideo}
              onClick={() => setTab(key)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === key ? "bg-[#23211E] text-[#F3EFE8]" : "text-[#9A9286] hover:text-[#F3EFE8]"
              }`}
            >
              <Icon className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Tab 1: Audio Masters */}
        {tab === "audio" && (
          <div className="mt-5 space-y-4">
            <div className="rounded-lg border border-[#F3EFE8]/[0.08] bg-[#121110] p-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-[#F3EFE8]">Original Royalty-Free MP3</div>
                <p className="mt-0.5 text-xs text-[#9A9286]">
                  Clean stereo master straight from Lyria without ambient foley or EQ processing.
                </p>
              </div>
              <button
                type="button"
                disabled={!track.audioBlob}
                onClick={() => onExportMp3(track)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.12] bg-[#23211E] px-3.5 text-xs font-semibold text-[#F3EFE8] hover:border-[#F3EFE8]/30 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download MP3</span>
              </button>
            </div>

            <div className="rounded-lg border border-[#E59A3C]/30 bg-[#121110] p-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-[#F3EFE8]">Mastered &amp; Trimmed Stereo WAV</div>
                <p className="mt-0.5 text-xs text-[#9A9286]">
                  16-bit WAV baking in Loop Trim ({formatPreciseTimecode(trimmedStart)}–{formatPreciseTimecode(trimmedEnd)}),{" "}
                  {track.loopCrossfadeSec.toFixed(2)}s seamless edge crossfade, 3-band EQ, tape warmth, reverb, speed, and active foley.
                </p>
              </div>
              <button
                type="button"
                disabled={!track.audioBlob || isExportingWav}
                onClick={() => onExportMixedWav(track)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#E59A3C] px-3.5 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isExportingWav ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isExportingWav ? "Rendering..." : "Export WAV"}</span>
              </button>
            </div>

            {/* Save to Google Drive (with mandatory explicit user confirmation before upload) */}
            <div className="rounded-lg border border-[#F3EFE8]/[0.08] bg-[#121110] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[#F3EFE8]">Save Master to Google Drive</div>
                  <p className="mt-0.5 text-xs text-[#9A9286]">
                    Upload your clean MP3 or mastered stereo WAV directly into your Google Drive.
                  </p>
                </div>
                {!pendingDriveSave && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!track.audioBlob || isSavingToDrive}
                      onClick={() => setPendingDriveSave("mp3")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#F3EFE8]/[0.12] bg-[#23211E] px-3 text-xs font-medium text-[#F3EFE8] hover:border-[#F3EFE8]/30 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                    >
                      <FolderUp className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
                      <span>Drive MP3</span>
                    </button>
                    <button
                      type="button"
                      disabled={!track.audioBlob || isSavingToDrive || isExportingWav}
                      onClick={() => setPendingDriveSave("wav")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#E59A3C]/45 bg-[#E59A3C]/12 px-3 text-xs font-semibold text-[#F0AE52] hover:bg-[#E59A3C]/20 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                    >
                      <FolderUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Drive WAV</span>
                    </button>
                  </div>
                )}
              </div>

              {pendingDriveSave && (
                <div className="rounded-md border border-[#E59A3C]/45 bg-[#1A1917] p-3 space-y-2.5">
                  <p className="text-xs text-[#F3EFE8]">
                    Confirm upload: create{" "}
                    <span className="font-mono text-[#F0AE52]">
                      {sanitizeFilename(track.title)}
                      {pendingDriveSave === "wav" ? "-mastered-loop.wav" : "-master.mp3"}
                    </span>{" "}
                    in your Google Drive?
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={isSavingToDrive}
                      onClick={() => setPendingDriveSave(null)}
                      className="h-8 rounded-md border border-[#F3EFE8]/[0.12] bg-[#23211E] px-3 text-xs font-medium text-[#9A9286] hover:text-[#F3EFE8] disabled:opacity-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isSavingToDrive}
                      onClick={async () => {
                        const fmt = pendingDriveSave;
                        await onSaveToGoogleDrive(track, fmt);
                        setPendingDriveSave(null);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#E59A3C] px-3 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] disabled:opacity-60 cursor-pointer"
                    >
                      {isSavingToDrive && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                      <span>{isSavingToDrive ? "Uploading..." : "Confirm Upload"}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Looping Video */}
        {tab === "video" && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  ["16:9", "16:9 YouTube / Stream", "1280 × 720 HD landscape"],
                  ["9:16", "9:16 Reels / TikTok", "720 × 1280 vertical loop"],
                ] as const
              ).map(([ratio, title, desc]) => (
                <button
                  key={ratio}
                  type="button"
                  disabled={isRecordingVideo}
                  onClick={() => setAspect(ratio)}
                  className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                    aspect === ratio
                      ? "border-[#E59A3C]/70 bg-[#E59A3C]/[0.12]"
                      : "border-[#F3EFE8]/[0.08] bg-[#121110] hover:border-[#F3EFE8]/20"
                  }`}
                >
                  <div className="text-xs font-semibold text-[#F3EFE8]">{title}</div>
                  <div className="mt-0.5 text-[11px] text-[#9A9286]">{desc}</div>
                </button>
              ))}
            </div>

            <div className="rounded-lg border border-[#F3EFE8]/[0.08] bg-[#121110] p-4 text-xs text-[#9A9286] space-y-1.5">
              <div className="flex justify-between">
                <span>Backdrop Artwork</span>
                <span className="text-[#F3EFE8]">
                  {track.coverArtDataUrl
                    ? "AI Album Cover"
                    : track.sceneThumbnailUrl
                      ? "Scene Photograph"
                      : "Analog Studio Backdrop"}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Render Duration</span>
                <span className="font-mono text-[#F0AE52] tabular-nums">{videoDurationSec.toFixed(1)}s real-time capture</span>
              </div>
              <div className="flex justify-between">
                <span>Audio Mix</span>
                <span className="text-[#F3EFE8]">Includes live EQ, Warmth, Reverb &amp; Foley</span>
              </div>
            </div>

            {isRecordingVideo ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2 text-[#F3EFE8] font-medium">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E59A3C]" aria-hidden="true" />
                    Capturing animated canvas &amp; studio audio...
                  </span>
                  <span className="font-mono text-[#F0AE52] tabular-nums">{videoProgress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#0C0B0A]">
                  <div
                    className="h-full bg-[#E59A3C] transition-[width] duration-150"
                    style={{ width: `${videoProgress}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCancelVideo}
                  className="h-9 w-full rounded-lg border border-[#D65A5A]/45 bg-[#D65A5A]/10 text-xs font-semibold text-[#F5B5B5] hover:bg-[#D65A5A]/20 cursor-pointer"
                >
                  Cancel Video Capture
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!track.audioBlob}
                onClick={handleRenderVideo}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#E59A3C] px-4 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] disabled:opacity-45 cursor-pointer"
              >
                <Film className="h-4 w-4" aria-hidden="true" />
                <span>Render {aspect} Looping Video</span>
              </button>
            )}
          </div>
        )}

        {/* Tab 3: Royalty-Free License Card */}
        {tab === "license" && (
          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="license-creator-name" className="block text-xs font-semibold text-[#F3EFE8]">
                Creator / Channel Name on Certificate
              </label>
              <input
                id="license-creator-name"
                type="text"
                value={creatorName}
                onChange={(e) => setCreatorName(e.target.value)}
                maxLength={80}
                placeholder="Your channel or studio name"
                className="mt-1.5 h-9 w-full rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] px-3 text-xs text-[#F3EFE8] focus:border-[#E59A3C] focus:outline-none"
              />
            </div>

            <div className="rounded-lg border border-[#E59A3C]/30 bg-[#121110] p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between border-b border-[#F3EFE8]/[0.07] pb-2">
                <span className="font-mono font-semibold text-[#F0AE52]">{track.licenseId}</span>
                <span className="text-[#9A9286]">
                  {new Date(track.createdAt).toLocaleDateString()}
                </span>
              </div>
              <div className="font-display text-base font-semibold text-[#F3EFE8]">{track.title}</div>
              <div className="text-[#9A9286] tabular-nums">
                {track.bpm} BPM · {track.moodLabel} · {track.instruments.join(", ")}
              </div>
              <p className="pt-1 leading-relaxed text-[#C9C2B8]">
                Cleared for worldwide personal and commercial sync across YouTube, livestreams, podcasts, study channels, and social reels with zero recurring royalties.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isExportingLicense}
                onClick={handleDownloadLicensePng}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#E59A3C] px-4 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] disabled:opacity-60 cursor-pointer"
              >
                {isExportingLicense ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Award className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Download License PNG</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadLicenseTxt}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#F3EFE8]/[0.12] bg-[#23211E] px-4 text-xs font-semibold text-[#F3EFE8] hover:border-[#F3EFE8]/30 cursor-pointer"
              >
                <FileText className="h-4 w-4 text-[#E59A3C]" aria-hidden="true" />
                <span>Download Credit (.txt)</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
