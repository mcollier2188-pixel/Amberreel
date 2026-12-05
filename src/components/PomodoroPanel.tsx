import { Link2, Maximize2, Minus, Pause, Play, Plus, RotateCcw } from "lucide-react";
import type { PomodoroDurations, PomodoroPhase } from "../types/studio";
import { formatTimecode } from "../lib/api";

interface PomodoroPanelProps {
  phase: PomodoroPhase;
  durations: PomodoroDurations;
  secondsRemaining: number;
  isRunning: boolean;
  completedSessions: number;
  syncWithAudio: boolean;
  expanded?: boolean;
  onSelectPhase: (phase: PomodoroPhase) => void;
  onToggleRun: () => void;
  onReset: () => void;
  onToggleSync: () => void;
  onUpdateDuration: (phase: PomodoroPhase, minutes: number) => void;
  onEnterFullscreen: () => void;
}

const PHASE_LABELS: Record<PomodoroPhase, string> = {
  focus: "Focus",
  shortBreak: "Short Break",
  longBreak: "Long Break",
};

export function PomodoroPanel({
  phase,
  durations,
  secondsRemaining,
  isRunning,
  completedSessions,
  syncWithAudio,
  expanded = false,
  onSelectPhase,
  onToggleRun,
  onReset,
  onToggleSync,
  onUpdateDuration,
  onEnterFullscreen,
}: PomodoroPanelProps) {
  const totalSeconds = durations[phase] * 60;
  const pct =
    totalSeconds > 0 ? Math.max(0, Math.min(100, ((totalSeconds - secondsRemaining) / totalSeconds) * 100)) : 0;

  return (
    <section
      aria-label="Pomodoro Focus Timer"
      className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#F3EFE8]/[0.07]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3EFE8]">Focus Timer</h2>
          <p className="mt-0.5 text-xs text-[#9A9286]">
            {completedSessions} {completedSessions === 1 ? "session" : "sessions"} completed ·{" "}
            {syncWithAudio ? "Synced to tape playback" : "Independent timer"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#121110] p-1 border border-[#F3EFE8]/[0.06]">
            {(["focus", "shortBreak", "longBreak"] as PomodoroPhase[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onSelectPhase(p)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  phase === p ? "bg-[#23211E] text-[#F3EFE8]" : "text-[#9A9286] hover:text-[#F3EFE8]"
                }`}
              >
                {PHASE_LABELS[p]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onEnterFullscreen}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#23211E] px-2.5 text-xs font-medium text-[#F3EFE8] hover:border-[#E59A3C]/50 whitespace-nowrap cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
            <span>Fullscreen</span>
          </button>
        </div>
      </div>

      <div
        className={`mt-5 flex flex-col ${
          expanded ? "items-center py-6" : "sm:flex-row sm:items-center sm:justify-between"
        } gap-5`}
      >
        <div className={expanded ? "text-center" : ""}>
          <div
            className={`font-mono font-semibold tracking-tight text-[#F3EFE8] tabular-nums ${
              expanded ? "text-6xl sm:text-7xl" : "text-4xl"
            }`}
          >
            {formatTimecode(secondsRemaining)}
          </div>
          <div className={`mt-3 h-1.5 overflow-hidden rounded-full bg-[#0C0B0A] ${expanded ? "w-72 mx-auto" : "w-48"}`}>
            <div className="h-full bg-[#E59A3C] transition-[width] duration-300" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleRun}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E59A3C] px-4 text-sm font-semibold text-[#121110] transition-colors hover:bg-[#F0AE52] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isRunning ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            <span>{isRunning ? "Pause" : "Start Focus"}</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            aria-label="Reset timer"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#F3EFE8]/[0.1] bg-[#23211E] text-[#F3EFE8] transition-colors hover:border-[#F3EFE8]/25 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleSync}
            className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              syncWithAudio
                ? "border-[#E59A3C]/50 bg-[#E59A3C]/12 text-[#F0AE52]"
                : "border-[#F3EFE8]/[0.1] bg-[#23211E] text-[#9A9286] hover:text-[#F3EFE8]"
            }`}
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{syncWithAudio ? "Music Sync On" : "Music Sync Off"}</span>
          </button>
        </div>
      </div>

      {/* Interval configuration */}
      <div className="mt-5 grid grid-cols-3 gap-3 border-t border-[#F3EFE8]/[0.07] pt-4">
        {(["focus", "shortBreak", "longBreak"] as PomodoroPhase[]).map((p) => (
          <div key={p} className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[#9A9286] truncate">{PHASE_LABELS[p]}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={`Decrease ${PHASE_LABELS[p]} minutes`}
                onClick={() => onUpdateDuration(p, Math.max(1, durations[p] - 5))}
                className="flex h-6 w-6 items-center justify-center rounded border border-[#F3EFE8]/[0.1] bg-[#121110] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
              >
                <Minus className="h-3 w-3" aria-hidden="true" />
              </button>
              <span className="w-8 text-center font-mono text-[#F3EFE8] tabular-nums">{durations[p]}m</span>
              <button
                type="button"
                aria-label={`Increase ${PHASE_LABELS[p]} minutes`}
                onClick={() => onUpdateDuration(p, Math.min(90, durations[p] + 5))}
                className="flex h-6 w-6 items-center justify-center rounded border border-[#F3EFE8]/[0.1] bg-[#121110] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
