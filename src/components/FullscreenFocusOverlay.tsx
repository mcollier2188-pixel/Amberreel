import { useEffect } from "react";
import { Minimize2, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import type { PomodoroPhase, StudioTrack } from "../types/studio";
import { formatTimecode } from "../lib/api";
import { WaveformVisualizer } from "./WaveformVisualizer";

interface FullscreenFocusOverlayProps {
  isOpen: boolean;
  track: StudioTrack | null;
  peaks: number[];
  progress: number;
  isPlaying: boolean;
  foleyEnabled: boolean;
  phase: PomodoroPhase;
  secondsRemaining: number;
  isTimerRunning: boolean;
  onClose: () => void;
  onSelectPhase: (phase: PomodoroPhase) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onTogglePlay: () => void;
  onToggleFoley: () => void;
  onSeek: (fraction: number) => void;
}

const DEFAULT_BACKDROP = "/src/assets/images/scene_rainy_desk_1796447186264.jpg";

export function FullscreenFocusOverlay({
  isOpen,
  track,
  peaks,
  progress,
  isPlaying,
  foleyEnabled,
  phase,
  secondsRemaining,
  isTimerRunning,
  onClose,
  onSelectPhase,
  onToggleTimer,
  onResetTimer,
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

  const backdropSrc = track?.coverArtDataUrl || track?.sceneThumbnailUrl || DEFAULT_BACKDROP;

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
      <div className="relative z-10 flex items-center justify-between px-6 py-5 sm:px-10">
        <span className="font-display text-base font-semibold text-[#F3EFE8]">AmberReel Focus</span>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#F3EFE8]/20 bg-[#121110]/70 px-3.5 text-xs font-medium text-[#F3EFE8] backdrop-blur-md hover:border-[#F3EFE8]/40 cursor-pointer"
        >
          <Minimize2 className="h-4 w-4" aria-hidden="true" />
          <span>Exit Focus (Esc)</span>
        </button>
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
                {track ? track.title : "Ambient Study Room"}
              </div>
              <div className="text-xs text-[#9A9286]">
                {track ? `${track.bpm} BPM · ${track.moodLabel}` : "Pure procedural foley soundscape"}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {track && track.audioBlob && (
                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/15 bg-[#23211E] px-3 text-xs font-medium text-[#F3EFE8] hover:border-[#E59A3C]/60 cursor-pointer"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span>{isPlaying ? "Pause Tape" : "Play Tape"}</span>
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
            peaks={peaks}
            progress={progress}
            isPlaying={isPlaying}
            isFoleyPlaying={foleyEnabled}
            hasTrack={Boolean(track?.audioBlob)}
            onSeek={onSeek}
          />
        </div>
      </div>
    </div>
  );
}
