import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Flame,
  Image as ImageIcon,
  Minimize2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  FocusStreakStats,
  FocusTask,
  PomodoroPhase,
  StreamItem,
  StudioTrack,
  VisualizerMode,
} from "../types/studio";
import { STREAM_SOURCE_META } from "../data/streamPresets";
import { formatTimecode } from "../lib/api";
import { AudioReactiveCanvas } from "./AudioReactiveCanvas";
import { WaveformVisualizer } from "./WaveformVisualizer";

export interface FocusWallpaperOption {
  id: string;
  label: string;
  kind: "builtin-image" | "builtin-gradient" | "custom-image" | "custom-video";
  src?: string;
}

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
  visualizerMode: VisualizerMode;
  selectedWallpaperId: string;
  customWallpapers: FocusWallpaperOption[];
  activeTask: FocusTask | null;
  streakStats: FocusStreakStats;
  onChangeVisualizerMode: (mode: VisualizerMode) => void;
  onSelectWallpaper: (id: string) => void;
  onUploadWallpaper: (file: File) => void;
  onDeleteCustomWallpaper: (id: string) => void;
  onToggleTaskCompleted?: (taskId: string) => void;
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

const BUILTIN_WALLPAPERS: FocusWallpaperOption[] = [
  { id: "auto", label: "Active Track Art", kind: "builtin-image" },
  { id: "rainy-desk", label: "Rainy Desk", kind: "builtin-image", src: DEFAULT_BACKDROP },
  { id: "amber-obsidian", label: "Amber Obsidian", kind: "builtin-gradient" },
  { id: "midnight-tape", label: "Midnight Tape", kind: "builtin-gradient" },
];

