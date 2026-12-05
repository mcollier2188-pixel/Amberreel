import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Pause,
  Play,
  Plus,
  Radio,
  Shuffle,
  SkipForward,
  Trash2,
  X,
} from "lucide-react";
import type { StudioTrack, StudyPlaylist } from "../types/studio";
import { formatTimecode } from "../lib/api";

interface RadioPlaylistsPanelProps {
  playlists: StudyPlaylist[];
  tracks: StudioTrack[];
  activePlaylistId: string | null;
  isRadioRunning: boolean;
  isCrossfading: boolean;
  activeTrackId: string | null;
  onCreatePlaylist: (name: string) => void;
  onUpdatePlaylist: (playlist: StudyPlaylist) => void;
  onDeletePlaylist: (id: string) => void;
  onStartStopRadio: (playlistId: string) => void;
  onSkipNextRadio: () => void;
}

export function RadioPlaylistsPanel({
  playlists,
  tracks,
  activePlaylistId,
  isRadioRunning,
  isCrossfading,
  activeTrackId,
  onCreatePlaylist,
  onUpdatePlaylist,
  onDeletePlaylist,
  onStartStopRadio,
  onSkipNextRadio,
}: RadioPlaylistsPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(activePlaylistId ?? playlists[0]?.id ?? null);
  const [newName, setNewName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const selectedPlaylist =
    playlists.find((p) => p.id === selectedId) ??
    playlists.find((p) => p.id === activePlaylistId) ??
    playlists[0] ??
    null;

  const playableTracks = tracks.filter((t) => Boolean(t.audioBlob));
  const trackMap = new Map(tracks.map((t) => [t.id, t]));

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed);
    setNewName("");
  };

  const addTrackToPlaylist = (trackId: string) => {
    if (!selectedPlaylist) return;
    if (selectedPlaylist.trackIds.includes(trackId)) return;
    if (selectedPlaylist.trackIds.length >= 50) return;
    onUpdatePlaylist({
      ...selectedPlaylist,
      trackIds: [...selectedPlaylist.trackIds, trackId],
      updatedAt: Date.now(),
    });
  };

  const removeTrackFromPlaylist = (index: number) => {
    if (!selectedPlaylist) return;
    const next = [...selectedPlaylist.trackIds];
    next.splice(index, 1);
    onUpdatePlaylist({ ...selectedPlaylist, trackIds: next, updatedAt: Date.now() });
  };

  const moveTrack = (index: number, delta: -1 | 1) => {
    if (!selectedPlaylist) return;
    const target = index + delta;
    if (target < 0 || target >= selectedPlaylist.trackIds.length) return;
    const next = [...selectedPlaylist.trackIds];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onUpdatePlaylist({ ...selectedPlaylist, trackIds: next, updatedAt: Date.now() });
  };

  const isSelectedOnAir = Boolean(selectedPlaylist && isRadioRunning && activePlaylistId === selectedPlaylist.id);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* Left: Playlists Sidebar */}
      <aside className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5">
        <div className="pb-4 border-b border-[#F3EFE8]/[0.07]">
          <h1 className="font-display text-lg font-semibold text-[#F3EFE8]">Study Radio</h1>
          <p className="mt-0.5 text-xs text-[#9A9286]">
            Build continuous playlists with smooth dual-deck equal-power crossfading.
          </p>
        </div>

        <form onSubmit={handleCreate} className="mt-4 flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name..."
            maxLength={80}
            className="h-9 flex-1 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] px-3 text-xs text-[#F3EFE8] placeholder:text-[#9A9286]/70 focus:border-[#E59A3C] focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#E59A3C] px-3 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create</span>
          </button>
        </form>

        {playlists.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed border-[#F3EFE8]/[0.1] bg-[#121110] p-5 text-center">
            <p className="text-xs font-medium text-[#F3EFE8]">No radio playlists yet</p>
            <p className="mt-1 text-[11px] text-[#9A9286]">
              Create a playlist above to sequence your generated lo-fi loops into continuous radio.
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-1.5">
            {playlists.map((pl) => {
              const selected = selectedPlaylist?.id === pl.id;
              const onAir = isRadioRunning && activePlaylistId === pl.id;
              return (
                <li key={pl.id}>
                  <div
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 transition-colors ${
                      selected
                        ? "border-[#E59A3C]/65 bg-[#E59A3C]/[0.1]"
                        : "border-[#F3EFE8]/[0.07] bg-[#121110] hover:border-[#F3EFE8]/[0.18]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(pl.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-[#F3EFE8]">{pl.name}</span>
                        {onAir && (
                          <span className="font-mono text-[10px] font-semibold text-[#F0AE52]">ON AIR</span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#9A9286] tabular-nums">
                        {pl.trackIds.length} {pl.trackIds.length === 1 ? "track" : "tracks"} · {pl.crossfadeSec}s fade
                      </div>
                    </button>

                    {confirmDeleteId === pl.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeletePlaylist(pl.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded bg-[#D65A5A] px-2 py-1 text-[11px] font-semibold text-[#121110] cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded border border-[#F3EFE8]/[0.1] px-1.5 py-1 text-[11px] text-[#9A9286] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Delete ${pl.name}`}
                        onClick={() => setConfirmDeleteId(pl.id)}
                        className="flex h-7 w-7 items-center justify-center rounded text-[#9A9286] hover:text-[#F08A8A] cursor-pointer"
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
      </aside>

      {/* Right: Active Playlist Sequencer & Radio Controls */}
      <section className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5 sm:p-6">
        {!selectedPlaylist ? (
          <div className="flex h-64 flex-col items-center justify-center text-center">
            <Radio className="h-7 w-7 text-[#E59A3C]" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-semibold text-[#F3EFE8]">
              Create Your First Study Radio Channel
            </h2>
            <p className="mt-1 max-w-md text-xs text-[#9A9286]">
              Group your generated beats and loops into a playlist, set a 2–8 second crossfade, and enjoy uninterrupted background focus music.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#F3EFE8]/[0.07]">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#F3EFE8]">{selectedPlaylist.name}</h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#9A9286]">
                  <span className="tabular-nums">{selectedPlaylist.trackIds.length} queued tracks</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#F0AE52]">
                    {selectedPlaylist.crossfadeSec.toFixed(1)}s crossfade
                  </span>
                  {isSelectedOnAir && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#5FA67A]">
                        {isCrossfading ? "Crossfading to next track..." : "Broadcasting continuously"}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedPlaylist.trackIds.length === 0}
                  onClick={() => onStartStopRadio(selectedPlaylist.id)}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E59A3C] px-4 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                >
                  {isSelectedOnAir ? (
                    <>
                      <Pause className="h-4 w-4" aria-hidden="true" />
                      <span>Stop Radio</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>Start Study Radio</span>
                    </>
                  )}
                </button>

                {isSelectedOnAir && (
                  <button
                    type="button"
                    onClick={onSkipNextRadio}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#23211E] px-3 text-xs font-medium text-[#F3EFE8] hover:border-[#F3EFE8]/25 whitespace-nowrap cursor-pointer"
                  >
                    <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Crossfade Next</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onUpdatePlaylist({
                      ...selectedPlaylist,
                      shuffle: !selectedPlaylist.shuffle,
                      updatedAt: Date.now(),
                    })
                  }
                  className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    selectedPlaylist.shuffle
                      ? "border-[#E59A3C]/55 bg-[#E59A3C]/15 text-[#F0AE52]"
                      : "border-[#F3EFE8]/[0.1] bg-[#23211E] text-[#9A9286] hover:text-[#F3EFE8]"
                  }`}
                >
                  <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{selectedPlaylist.shuffle ? "Shuffle On" : "Shuffle Off"}</span>
                </button>
              </div>
            </div>

            {/* Crossfade Duration Slider */}
            <div className="mt-4 pb-4 border-b border-[#F3EFE8]/[0.07]">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-medium text-[#F3EFE8]">Dual-Deck Crossfade Overlap</span>
                <span className="font-mono text-[#F0AE52] tabular-nums">
                  {selectedPlaylist.crossfadeSec.toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={8}
                step={0.5}
                value={selectedPlaylist.crossfadeSec}
                aria-label="Playlist crossfade duration in seconds"
                onChange={(e) =>
                  onUpdatePlaylist({
                    ...selectedPlaylist,
                    crossfadeSec: Number(e.target.value),
                    updatedAt: Date.now(),
                  })
                }
                className="studio-fader w-full max-w-sm"
              />
            </div>

            {/* Queued Tracks */}
            <div className="mt-5">
              <h3 className="text-xs font-semibold text-[#F3EFE8]">Playlist Queue</h3>
              {selectedPlaylist.trackIds.length === 0 ? (
                <p className="mt-2 rounded-lg border border-dashed border-[#F3EFE8]/[0.1] bg-[#121110] p-4 text-xs text-[#9A9286]">
                  No tracks queued yet. Add any locally cached track from your library below.
                </p>
              ) : (
                <ul className="mt-2.5 divide-y divide-[#F3EFE8]/[0.06]">
                  {selectedPlaylist.trackIds.map((id, idx) => {
                    const tr = trackMap.get(id);
                    const isPlayingNow = isSelectedOnAir && activeTrackId === id;
                    return (
                      <li
                        key={`${id}-${idx}`}
                        className={`flex items-center justify-between gap-3 py-2.5 ${
                          isPlayingNow ? "bg-[#E59A3C]/[0.06] -mx-2 px-2 rounded-lg" : ""
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 font-mono text-xs text-[#9A9286] tabular-nums">{idx + 1}.</span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#F3EFE8] truncate">
                              {tr ? tr.title : "Unavailable Track"}
                              {isPlayingNow && (
                                <span className="ml-2 font-mono text-[10px] text-[#F0AE52]">PLAYING</span>
                              )}
                            </div>
                            {tr && (
                              <div className="text-[11px] text-[#9A9286] tabular-nums">
                                {tr.bpm} BPM · {tr.moodLabel} · {formatTimecode(tr.durationSeconds)}
                                {!tr.audioBlob && " · Cloud recipe only"}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label="Move track up"
                            disabled={idx === 0}
                            onClick={() => moveTrack(idx, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded border border-[#F3EFE8]/[0.08] bg-[#121110] text-[#9A9286] hover:text-[#F3EFE8] disabled:opacity-35 cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label="Move track down"
                            disabled={idx === selectedPlaylist.trackIds.length - 1}
                            onClick={() => moveTrack(idx, 1)}
                            className="flex h-7 w-7 items-center justify-center rounded border border-[#F3EFE8]/[0.08] bg-[#121110] text-[#9A9286] hover:text-[#F3EFE8] disabled:opacity-35 cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label="Remove from playlist"
                            onClick={() => removeTrackFromPlaylist(idx)}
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

            {/* Available Library Tracks to Add */}
            <div className="mt-6 border-t border-[#F3EFE8]/[0.07] pt-5">
              <h3 className="text-xs font-semibold text-[#F3EFE8]">Add from Your Library</h3>
              {playableTracks.length === 0 ? (
                <p className="mt-2 text-xs text-[#9A9286]">
                  Generate or import at least one track in Studio to add it to this Study Radio playlist.
                </p>
              ) : (
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {playableTracks.map((tr) => {
                    const alreadyIn = selectedPlaylist.trackIds.includes(tr.id);
                    return (
                      <div
                        key={tr.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[#F3EFE8]">{tr.title}</div>
                          <div className="text-[11px] text-[#9A9286] tabular-nums">
                            {tr.bpm} BPM · {formatTimecode(tr.durationSeconds)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={alreadyIn}
                          onClick={() => addTrackToPlaylist(tr.id)}
                          className={`h-7 rounded-md px-2.5 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                            alreadyIn
                              ? "bg-[#23211E] text-[#9A9286] cursor-default"
                              : "bg-[#E59A3C]/15 text-[#F0AE52] border border-[#E59A3C]/40 hover:bg-[#E59A3C]/25"
                          }`}
                        >
                          {alreadyIn ? "Queued" : "Add"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
