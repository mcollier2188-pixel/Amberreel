import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Disc3,
  ListMusic,
  Pause,
  Play,
  Plus,
  Radio,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { STREAM_SOURCE_META } from "../data/streamPresets";
import { formatTimecode } from "../lib/api";
import type { QueueEntry, StreamItem, StudioTrack } from "../types/studio";

interface BottomMiniPlayerProps {
  activeSource: "amberreel" | "stream";
  activeTrack: StudioTrack | null;
  activeStream: StreamItem | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  foleyEnabled: boolean;
  queue: QueueEntry[];
  queueIndex: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (fraction: number) => void;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
  onToggleFoley: () => void;
  onJumpToQueueIndex: (index: number) => void;
  onMoveQueueItem: (index: number, direction: -1 | 1) => void;
  onRemoveQueueItem: (id: string) => void;
  onShuffleQueue: () => void;
  onClearQueue: () => void;
  onAddCurrentTrackToQueue: () => void;
  onOpenSourceView: () => void;
}

export function BottomMiniPlayer({
  activeSource,
  activeTrack,
  activeStream,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  foleyEnabled,
  queue,
  queueIndex,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onChangeVolume,
  onToggleMute,
  onToggleFoley,
  onJumpToQueueIndex,
  onMoveQueueItem,
  onRemoveQueueItem,
  onShuffleQueue,
  onClearQueue,
  onAddCurrentTrackToQueue,
  onOpenSourceView,
}: BottomMiniPlayerProps) {
  const [queueOpen, setQueueOpen] = useState(false);

  const hasContent =
    (activeSource === "stream" && Boolean(activeStream)) ||
    (activeSource === "amberreel" && Boolean(activeTrack)) ||
    queue.length > 0;

  if (!hasContent) return null;

  const isStream = activeSource === "stream" && Boolean(activeStream);
  const title = isStream ? activeStream!.title : activeTrack?.title || "Up Next Ready";
  const subtitle = isStream
    ? `${STREAM_SOURCE_META[activeStream!.source].shortLabel} · ${activeStream!.subtitle}`
    : activeTrack
      ? `AmberReel Tape · ${activeTrack.bpm} BPM · ${activeTrack.moodLabel}`
      : `${queue.length} queued`;
  const artworkUrl = isStream
    ? activeStream!.artworkUrl
    : activeTrack?.coverArtDataUrl || activeTrack?.sceneThumbnailUrl || "";

  const progressPct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40">
      {/* Slide-Up Unified "Up Next" Queue Drawer */}
      {queueOpen && (
        <div
          role="dialog"
          aria-label="Up Next Queue"
          className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8"
        >
          <div className="ml-auto w-full max-w-lg rounded-t-xl border border-b-0 border-[#F3EFE8]/[0.12] bg-[#1A1917] shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-[#F3EFE8]/[0.08] px-4 py-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#F3EFE8]">
                  Up Next Queue · <span className="font-mono tabular-nums text-[#F0AE52]">{queue.length}</span>
                </h3>
                <p className="text-[11px] text-[#9A9286]">
                  Blends AmberReel tapes, YouTube Music, Spotify, SoundCloud &amp; live radio
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {activeTrack && (
                  <button
                    type="button"
                    onClick={onAddCurrentTrackToQueue}
                    title="Add active AmberReel track to queue"
                    className="inline-flex h-7 items-center gap-1 rounded border border-[#F3EFE8]/[0.1] bg-[#121110] px-2 text-[11px] text-[#F3EFE8] hover:border-[#E59A3C]/50 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-3 w-3 text-[#E59A3C]" aria-hidden="true" />
                    <span>+ Tape</span>
                  </button>
                )}
                {queue.length > 1 && (
                  <button
                    type="button"
                    onClick={onShuffleQueue}
                    title="Shuffle queue"
                    className="flex h-7 w-7 items-center justify-center rounded border border-[#F3EFE8]/[0.1] bg-[#121110] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
                  >
                    <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    title="Clear queue"
                    className="flex h-7 w-7 items-center justify-center rounded border border-[#F3EFE8]/[0.1] bg-[#121110] text-[#9A9286] hover:text-[#F08A8A] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setQueueOpen(false)}
                  aria-label="Close Up Next queue"
                  className="flex h-7 w-7 items-center justify-center rounded text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {queue.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#9A9286]">
                Your Up Next queue is empty. Click <span className="text-[#F3EFE8]">Queue</span> on any Stream Hub item or library track to build a continuous cross-platform session.
              </div>
            ) : (
              <ul className="max-h-72 overflow-y-auto divide-y divide-[#F3EFE8]/[0.06] px-2 py-1">
                {queue.map((entry, idx) => {
                  const isCurrentEntry = idx === queueIndex;
                  const sourceMeta = STREAM_SOURCE_META[entry.source];
                  return (
                    <li
                      key={entry.id}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2 py-2 ${
                        isCurrentEntry ? "bg-[#E59A3C]/[0.1]" : "hover:bg-[#23211E]/60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToQueueIndex(idx)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span className="w-5 shrink-0 font-mono text-[11px] text-[#9A9286] tabular-nums">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-medium truncate ${
                              isCurrentEntry ? "text-[#F0AE52]" : "text-[#F3EFE8]"
                            }`}
                          >
                            {entry.title}
                          </div>
                          <div className="text-[11px] text-[#9A9286] truncate">
                            {sourceMeta.shortLabel} · {entry.subtitle}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMoveQueueItem(idx, -1)}
                          aria-label="Move up"
                          className="flex h-7 w-7 items-center justify-center rounded text-[#9A9286] hover:text-[#F3EFE8] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => onMoveQueueItem(idx, 1)}
                          aria-label="Move down"
                          className="flex h-7 w-7 items-center justify-center rounded text-[#9A9286] hover:text-[#F3EFE8] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveQueueItem(entry.id)}
                          aria-label={`Remove ${entry.title} from queue`}
                          className="flex h-7 w-7 items-center justify-center rounded text-[#9A9286] hover:text-[#F08A8A] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Persistent Compact 64px Bottom Bar */}
      <div className="relative border-t border-[#F3EFE8]/[0.1] bg-[#161513]/95 backdrop-blur-md">
        {/* Top 3px Interactive Seek Progress Bar */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Track playback progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 100)}
          aria-valuenow={Math.round(currentTime)}
          onClick={(e) => {
            if (!duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            onSeek(frac);
          }}
          className="h-1 w-full bg-[#23211E] cursor-pointer"
        >
          <div
            className="h-full bg-[#E59A3C] transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="mx-auto flex h-15 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Left: Track/Stream Identity */}
          <button
            type="button"
            onClick={onOpenSourceView}
            className="flex items-center gap-3 min-w-0 flex-1 max-w-sm text-left cursor-pointer"
          >
            {artworkUrl ? (
              <img
                src={artworkUrl}
                alt={title}
                referrerPolicy="no-referrer"
                className="h-10 w-10 shrink-0 rounded-md border border-[#F3EFE8]/[0.1] object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#F3EFE8]/[0.1] bg-[#23211E] text-[#E59A3C]">
                {isStream ? <Radio className="h-4 w-4" aria-hidden="true" /> : <Disc3 className="h-4 w-4" aria-hidden="true" />}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F3EFE8] truncate">{title}</div>
              <div className="mt-0.5 text-[11px] text-[#9A9286] truncate">{subtitle}</div>
            </div>
          </button>

          {/* Center: Transport Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous in queue"
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8] cursor-pointer"
            >
              <SkipBack className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? "Pause playback" : "Resume playback"}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E59A3C] text-[#121110] hover:bg-[#F0AE52] cursor-pointer"
            >
              {isPlaying ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Next in queue"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8] cursor-pointer"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>

            <span className="hidden md:inline-block ml-2 font-mono text-[11px] text-[#9A9286] tabular-nums whitespace-nowrap">
              {duration > 0
                ? `${formatTimecode(currentTime)} / ${formatTimecode(duration)}`
                : isStream && activeStream?.source === "radio"
                  ? "LIVE DSP"
                  : formatTimecode(currentTime)}
            </span>
          </div>

          {/* Right: Foley Quick-Toggle, Volume, Up Next Queue */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleFoley}
              title="Toggle 6-channel ambient foley over music"
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                foleyEnabled
                  ? "border-[#E59A3C]/50 bg-[#E59A3C]/15 text-[#F0AE52]"
                  : "border-[#F3EFE8]/[0.1] bg-[#121110] text-[#9A9286] hover:text-[#F3EFE8]"
              }`}
            >
              <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{foleyEnabled ? "Foley On" : "Foley"}</span>
            </button>

            <div className="hidden lg:flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? "Unmute" : "Mute"}
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={isMuted ? 0 : volume}
                onChange={(e) => onChangeVolume(Number(e.target.value))}
                aria-label="Master stream volume"
                className="studio-fader w-20"
              />
            </div>

            <button
              type="button"
              onClick={() => setQueueOpen((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                queueOpen
                  ? "border-[#E59A3C]/55 bg-[#E59A3C]/15 text-[#F0AE52]"
                  : "border-[#F3EFE8]/[0.1] bg-[#121110] text-[#F3EFE8] hover:border-[#F3EFE8]/25"
              }`}
            >
              <ListMusic className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              <span className="hidden sm:inline">Up Next</span>
              <span className="font-mono text-[11px] tabular-nums text-[#9A9286]">{queue.length}</span>
              {queueOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-[#9A9286]" aria-hidden="true" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5 text-[#9A9286]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
