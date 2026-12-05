import { useEffect } from "react";
import { Minimize2, Moon, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import type { PomodoroPhase, StreamItem, StudioTrack } from "../types/studio";
import { STREAM_SOURCE_META } from "../data/streamPresets";
import { formatTimecode } from "../lib/api";
import { WaveformVisualizer } from "./WaveformVisualizer";

interface FullscreenFocusOverlayProps {
  isOpen: boolean;
  track: StudioTrack | null;
  activeSource?: "amberreel" | "stream";
  activeStream?: StreamItem | null;
  peaks: number[];
  progress: number;
  isPlaying: boolean;
  foleyEnabled: boolean;
  phase: PomodoroPhase;
  secondsRemaining: number;
  isTimerRunning: boolean;
  sleepMinutes: number | null;
  sleepSecondsRemaining: number | null;
  onClose: () => void;
  onSelectPhase: (phase: PomodoroPhase) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onSetSleepMinutes: (minutes: number | null) => void;
  onTogglePlay: () => void;
  onToggleFoley: () => void;
  onSeek: (fraction: number) => void;
}

const DEFAULT_BACKDROP = "/src/assets/images/scene_rainy_desk_1796447186264.jpg";

export function FullscreenFocusOverlay({
  isOpen,
  track,
  activeSource = "amberreel",
  activeStream = null,
  peaks,
  progress,
  isPlaying,
  foleyEnabled,
  phase,
  secondsRemaining,
  isTimerRunning,
  sleepMinutes,
  sleepSecondsRemaining,
  onClose,
  onSelectPhase,
  onToggleTimer,
  onResetTimer,
  onSetSleepMinutes,
  onTogglePlay,
  onToggleFoley,
  onSeek,
}: FullscreenFocusOverlayProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isStreamActive = activeSource === "stream" && Boolean(activeStream);
  const backdropSrc = isStreamActive
    ? activeStream?.artworkUrl || DEFAULT_BACKDROP
    : track?.coverArtDataUrl || track?.sceneThumbnailUrl || DEFAULT_BACKDROP;
  const displayTitle = isStreamActive
    ? activeStream!.title
    : track
      ? track.title
      : "Ambient Study Room";
  const displaySubtitle = isStreamActive
    ? `${STREAM_SOURCE_META[activeStream!.source].label} · ${activeStream!.subtitle}`
    : track
      ? `${track.bpm} BPM · ${track.moodLabel}`
      : "Pure procedural foley soundscape";
  const canTogglePlayback = isStreamActive || Boolean(track?.audioBlob);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fullscreen Ambient Focus Mode"
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#121110] text-[#F3EFE8]"
    >
      {/* Atmospheric Scene Backdrop with Measured Scrim */}
      <img
        src={backdropSrc}
        alt={track ? track.title : "AmberReel focus desk atmosphere"}
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-45"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#121110]/80 via-[#121110]/65 to-[#121110]/95"
        aria-hidden="true"
      />

      {/* Top Strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-6 py-5 sm:px-10">
        <span className="font-display text-base font-semibold text-[#F3EFE8]">AmberReel Focus</span>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Auto-Fade Sleep Timer */}
          <div className="flex items-center gap-1 rounded-lg border border-[#F3EFE8]/15 bg-[#121110]/70 px-2 py-1 backdrop-blur-md">
            <Moon className="h-3.5 w-3.5 text-[#E59A3C] shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-medium text-[#9A9286] mr-1 whitespace-nowrap">
              {sleepSecondsRemaining !== null ? `Fade ${formatTimecode(sleepSecondsRemaining)}` : "Sleep Fade"}
            </span>
            {([null, 15, 30, 60] as Array<number | null>).map((mins) => {
              const active = sleepMinutes === mins;
              return (
                <button
                  key={mins === null ? "off" : mins}
                  type="button"
                  onClick={() => onSetSleepMinutes(mins)}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? "bg-[#E59A3C] text-[#121110] font-semibold"
                      : "text-[#F3EFE8]/75 hover:bg-[#23211E] hover:text-[#F3EFE8]"
                  }`}
                >
                  {mins === null ? "Off" : `${mins}m`}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#F3EFE8]/20 bg-[#121110]/70 px-3.5 text-xs font-medium text-[#F3EFE8] backdrop-blur-md hover:border-[#F3EFE8]/40 whitespace-nowrap cursor-pointer"
          >
            <Minimize2 className="h-4 w-4" aria-hidden="true" />
            <span>Exit Focus (Esc)</span>
          </button>
        </div>
      </div>

      {/* Center Oversized Pomodoro Clock */}
      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-col items-center px-6 text-center">
        <div className="flex items-center gap-1 rounded-lg border border-[#F3EFE8]/[0.12] bg-[#121110]/70 p-1 backdrop-blur-md">
          {(
            [
              ["focus", "Focus"],
              ["shortBreak", "Short Break"],
              ["longBreak", "Long Break"],
            ] as Array<[PomodoroPhase, string]>
          ).map(([p, label]) => (
            <button
              key={p}
              type="button"
              onClick={() => onSelectPhase(p)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                phase === p ? "bg-[#E59A3C] text-[#121110] font-semibold" : "text-[#F3EFE8]/75 hover:text-[#F3EFE8]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-8 font-mono text-7xl font-semibold tracking-tight text-[#F3EFE8] sm:text-8xl tabular-nums">
          {formatTimecode(secondsRemaining)}
        </div>

        <div className="mt-7 flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleTimer}
            className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#E59A3C] px-7 text-sm font-semibold text-[#121110] hover:bg-[#F0AE52] cursor-pointer"
          >
            {isTimerRunning ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            <span>{isTimerRunning ? "Pause Session" : "Start Focus"}</span>
          </button>

          <button
            type="button"
            onClick={onResetTimer}
            aria-label="Reset focus timer"
            className="flex h-12 w-12 items-center justify-center rounded-lg border border-[#F3EFE8]/20 bg-[#121110]/70 text-[#F3EFE8] backdrop-blur-md hover:border-[#F3EFE8]/40 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Bottom Minimal Deck & Live Waveform */}
      <div className="relative z-10 mx-auto w-full max-w-4xl px-6 pb-8 sm:px-10">
        <div className="rounded-xl border border-[#F3EFE8]/[0.12] bg-[#121110]/75 p-4 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="min-w-0">
              <div className="truncate font-display text-sm font-semibold text-[#F3EFE8]">
                {displayTitle}
              </div>
              <div className="text-xs text-[#9A9286] truncate">
                {displaySubtitle}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {canTogglePlayback && (
                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/15 bg-[#23211E] px-3 text-xs font-medium text-[#F3EFE8] hover:border-[#E59A3C]/60 cursor-pointer"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span>
                    {isPlaying
                      ? isStreamActive
                        ? "Pause Stream"
                        : "Pause Tape"
                      : isStreamActive
                        ? "Play Stream"
                        : "Play Tape"}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleFoley}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium cursor-pointer ${
                  foleyEnabled
                    ? "border-[#E59A3C]/50 bg-[#E59A3C]/15 text-[#F0AE52]"
                    : "border-[#F3EFE8]/15 bg-[#23211E] text-[#9A9286]"
                }`}
              >
                {foleyEnabled ? <Volume2 className="h-3.5 w-3.5" aria-hidden="true" /> : <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{foleyEnabled ? "Foley On" : "Foley Off"}</span>
              </button>
            </div>
          </div>

          <WaveformVisualizer
            peaks={isStreamActive ? [] : peaks}
            progress={progress}
            isPlaying={isPlaying}
            isFoleyPlaying={foleyEnabled}
            hasTrack={canTogglePlayback}
            onSeek={onSeek}
          />
        </div>
      </div>
    </div>
  );
}