const VISUALIZER_MODES: Array<{ id: VisualizerMode; label: string }> = [
  { id: "bars", label: "Bars" },
  { id: "scope", label: "Scope" },
  { id: "halo", label: "Halo" },
  { id: "off", label: "Off" },
];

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
  visualizerMode,
  selectedWallpaperId,
  customWallpapers,
  activeTask,
  streakStats,
  onChangeVisualizerMode,
  onSelectWallpaper,
  onUploadWallpaper,
  onDeleteCustomWallpaper,
  onToggleTaskCompleted,
  onClose,
  onSelectPhase,
  onToggleTimer,
  onResetTimer,
  onSetSleepMinutes,
  onTogglePlay,
  onToggleFoley,
  onSeek,
}: FullscreenFocusOverlayProps) {
  const [wallpaperMenuOpen, setWallpaperMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
  const autoBackdropSrc = isStreamActive
    ? activeStream?.artworkUrl || DEFAULT_BACKDROP
    : track?.coverArtDataUrl || track?.sceneThumbnailUrl || DEFAULT_BACKDROP;

  const allWallpapers = [...BUILTIN_WALLPAPERS, ...customWallpapers];
  const chosenWallpaper = allWallpapers.find((w) => w.id === selectedWallpaperId) ?? BUILTIN_WALLPAPERS[0];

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
      {/* Selected Wallpaper Backdrop */}
      {chosenWallpaper.kind === "custom-video" && chosenWallpaper.src ? (
        <video
          key={chosenWallpaper.src}
          src={chosenWallpaper.src}
          autoPlay
          loop
          muted
          playsInline
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
        />
      ) : chosenWallpaper.kind === "builtin-gradient" ? (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${
            chosenWallpaper.id === "midnight-tape"
              ? "bg-[radial-gradient(circle_at_50%_35%,rgba(95,166,122,0.18),rgba(18,17,16,0.96)_68%)]"
              : "bg-[radial-gradient(circle_at_50%_35%,rgba(229,154,60,0.22),rgba(18,17,16,0.97)_68%)]"
          }`}
        />
      ) : (
        <img
          src={chosenWallpaper.id === "auto" ? autoBackdropSrc : chosenWallpaper.src || autoBackdropSrc}
          alt={chosenWallpaper.label}
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-48"
        />
      )}

      {/* Measured Readability Scrim */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#121110]/80 via-[#121110]/58 to-[#121110]/94"
        aria-hidden="true"
      />

      {/* Live Audio-Reactive Canvas Visualizer */}
      <AudioReactiveCanvas mode={visualizerMode} isActive={isPlaying || foleyEnabled} />

      {/* Hidden File Input for Custom Photo / Looping Video Wallpaper */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUploadWallpaper(file);
          e.currentTarget.value = "";
        }}
      />

      {/* Top Strip */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2.5 px-5 py-4 sm:px-10 sm:py-5">
        <div className="flex items-center gap-3">
          <span className="font-display text-base font-semibold text-[#F3EFE8]">AmberReel Focus</span>
          {streakStats.currentStreakDays > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-mono text-[#F0AE52] tabular-nums">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              {streakStats.currentStreakDays}d streak
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Visualizer Mode Selector */}
          <div className="flex items-center gap-1 rounded-lg border border-[#F3EFE8]/15 bg-[#121110]/70 px-1.5 py-1 backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 text-[#E59A3C] ml-1 shrink-0" aria-hidden="true" />
            {VISUALIZER_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeVisualizerMode(m.id)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  visualizerMode === m.id
                    ? "bg-[#E59A3C] text-[#121110] font-semibold"
                    : "text-[#F3EFE8]/75 hover:bg-[#23211E] hover:text-[#F3EFE8]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Wallpaper Switcher */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setWallpaperMenuOpen((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/15 bg-[#121110]/70 px-3 text-xs font-medium text-[#F3EFE8] backdrop-blur-md hover:border-[#E59A3C]/60 whitespace-nowrap cursor-pointer"
            >
              <ImageIcon className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              <span>Wallpaper</span>
            </button>

            {wallpaperMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl border border-[#F3EFE8]/[0.14] bg-[#1A1917]/95 p-3 shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between pb-2 border-b border-[#F3EFE8]/[0.08]">
                  <span className="text-xs font-semibold text-[#F3EFE8]">Focus Wallpapers</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-md bg-[#E59A3C]/18 px-2 py-1 text-[11px] font-semibold text-[#F0AE52] hover:bg-[#E59A3C]/30 cursor-pointer"
                  >
                    <Upload className="h-3 w-3" aria-hidden="true" />
                    <span>Upload</span>
                  </button>
                </div>

                <div className="mt-2 space-y-1 max-h-52 overflow-y-auto">
                  {allWallpapers.map((wp) => {
                    const selected = chosenWallpaper.id === wp.id;
                    const isCustom = wp.kind === "custom-image" || wp.kind === "custom-video";
                    return (
                      <div key={wp.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectWallpaper(wp.id);
                            setWallpaperMenuOpen(false);
                          }}
                          className={`flex-1 truncate rounded-md px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                            selected
                              ? "bg-[#E59A3C] text-[#121110] font-semibold"
                              : "text-[#F3EFE8]/85 hover:bg-[#23211E]"
                          }`}
                        >
                          {wp.label}
                          {wp.kind === "custom-video" ? " · Video" : ""}
                        </button>
                        {isCustom && (
                          <button
                            type="button"
                            aria-label={`Delete ${wp.label}`}
                            onClick={() => onDeleteCustomWallpaper(wp.id)}
                            className="flex h-7 w-7 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F08A8A] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Auto-Fade Sleep Timer */}
          <div className="flex items-center gap-1 rounded-lg border border-[#F3EFE8]/15 bg-[#121110]/70 px-2 py-1 backdrop-blur-md">
            <Moon className="h-3.5 w-3.5 text-[#E59A3C] shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-medium text-[#9A9286] mr-1 whitespace-nowrap">
              {sleepSecondsRemaining !== null ? `Fade ${formatTimecode(sleepSecondsRemaining)}` : "Sleep"}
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/20 bg-[#121110]/70 px-3 text-xs font-medium text-[#F3EFE8] backdrop-blur-md hover:border-[#F3EFE8]/40 whitespace-nowrap cursor-pointer"
          >
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exit (Esc)</span>
          </button>
        </div>
      </div>

      {/* Center Oversized Pomodoro Clock & Active Task */}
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

        <div className="mt-7 font-mono text-7xl font-semibold tracking-tight text-[#F3EFE8] sm:text-8xl tabular-nums">
          {formatTimecode(secondsRemaining)}
        </div>

        {activeTask && (
          <button
            type="button"
            onClick={() => onToggleTaskCompleted?.(activeTask.id)}
            className="mt-4 inline-flex max-w-md items-center gap-2 rounded-lg border border-[#F3EFE8]/[0.14] bg-[#121110]/65 px-3.5 py-2 text-xs text-[#F3EFE8] backdrop-blur-md hover:border-[#E59A3C]/60 cursor-pointer"
          >
            {activeTask.completed ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5FA67A]" aria-hidden="true" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-[#E59A3C]" aria-hidden="true" />
            )}
            <span className={`truncate ${activeTask.completed ? "line-through text-[#9A9286]" : ""}`}>
              {activeTask.title}
            </span>
          </button>
        )}

        <div className="mt-6 flex items-center gap-3">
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
      <div className="relative z-10 mx-auto w-full max-w-4xl px-5 pb-6 sm:px-10 sm:pb-8">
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
