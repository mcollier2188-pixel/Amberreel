import { useState } from "react";
import { CheckCircle2, Circle, Clock, Flame, Plus, Target, Trash2, Trophy } from "lucide-react";
import type { FocusStreakStats, FocusTask } from "../types/studio";

interface FocusTasksPanelProps {
  tasks: FocusTask[];
  streakStats: FocusStreakStats;
  onAddTask: (title: string) => void;
  onToggleTask: (id: string) => void;
  onSetActiveTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onClearCompleted: () => void;
}

function formatFocusMinutes(totalMin: number): string {
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function FocusTasksPanel({
  tasks,
  streakStats,
  onAddTask,
  onToggleTask,
  onSetActiveTask,
  onDeleteTask,
  onClearCompleted,
}: FocusTasksPanelProps) {
  const [draft, setDraft] = useState("");
  const completedCount = tasks.filter((t) => t.completed).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAddTask(trimmed);
    setDraft("");
  };

  return (
    <section
      aria-label="Private Pomodoro Task Checklist and Focus Streaks"
      className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#F3EFE8]/[0.07]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3EFE8]">Focus Checklist &amp; Streaks</h2>
          <p className="mt-0.5 text-xs text-[#9A9286]">
            Pin a task to your Pomodoro timer and build daily private focus streaks synced to your account.
          </p>
        </div>

        {completedCount > 0 && (
          <button
            type="button"
            onClick={onClearCompleted}
            className="h-8 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#23211E] px-3 text-xs font-medium text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
          >
            Clear Done ({completedCount})
          </button>
        )}
      </div>

      {/* 3 Concise Streak Metrics */}
      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#9A9286]">
            <Flame className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
            <span>Current Streak</span>
          </div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-[#F3EFE8] tabular-nums">
            {streakStats.currentStreakDays}
            <span className="ml-1 text-xs font-normal text-[#9A9286]">
              {streakStats.currentStreakDays === 1 ? "day" : "days"}
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#9A9286]">
            <Trophy className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
            <span>Best Streak</span>
          </div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-[#F3EFE8] tabular-nums">
            {streakStats.longestStreakDays}
            <span className="ml-1 text-xs font-normal text-[#9A9286]">
              {streakStats.longestStreakDays === 1 ? "day" : "days"}
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#9A9286]">
            <Clock className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
            <span>Focused Today</span>
          </div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-[#F0AE52] tabular-nums">
            {formatFocusMinutes(streakStats.todayFocusMinutes)}
          </div>
          <div className="mt-0.5 text-[10px] font-mono text-[#9A9286] tabular-nums">
            Total {formatFocusMinutes(streakStats.totalFocusMinutes)}
          </div>
        </div>
      </div>

      {/* Add Focus Task Form */}
      <form onSubmit={handleSubmit} className="mt-4 flex items-center gap-2">
        <input
          type="text"
          maxLength={140}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a focus task for this Pomodoro block..."
          aria-label="New focus task"
          className="h-11 flex-1 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] px-3.5 text-sm text-[#F3EFE8] placeholder:text-[#9A9286]/65 focus:border-[#E59A3C] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-[#E59A3C] px-4 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Task</span>
        </button>
      </form>

      {/* Task List */}
      <div className="mt-3.5 space-y-2">
        {tasks.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#F3EFE8]/[0.08] bg-[#121110]/60 px-4 py-5 text-center text-xs text-[#9A9286]">
            No focus tasks yet. Add what you want to finish during your next Pomodoro session.
          </p>
        ) : (
          tasks.map((task) => (
            <div
              key={task.id}
              className={`flex min-h-[48px] items-center justify-between gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
                task.activeForSession && !task.completed
                  ? "border-[#E59A3C]/55 bg-[#E59A3C]/[0.08]"
                  : "border-[#F3EFE8]/[0.07] bg-[#121110]"
              }`}
            >
              <button
                type="button"
                onClick={() => onToggleTask(task.id)}
                aria-label={task.completed ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
              >
                {task.completed ? (
                  <CheckCircle2 className="h-5 w-5 text-[#5FA67A]" aria-hidden="true" />
                ) : (
                  <Circle className="h-5 w-5 text-[#E59A3C]/80" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onSetActiveTask(task.id)}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <div
                  className={`truncate text-sm font-medium ${
                    task.completed ? "line-through text-[#9A9286]" : "text-[#F3EFE8]"
                  }`}
                >
                  {task.title}
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#9A9286]">
                  {task.activeForSession && !task.completed && (
                    <span className="inline-flex items-center gap-1 text-[#F0AE52]">
                      <Target className="h-3 w-3" aria-hidden="true" />
                      Active in Timer
                    </span>
                  )}
                  {task.completedPomodoros > 0 && (
                    <span className="font-mono tabular-nums">
                      {task.completedPomodoros} {task.completedPomodoros === 1 ? "session" : "sessions"}
                    </span>
                  )}
                </div>
              </button>

              <button
                type="button"
                aria-label={`Delete "${task.title}"`}
                onClick={() => onDeleteTask(task.id)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F08A8A] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
