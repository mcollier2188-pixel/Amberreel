import { useState } from "react";
import {
  Award,
  Check,
  CloudDownload,
  Download,
  Gauge,
  Heart,
  Image as ImageIcon,
  Loader2,
  Pause,
  Pencil,
  Play,
  Power,
  Repeat,
  RotateCcw,
  Scissors,
  SkipBack,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { EQ_PRESETS, REVERB_SPACES } from "../data/studioPresets";
import type { ABLoopState, MasteringFxState, MixerSettings, StudioTrack } from "../types/studio";
import { formatPreciseTimecode, formatTimecode } from "../lib/api";
import { AnalogVuMeters } from "./AnalogVuMeters";
import { WaveformVisualizer } from "./WaveformVisualizer";

type DeckSubTab = "mastering" | "trim";

interface TapeDeckProps {
  track: StudioTrack | null;
  takeSiblings: StudioTrack[];
  peaks: number[];
  isPlaying: boolean;
  isFoleyPlaying: boolean;
  isGenerating: boolean;
  isGeneratingCover: boolean;
  isRadioRunning: boolean;
  isCrossfading: boolean;
  generationProgressLabel: string;
  generationElapsedSec: number;
  currentTime: number;
  duration: number;
  mixer: MixerSettings;
  slowedReverbActive: boolean;
  abLoop: ABLoopState;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (fraction: number) => void;
  onToggleSlowedReverb: () => void;
  onSetLoopPointA: () => void;
  onSetLoopPointB: () => void;
  onClearABLoop: () => void;
  onSelectTake: (trackId: string) => void;
  onToggleFavorite: (id: string) => void;
  onRenameTrack: (id: string, title: string) => void;
  onChangeMixer: (patch: Partial<MixerSettings>) => void;
  onChangeFx: (patch: Partial<MasteringFxState>) => void;
  onUpdateTrim: (trimStartSec: number, trimEndSec: number, loopCrossfadeSec: number) => void;
  onGenerateCoverForTrack: (track: StudioTrack) => void;
  onRerenderCloudTrack: (track: StudioTrack) => void;
  onOpenExportModal: (initialTab: "audio" | "video" | "license") => void;
}

const SPEED_STOPS = [0.75, 0.85, 1.0, 1.1, 1.25];

function TapeReelSvg({ spinning, speed }: { spinning: boolean; speed: number }) {
  return (
    <svg
      viewBox="0 0 80 80"
      className={`h-14 w-14 sm:h-16 sm:w-16 shrink-0 text-[#F3EFE8]/70 ${spinning ? "animate-reel" : ""}`}
      style={spinning ? { animationDuration: `${(5.5 / Math.max(0.5, speed)).toFixed(2)}s` } : undefined}
      aria-hidden="true"
    >
      <circle cx="40" cy="40" r="37" fill="#161513" stroke="rgba(243,239,232,0.16)" strokeWidth="1.5" />
      <circle cx="40" cy="40" r="28" fill="none" stroke="rgba(229,154,60,0.22)" strokeWidth="5" />
      <circle cx="40" cy="40" r="14" fill="#23211E" stroke="rgba(243,239,232,0.2)" strokeWidth="1.2" />
      <path d="M40 12 L45 26 L35 26 Z" fill="#0C0B0A" />
      <path d="M64 54 L50 51 L55 43 Z" fill="#0C0B0A" />
      <path d="M16 54 L25 43 L30 51 Z" fill="#0C0B0A" />
      <circle cx="40" cy="40" r="4.5" fill="#E59A3C" />
    </svg>
  );
}

export function TapeDeck({
  track,
  takeSiblings,
  peaks,
  isPlaying,
  isFoleyPlaying,
  isGenerating,
  isGeneratingCover,
  isRadioRunning,
  isCrossfading,
  generationProgressLabel,
  generationElapsedSec,
  currentTime,
  duration,
  mixer,
  slowedReverbActive,
  abLoop,
  onTogglePlay,
  onRestart,
  onSeek,
  onToggleSlowedReverb,
  onSetLoopPointA,
  onSetLoopPointB,
  onClearABLoop,
  onSelectTake,
  onToggleFavorite,
  onRenameTrack,
  onChangeMixer,
  onChangeFx,
  onUpdateTrim,
  onGenerateCoverForTrack,
  onRerenderCloudTrack,
  onOpenExportModal,
}: TapeDeckProps) {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [subTab, setSubTab] = useState<DeckSubTab>("mastering");

  const effectiveDuration = duration > 0 ? duration : track?.durationSeconds || 30;
  const trimStart = track ? Math.max(0, Math.min(effectiveDuration - 2, track.trimStartSec || 0)) : 0;
  const trimEnd = track
    ? Math.max(trimStart + 2, Math.min(effectiveDuration, track.trimEndSec > 0 ? track.trimEndSec : effectiveDuration))
    : effectiveDuration;
  const loopCrossfade = track?.loopCrossfadeSec ?? 0.35;

  const hasABRegion = abLoop.pointA !== null && abLoop.pointB !== null && abLoop.pointB > abLoop.pointA + 0.3;
  const progress = effectiveDuration > 0 ? Math.min(1, currentTime / effectiveDuration) : 0;
  const trimStartFrac =
    effectiveDuration > 0
      ? (hasABRegion ? abLoop.pointA! : abLoop.pointA !== null ? abLoop.pointA : trimStart) / effectiveDuration
      : 0;
  const trimEndFrac =
    effectiveDuration > 0 ? (hasABRegion ? abLoop.pointB! : trimEnd) / effectiveDuration : 1;

  const artworkSrc = track?.coverArtDataUrl || track?.sceneThumbnailUrl || null;
  const hasPlayableAudio = Boolean(track?.audioBlob);

  const startRename = () => {
    if (!track) return;
    setDraftTitle(track.title);
    setIsEditingTitle(true);
  };

  const commitRename = () => {
    if (track && draftTitle.trim()) {
      onRenameTrack(track.id, draftTitle.trim());
    }
    setIsEditingTitle(false);
  };

  return (
    <section
      aria-label="Analog Mastering Tape Deck"
      className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5 sm:p-6"
    >
      {/* Top Track Identity & Export Actions */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#F3EFE8]/[0.07]">
        <div className="flex items-start gap-3.5 min-w-0">
          {track && (
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[#F3EFE8]/[0.12] bg-[#0C0B0A]">
              {artworkSrc ? (
                <img
                  src={artworkSrc}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#23211E] to-[#121110]">
                  <ImageIcon className="h-5 w-5 text-[#9A9286]" aria-hidden="true" />
                </div>
              )}
              <button
                type="button"
                disabled={isGeneratingCover}
                onClick={() => onGenerateCoverForTrack(track)}
                title={artworkSrc ? "Regenerate AI album cover art" : "Generate AI album cover art"}
                className="absolute inset-x-0 bottom-0 bg-black/75 py-0.5 text-[10px] font-medium text-[#F0AE52] transition-opacity hover:bg-black/90 disabled:opacity-60 cursor-pointer"
              >
                {isGeneratingCover ? "Art..." : artworkSrc ? "New Art" : "Gen Art"}
              </button>
            </div>
          )}

          <div className="min-w-0">
            {track ? (
              <>
                <div className="flex items-center gap-2">
                  {isEditingTitle ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename();
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        maxLength={120}
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        autoFocus
                        className="h-8 rounded-md border border-[#E59A3C] bg-[#121110] px-2.5 font-display text-lg font-semibold text-[#F3EFE8] focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Save track title"
                        className="flex h-8 w-8 items-center justify-center rounded-md bg-[#E59A3C] text-[#121110] cursor-pointer"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F3EFE8] truncate">
                        {track.title}
                      </h2>
                      <button
                        type="button"
                        onClick={startRename}
                        aria-label="Rename track"
                        className="flex h-7 w-7 items-center justify-center rounded-md text-[#9A9286] transition-colors hover:bg-[#23211E] hover:text-[#F3EFE8] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>

                {/* Unboxed metadata with typographic separators */}
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9A9286]">
                  <span className="font-mono tabular-nums text-[#F0AE52]">{track.bpm} BPM</span>
                  <span aria-hidden="true">·</span>
                  <span>{track.moodLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{track.lengthMode === "clip" ? "30s Loop" : "Full Track"}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11px]">{track.licenseId}</span>
                  {isRadioRunning && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#5FA67A]">
                        {isCrossfading ? "Radio Crossfading" : "Study Radio On Air"}
                      </span>
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F3EFE8]">
                  Analog Master Deck
                </h2>
                <p className="mt-1 text-xs text-[#9A9286]">
                  Generate 1–3 lo-fi takes from the composer, or enable the 6-channel ambient foley mixer below.
                </p>
              </>
            )}
          </div>
        </div>

        {track && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFavorite(track.id)}
              aria-label={track.isFavorite ? "Remove from favorites" : "Save to favorites"}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                track.isFavorite
                  ? "border-[#E59A3C]/50 bg-[#E59A3C]/15 text-[#F0AE52]"
                  : "border-[#F3EFE8]/[0.1] bg-[#23211E] text-[#9A9286] hover:text-[#F3EFE8]"
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${track.isFavorite ? "fill-current" : ""}`} aria-hidden="true" />
              <span>{track.isFavorite ? "Favorited" : "Favorite"}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenExportModal("license")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#23211E] px-3 text-xs font-medium text-[#F3EFE8] transition-colors hover:border-[#F3EFE8]/25 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Award className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              <span>License Card</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenExportModal("audio")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E59A3C]/45 bg-[#E59A3C]/12 px-3 text-xs font-semibold text-[#F0AE52] transition-colors hover:bg-[#E59A3C]/20 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export Studio</span>
            </button>
          </div>
        )}
      </div>

      {/* A / B / C Take Switcher when multiple takes exist */}
      {takeSiblings.length > 1 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] px-3.5 py-2">
          <span className="text-xs font-medium text-[#9A9286]">Audition Variations</span>
          <div className="flex items-center gap-1.5">
            {takeSiblings.map((sib, i) => {
              const active = sib.id === track?.id;
              const label = sib.takeLabel || ["A", "B", "C"][i] || String(i + 1);
              return (
                <button
                  key={sib.id}
                  type="button"
                  onClick={() => onSelectTake(sib.id)}
                  className={`h-7 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? "bg-[#E59A3C] text-[#121110]"
                      : "bg-[#23211E] text-[#9A9286] hover:text-[#F3EFE8]"
                  }`}
                >
                  Take {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Recessed Analog Tape Window & Live Waveform */}
      <div className="mt-4 rounded-lg border border-[#F3EFE8]/[0.08] bg-[#0C0B0A] p-4 sm:p-5">
        <div className="flex items-center gap-4">
          <div className="hidden sm:block">
            <TapeReelSvg spinning={isPlaying} speed={mixer.playbackRate} />
          </div>

          <div className="min-w-0 flex-1">
            {isGenerating ? (
              <div className="flex h-28 flex-col items-center justify-center gap-2 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#E59A3C]" aria-hidden="true" />
                <div className="text-sm font-medium text-[#F3EFE8]">{generationProgressLabel}</div>
                <div className="font-mono text-xs text-[#9A9286] tabular-nums">
                  Elapsed {formatTimecode(generationElapsedSec)} · Mastering stereo audio
                </div>
              </div>
            ) : track && !hasPlayableAudio ? (
              <div className="flex h-28 flex-col items-center justify-center gap-2.5 text-center">
                <p className="text-xs text-[#9A9286]">
                  Synced from cloud library. Raw audio isn&apos;t cached on this browser yet.
                </p>
                <button
                  type="button"
                  onClick={() => onRerenderCloudTrack(track)}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#E59A3C] px-4 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] cursor-pointer"
                >
                  <CloudDownload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Re-render Audio from Cloud Recipe</span>
                </button>
              </div>
            ) : (
              <WaveformVisualizer
                peaks={peaks}
                progress={progress}
                trimStartFraction={trimStartFrac}
                trimEndFraction={trimEndFrac}
                isPlaying={isPlaying}
                isFoleyPlaying={isFoleyPlaying}
                hasTrack={hasPlayableAudio}
                onSeek={onSeek}
              />
            )}
          </div>

          <div className="hidden sm:block">
            <TapeReelSvg spinning={isPlaying} speed={mixer.playbackRate} />
          </div>
        </div>

        {/* Recessed Timecode & Stereo Analog VU Meters Footer */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#F3EFE8]/[0.06] pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="font-mono text-[#F3EFE8] tabular-nums">
              <span>{formatTimecode(currentTime)}</span>
              <span className="mx-1.5 text-[#9A9286]">/</span>
              <span className="text-[#9A9286]">{formatTimecode(effectiveDuration)}</span>
            </div>

            <span aria-hidden="true" className="text-[#9A9286]/50">
              ·
            </span>

            <span className="text-[#9A9286]">
              {hasPlayableAudio
                ? hasABRegion
                  ? `A-B Loop ${formatPreciseTimecode(abLoop.pointA!)} – ${formatPreciseTimecode(abLoop.pointB!)}`
                  : `Loop ${formatPreciseTimecode(trimStart)} – ${formatPreciseTimecode(trimEnd)}`
                : isFoleyPlaying
                  ? "Ambient foley active"
                  : "Tape deck idle"}
            </span>

            <span aria-hidden="true" className="text-[#9A9286]/50">
              ·
            </span>

            <span className="font-mono tabular-nums text-[#F0AE52]">{mixer.playbackRate.toFixed(2)}x</span>
          </div>

          <AnalogVuMeters active={(isPlaying || isFoleyPlaying) && !mixer.isMuted} />
        </div>
      </div>

      {/* Primary Transport & Speed Controls */}
      <div className="mt-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!hasPlayableAudio}
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause playback" : "Play track"}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#E59A3C] px-5 text-sm font-semibold text-[#121110] transition-colors hover:bg-[#F0AE52] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPlaying ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            <span>{isPlaying ? "Pause" : "Play Tape"}</span>
          </button>

          <button
            type="button"
            disabled={!hasPlayableAudio}
            onClick={onRestart}
            aria-label="Restart from loop start"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#F3EFE8]/[0.1] bg-[#23211E] text-[#F3EFE8] transition-colors hover:border-[#F3EFE8]/25 disabled:opacity-40 cursor-pointer"
          >
            <SkipBack className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onChangeMixer({ isLooping: !mixer.isLooping })}
            className={`inline-flex h-11 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mixer.isLooping
                ? "border-[#E59A3C]/55 bg-[#E59A3C]/15 text-[#F0AE52]"
                : "border-[#F3EFE8]/[0.1] bg-[#23211E] text-[#9A9286] hover:text-[#F3EFE8]"
            }`}
          >
            <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{mixer.isLooping ? "Loop On" : "Loop Off"}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeMixer({ isMuted: !mixer.isMuted })}
            aria-label={mixer.isMuted ? "Unmute audio" : "Mute audio"}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              mixer.isMuted
                ? "border-[#D65A5A]/50 bg-[#D65A5A]/15 text-[#F08A8A]"
                : "border-[#F3EFE8]/[0.1] bg-[#23211E] text-[#F3EFE8] hover:border-[#F3EFE8]/25"
            }`}
          >
            {mixer.isMuted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>

        {/* Tape Speed & Pitch Selector */}
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A9286]">
            <Gauge className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
            Speed
          </span>

          <div className="flex items-center gap-1 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] p-1">
            {SPEED_STOPS.map((stop) => {
              const active = Math.abs(mixer.playbackRate - stop) < 0.01;
              return (
                <button
                  key={stop}
                  type="button"
                  onClick={() => onChangeMixer({ playbackRate: stop })}
                  className={`rounded-md px-2 py-1 font-mono text-xs tabular-nums transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? "bg-[#23211E] text-[#F0AE52]" : "text-[#9A9286] hover:text-[#F3EFE8]"
                  }`}
                >
                  {stop.toFixed(2)}x
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onChangeMixer({ preservePitch: !mixer.preservePitch })}
            className={`h-9 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !mixer.preservePitch
                ? "border-[#E59A3C]/50 bg-[#E59A3C]/12 text-[#F0AE52]"
                : "border-[#F3EFE8]/[0.1] bg-[#23211E] text-[#9A9286] hover:text-[#F3EFE8]"
            }`}
          >
            {mixer.preservePitch ? "Preserve Pitch" : "Tape Pitch Shift"}
          </button>
        </div>
      </div>

      {/* One-Tap Slowed + Reverb & A-B Loop Repeat Strip */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={slowedReverbActive}
            onClick={onToggleSlowedReverb}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              slowedReverbActive
                ? "border-[#E59A3C] bg-[#E59A3C] text-[#121110] hover:bg-[#F0AE52]"
                : "border-[#E59A3C]/45 bg-[#E59A3C]/12 text-[#F0AE52] hover:bg-[#E59A3C]/22"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{slowedReverbActive ? "Slowed + Reverb On" : "Slowed + Reverb"}</span>
          </button>
          <span className="text-[11px] text-[#9A9286] hidden sm:inline">
            {slowedReverbActive ? "0.85x pitch drop · Hall reverb · Warm tape" : "One-tap 0.85x analog pitch drop & hall reverb"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#9A9286] mr-1">A-B Repeat</span>
          <button
            type="button"
            disabled={!hasPlayableAudio}
            onClick={onSetLoopPointA}
            className={`h-9 rounded-md border px-2.5 font-mono text-xs tabular-nums transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer ${
              abLoop.pointA !== null
                ? "border-[#E59A3C]/65 bg-[#E59A3C]/18 text-[#F0AE52]"
                : "border-[#F3EFE8]/[0.1] bg-[#1A1917] text-[#F3EFE8] hover:border-[#E59A3C]/50"
            }`}
          >
            {abLoop.pointA !== null ? `A ${formatTimecode(abLoop.pointA)}` : "Set A"}
          </button>

          <button
            type="button"
            disabled={!hasPlayableAudio || abLoop.pointA === null}
            onClick={onSetLoopPointB}
            className={`h-9 rounded-md border px-2.5 font-mono text-xs tabular-nums transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer ${
              abLoop.pointB !== null
                ? "border-[#E59A3C]/65 bg-[#E59A3C]/18 text-[#F0AE52]"
                : "border-[#F3EFE8]/[0.1] bg-[#1A1917] text-[#F3EFE8] hover:border-[#E59A3C]/50"
            }`}
          >
            {abLoop.pointB !== null ? `B ${formatTimecode(abLoop.pointB)}` : "Set B"}
          </button>

          {(abLoop.pointA !== null || abLoop.pointB !== null) && (
            <button
              type="button"
              onClick={onClearABLoop}
              aria-label="Clear A-B loop markers"
              className="inline-flex h-9 items-center gap-1 rounded-md border border-[#F3EFE8]/[0.1] bg-[#23211E] px-2.5 text-xs text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Mastering FX & Loop Trimming Hardware Rack */}
      <div className="mt-5 border-t border-[#F3EFE8]/[0.08] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] p-1">
            <button
              type="button"
              onClick={() => setSubTab("mastering")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                subTab === "mastering" ? "bg-[#23211E] text-[#F3EFE8]" : "text-[#9A9286] hover:text-[#F3EFE8]"
              }`}
            >
              <Sliders className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              <span>Tone &amp; Mastering</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab("trim")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                subTab === "trim" ? "bg-[#23211E] text-[#F3EFE8]" : "text-[#9A9286] hover:text-[#F3EFE8]"
              }`}
            >
              <Scissors className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              <span>Loop Trim &amp; Crossfade</span>
            </button>
          </div>

          {subTab === "mastering" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-[#F3EFE8]/[0.06] bg-[#121110] p-1">
                {REVERB_SPACES.map((space) => {
                  const activeSpace = (mixer.fx.reverbSpace ?? "room") === space.id;
                  return (
                    <button
                      key={space.id}
                      type="button"
                      onClick={() => onChangeFx({ reverbSpace: space.id, eqPreset: "custom" })}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeSpace ? "bg-[#23211E] text-[#F0AE52]" : "text-[#9A9286] hover:text-[#F3EFE8]"
                      }`}
                    >
                      {space.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => onChangeMixer({ fxBypassed: !mixer.fxBypassed })}
                title="A/B compare dry master vs analog FX chain (Shortcut: B)"
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mixer.fxBypassed
                    ? "border-[#D65A5A]/50 bg-[#D65A5A]/15 text-[#F5B5B5]"
                    : "border-[#E59A3C]/45 bg-[#E59A3C]/12 text-[#F0AE52]"
                }`}
              >
                <Power className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{mixer.fxBypassed ? "FX Bypassed" : "FX Active"}</span>
              </button>
            </div>
          )}

          {subTab === "trim" && track && (
            <button
              type="button"
              onClick={() => onUpdateTrim(0, effectiveDuration, 0.35)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#F3EFE8]/[0.1] bg-[#121110] px-2.5 text-xs text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset Full Loop</span>
            </button>
          )}
        </div>

        {/* Sub-tab 1: 8 Mastering Presets + 3-Band EQ + Tape Warmth, Wow & Flutter, Bus Glue, Stereo Width & Reverb */}
        {subTab === "mastering" && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {EQ_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeFx({ ...preset.fx, eqPreset: preset.id })}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mixer.fx.eqPreset === preset.id
                      ? "border-[#E59A3C]/65 bg-[#E59A3C]/[0.14] text-[#F0AE52]"
                      : "border-[#F3EFE8]/[0.07] bg-[#121110] text-[#9A9286] hover:border-[#F3EFE8]/20 hover:text-[#F3EFE8]"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9A9286]">Low (120Hz)</span>
                  <span className="font-mono text-[#F3EFE8] tabular-nums">
                    {mixer.fx.eqLowDb >= 0 ? `+${mixer.fx.eqLowDb.toFixed(1)}` : mixer.fx.eqLowDb.toFixed(1)} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={mixer.fx.eqLowDb}
                  aria-label="Low band EQ gain"
                  onChange={(e) => onChangeFx({ eqLowDb: Number(e.target.value), eqPreset: "custom" })}
                  className="studio-fader w-full"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9A9286]">Mid (1.1kHz)</span>
                  <span className="font-mono text-[#F3EFE8] tabular-nums">
                    {mixer.fx.eqMidDb >= 0 ? `+${mixer.fx.eqMidDb.toFixed(1)}` : mixer.fx.eqMidDb.toFixed(1)} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={mixer.fx.eqMidDb}
                  aria-label="Mid band EQ gain"
                  onChange={(e) => onChangeFx({ eqMidDb: Number(e.target.value), eqPreset: "custom" })}
                  className="studio-fader w-full"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9A9286]">High (6.5kHz)</span>
                  <span className="font-mono text-[#F3EFE8] tabular-nums">
                    {mixer.fx.eqHighDb >= 0 ? `+${mixer.fx.eqHighDb.toFixed(1)}` : mixer.fx.eqHighDb.toFixed(1)} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={mixer.fx.eqHighDb}
                  aria-label="High band EQ gain"
                  onChange={(e) => onChangeFx({ eqHighDb: Number(e.target.value), eqPreset: "custom" })}
                  className="studio-fader w-full"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#F0AE52]">
                    {REVERB_SPACES.find((s) => s.id === (mixer.fx.reverbSpace ?? "room"))?.label ?? "Room"} Reverb
                  </span>
                  <span className="font-mono text-[#F0AE52] tabular-nums">{mixer.fx.reverbMix}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={mixer.fx.reverbMix}
                  aria-label="Stereo reverb mix"
                  onChange={(e) => onChangeFx({ reverbMix: Number(e.target.value), eqPreset: "custom" })}
                  className="studio-fader w-full"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#F0AE52]">Tape Warmth</span>
                  <span className="font-mono text-[#F0AE52] tabular-nums">{mixer.fx.tapeWarmth}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={mixer.fx.tapeWarmth}
                  aria-label="Analog tape warmth saturation"
                  onChange={(e) => onChangeFx({ tapeWarmth: Number(e.target.value), eqPreset: "custom" })}
                  className="studio-fader w-full"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#F0AE52]">Wow &amp; Flutter</span>
                  <span className="font-mono text-[#F0AE52] tabular-nums">{mixer.fx.tapeFlutter ?? 0}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={mixer.fx.tapeFlutter ?? 0}
                  aria-label="Analog tape wow and flutter"
                  onChange={(e) => onChangeFx({ tapeFlutter: Number(e.target.value), eqPreset: "custom" })}
                  className="studio-fader w-full"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9A9286]">Bus Glue Comp</span>
                  <span className="font-mono text-[#F3EFE8] tabular-nums">{mixer.fx.busComp ?? 0}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={mixer.fx.busComp ?? 0}
                  aria-label="Analog bus glue compression"
                  onChange={(e) => onChangeFx({ busComp: Number(e.target.value), eqPreset: "custom" })}
                  className="studio-fader w-full"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9A9286]">Stereo Width</span>
                  <span className="font-mono text-[#F3EFE8] tabular-nums">
                    {(mixer.fx.stereoWidth ?? 100) === 0 ? "Mono" : `${mixer.fx.stereoWidth ?? 100}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={150}
                  step={2}
                  value={mixer.fx.stereoWidth ?? 100}
                  aria-label="Stereo width imaging"
                  onChange={(e) => onChangeFx({ stereoWidth: Number(e.target.value), eqPreset: "custom" })}
                  className="studio-fader w-full"
                />
              </div>
            </div>
          </div>
        )}

        {/* Sub-tab 2: Loop Trimming & Seamless Crossfade */}
        {subTab === "trim" && (
          <div className="mt-4">
            {!track ? (
              <p className="text-xs text-[#9A9286]">Load or generate a track to trim loop In/Out markers.</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#9A9286]">Loop In (Start)</span>
                    <span className="font-mono text-[#F0AE52] tabular-nums">
                      {formatPreciseTimecode(trimStart)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, effectiveDuration - 2)}
                    step={0.1}
                    value={trimStart}
                    aria-label="Loop start trim point"
                    onChange={(e) => {
                      const nextStart = Number(e.target.value);
                      const clampedEnd = Math.max(nextStart + 2, trimEnd);
                      onUpdateTrim(nextStart, Math.min(effectiveDuration, clampedEnd), loopCrossfade);
                    }}
                    className="studio-fader w-full"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#9A9286]">Loop Out (End)</span>
                    <span className="font-mono text-[#F0AE52] tabular-nums">
                      {formatPreciseTimecode(trimEnd)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={Math.min(effectiveDuration, trimStart + 2)}
                    max={effectiveDuration}
                    step={0.1}
                    value={trimEnd}
                    aria-label="Loop end trim point"
                    onChange={(e) => {
                      const nextEnd = Number(e.target.value);
                      onUpdateTrim(trimStart, Math.max(trimStart + 2, nextEnd), loopCrossfade);
                    }}
                    className="studio-fader w-full"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#9A9286]">Seamless Crossfade</span>
                    <span className="font-mono text-[#F3EFE8] tabular-nums">{loopCrossfade.toFixed(2)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={loopCrossfade}
                    aria-label="Loop edge crossfade duration"
                    onChange={(e) => onUpdateTrim(trimStart, trimEnd, Number(e.target.value))}
                    className="studio-fader w-full"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
