import { useRef, useState } from "react";
import {
  Award,
  Cloud,
  CloudDownload,
  Download,
  FolderOpen,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import type { StudioTrack } from "../types/studio";
import { formatTimecode } from "../lib/api";

type LibraryFilter = "all" | "favorites" | "clip" | "pro";

interface SessionLibraryProps {
  tracks: StudioTrack[];
  activeTrackId: string | null;
  isPlaying: boolean;
  compact?: boolean;
  isPickingDriveAudio?: boolean;
  onSelectTrack: (track: StudioTrack) => void;
  onToggleFavorite: (id: string) => void;
  onDeleteTrack: (id: string) => void;
  onLoadRecipe: (track: StudioTrack) => void;
  onOpenExportForTrack: (track: StudioTrack, tab: "audio" | "video" | "license") => void;
  onRerenderCloudTrack: (track: StudioTrack) => void;
  onImportLocalAudio: (file: File) => void;
  onPickDriveAudio: () => void;
  onAddTrackToQueue?: (track: StudioTrack) => void;
  onViewAll?: () => void;
}

export function SessionLibrary({
  tracks,
  activeTrackId,
  isPlaying,
  compact = false,
  isPickingDriveAudio = false,
  onSelectTrack,
  onToggleFavorite,
  onDeleteTrack,
  onLoadRecipe,
  onOpenExportForTrack,
  onRerenderCloudTrack,
  onImportLocalAudio,
  onPickDriveAudio,
  onAddTrackToQueue,
  onViewAll,
}: SessionLibraryProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = tracks.filter((t) => {
    if (filter === "favorites" && !t.isFavorite) return false;
    if (filter === "clip" && t.lengthMode !== "clip") return false;
    if (filter === "pro" && t.lengthMode !== "pro") return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = `${t.title} ${t.moodLabel} ${t.instruments.join(" ")} ${t.licenseId}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const visibleTracks = compact ? filtered.slice(0, 5) : filtered;

  return (
    <section
      aria-label="Session Library"
      className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#F3EFE8]/[0.07]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3EFE8]">
            {compact ? "Recent Tapes" : "Session Library"}
          </h2>
          <p className="mt-0.5 text-xs text-[#9A9286]">
            {tracks.length} {tracks.length === 1 ? "master saved" : "masters saved"} · Audio cached locally &amp; recipes synced to cloud when signed in
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportLocalAudio(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={isPickingDriveAudio}
            onClick={onPickDriveAudio}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E59A3C]/40 bg-[#E59A3C]/10 px-3 text-xs font-medium text-[#F0AE52] transition-colors hover:bg-[#E59A3C]/20 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPickingDriveAudio ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isPickingDriveAudio ? "Loading Drive..." : "Google Drive"}</span>
          </button>

          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#23211E] px-3 text-xs font-medium text-[#F3EFE8] transition-colors hover:border-[#F3EFE8]/25 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
            <span>Import Audio</span>
          </button>

          {compact && tracks.length > 5 && onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="h-9 rounded-lg px-2.5 text-xs font-medium text-[#F0AE52] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View all ({tracks.length})
            </button>
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      {!compact && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9A9286]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles, moods, instruments, license IDs..."
              className="h-9 w-full rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] pl-9 pr-3 text-xs text-[#F3EFE8] placeholder:text-[#9A9286]/70 focus:border-[#E59A3C] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] p-1">
            {(
              [
                ["all", "All"],
                ["favorites", "Favorites"],
                ["clip", "30s Loops"],
                ["pro", "Full Tracks"],
              ] as Array<[LibraryFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === key ? "bg-[#23211E] text-[#F3EFE8]" : "text-[#9A9286] hover:text-[#F3EFE8]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Track List */}
      {visibleTracks.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-[#F3EFE8]/[0.1] bg-[#121110] px-4 py-8 text-center">
          <p className="text-sm font-medium text-[#F3EFE8]">
            {tracks.length === 0 ? "No tapes recorded yet" : "No tracks match this filter"}
          </p>
          <p className="mt-1 text-xs text-[#9A9286]">
            {tracks.length === 0
              ? "Generate your first 30-second lo-fi loop or full-length soundtrack to build your royalty-free collection."
              : "Try clearing your search query or switching filter tabs."}
          </p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-[#F3EFE8]/[0.06]">
          {visibleTracks.map((track) => {
            const isCurrent = track.id === activeTrackId;
            const dateStr = new Date(track.createdAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            });
            const hasAudio = Boolean(track.audioBlob);

            return (
              <li
                key={track.id}
                className={`flex flex-wrap items-center justify-between gap-3 py-3 transition-colors ${
                  isCurrent ? "bg-[#E59A3C]/[0.05] -mx-3 px-3 rounded-lg" : ""
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onSelectTrack(track)}
                    aria-label={isCurrent && isPlaying ? `Pause ${track.title}` : `Select ${track.title}`}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                      isCurrent
                        ? "border-[#E59A3C] bg-[#E59A3C] text-[#121110]"
                        : "border-[#F3EFE8]/[0.1] bg-[#121110] text-[#F3EFE8] hover:border-[#E59A3C]/60"
                    }`}
                  >
                    {isCurrent && isPlaying ? (
                      <Pause className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>

                  {(track.coverArtDataUrl || track.sceneThumbnailUrl) && (
                    <img
                      src={track.coverArtDataUrl || track.sceneThumbnailUrl}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="hidden sm:block h-9 w-9 shrink-0 rounded-md border border-[#F3EFE8]/[0.1] object-cover"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onSelectTrack(track)}
                      className="block max-w-full text-left text-sm font-semibold text-[#F3EFE8] truncate hover:text-[#F0AE52] cursor-pointer"
                    >
                      {track.title}
                      {track.takeLabel && (
                        <span className="ml-2 font-mono text-xs font-normal text-[#9A9286]">
                          Take {track.takeLabel}
                        </span>
                      )}
                    </button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#9A9286]">
                      <span className="font-mono tabular-nums text-[#F0AE52]/90">{track.bpm} BPM</span>
                      <span aria-hidden="true">·</span>
                      <span>{track.moodLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatTimecode(track.durationSeconds)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{track.lengthMode === "clip" ? "Loop" : "Full"}</span>
                      <span aria-hidden="true">·</span>
                      <span>{dateStr}</span>
                      {track.syncedToCloud && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-[#5FA67A]">
                            <Cloud className="h-3 w-3" aria-hidden="true" />
                            <span>Synced</span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(track.id)}
                    aria-label={track.isFavorite ? "Remove from favorites" : "Add to favorites"}
                    className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                      track.isFavorite
                        ? "text-[#F0AE52]"
                        : "text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8]"
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${track.isFavorite ? "fill-current" : ""}`} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onLoadRecipe(track)}
                    title="Load mood, BPM, instruments & foley into Composer"
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[#F3EFE8]/[0.08] bg-[#121110] px-2.5 text-xs font-medium text-[#9A9286] transition-colors hover:border-[#E59A3C]/45 hover:text-[#F3EFE8] whitespace-nowrap cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3 w-3 text-[#E59A3C]" aria-hidden="true" />
                    <span>Recipe</span>
                  </button>

                  {hasAudio && onAddTrackToQueue && (
                    <button
                      type="button"
                      onClick={() => onAddTrackToQueue(track)}
                      title="Add to Up Next queue"
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-[#F3EFE8]/[0.08] bg-[#121110] px-2.5 text-xs font-medium text-[#9A9286] transition-colors hover:border-[#E59A3C]/45 hover:text-[#F3EFE8] whitespace-nowrap cursor-pointer"
                    >
                      <ListPlus className="h-3 w-3 text-[#E59A3C]" aria-hidden="true" />
                      <span>Queue</span>
                    </button>
                  )}

                  {!hasAudio ? (
                    <button
                      type="button"
                      onClick={() => onRerenderCloudTrack(track)}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E59A3C]/40 bg-[#E59A3C]/12 px-2.5 text-xs font-medium text-[#F0AE52] hover:bg-[#E59A3C]/20 whitespace-nowrap cursor-pointer"
                    >
                      <CloudDownload className="h-3 w-3" aria-hidden="true" />
                      <span>Re-render</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenExportForTrack(track, "license")}
                        title="Download Royalty-Free License Card"
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#F3EFE8]/[0.08] bg-[#121110] px-2.5 text-xs font-medium text-[#F3EFE8] hover:border-[#F3EFE8]/25 whitespace-nowrap cursor-pointer"
                      >
                        <Award className="h-3 w-3 text-[#E59A3C]" aria-hidden="true" />
                        <span>License</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenExportForTrack(track, "audio")}
                        title="Export Audio or Looping Video"
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E59A3C]/35 bg-[#E59A3C]/10 px-2.5 text-xs font-medium text-[#F0AE52] hover:bg-[#E59A3C]/20 whitespace-nowrap cursor-pointer"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>Export</span>
                      </button>
                    </>
                  )}

                  {confirmDeleteId === track.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteTrack(track.id);
                          setConfirmDeleteId(null);
                        }}
                        className="h-8 rounded-md bg-[#D65A5A] px-2 text-xs font-semibold text-[#121110] cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="h-8 rounded-md border border-[#F3EFE8]/[0.1] px-2 text-xs text-[#9A9286] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(track.id)}
                      aria-label={`Delete ${track.title}`}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] transition-colors hover:bg-[#23211E] hover:text-[#F08A8A] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
