import { useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Cloud,
  Disc3,
  ExternalLink,
  Film,
  Link2,
  ListPlus,
  Loader2,
  LogOut,
  Music2,
  Pause,
  Play,
  Radio,
  Search,
  SlidersHorizontal,
  Trash2,
  Tv2,
  Upload,
  Video,
} from "lucide-react";
import {
  CURATED_RADIO_STATIONS,
  CURATED_VIDEO_LOOPS,
  CURATED_YOUTUBE_STREAMS,
  DAILYMOTION_QUICK_TOPICS,
  STREAM_SOURCE_META,
} from "../data/streamPresets";
import {
  fetchSpotifyPlaylistTracks,
  fetchYouTubePlaylistTracks,
  resolveStreamUrl,
  searchDailymotionVideos,
  searchYouTubeMusic,
} from "../lib/streamApi";
import { formatTimecode } from "../lib/api";
import type {
  DailymotionSearchResult,
  SpotifyConnectionStatus,
  SpotifyPlaylistSummary,
  SpotifyTrackItem,
  StreamItem,
  YouTubeSearchResult,
} from "../types/studio";
import { AnalogVuMeters } from "./AnalogVuMeters";

type StreamTabFilter = "all" | "video" | "youtube" | "radio" | "spotify" | "soundcloud" | "saved";

interface StreamHubProps {
  activeStream: StreamItem | null;
  isStreamPlaying: boolean;
  savedStreams: StreamItem[];
  youtubeConfigured: boolean;
  spotifyStatus: SpotifyConnectionStatus;
  spotifyPlaylists: SpotifyPlaylistSummary[];
  isConnectingSpotify: boolean;
  onPlayStream: (item: StreamItem) => void;
  onImportLocalVideo: (file: File) => void;
  onAddToQueue: (item: StreamItem) => void;
  onSaveStream: (item: StreamItem) => void;
  onDeleteSavedStream: (id: string) => void;
  onConnectSpotify: () => void;
  onDisconnectSpotify: () => void;
  onOpenAnalogDeck: () => void;
  onNotice: (type: "success" | "error", text: string) => void;
}

export function StreamHub({
  activeStream,
  isStreamPlaying,
  savedStreams,
  youtubeConfigured,
  spotifyStatus,
  spotifyPlaylists,
  isConnectingSpotify,
  onPlayStream,
  onImportLocalVideo,
  onAddToQueue,
  onSaveStream,
  onDeleteSavedStream,
  onConnectSpotify,
  onDisconnectSpotify,
  onOpenAnalogDeck,
  onNotice,
}: StreamHubProps) {
  const [filter, setFilter] = useState<StreamTabFilter>("all");
  const [pasteUrl, setPasteUrl] = useState("");
  const [isResolvingUrl, setIsResolvingUrl] = useState(false);

  // Zero-key Dailymotion & Local HTML5 Video state
  const localVideoInputRef = useRef<HTMLInputElement | null>(null);
  const [dmQuery, setDmQuery] = useState("");
  const [dmResults, setDmResults] = useState<DailymotionSearchResult[]>([]);
  const [isSearchingDm, setIsSearchingDm] = useState(false);
  const [hasSearchedDm, setHasSearchedDm] = useState(false);

  // YouTube search state
  const [ytQuery, setYtQuery] = useState("");
  const [ytSearchType, setYtSearchType] = useState<"video" | "playlist">("video");
  const [ytResults, setYtResults] = useState<YouTubeSearchResult[]>([]);
  const [isSearchingYt, setIsSearchingYt] = useState(false);
  const [expandedYtPlaylistId, setExpandedYtPlaylistId] = useState<string | null>(null);
  const [ytPlaylistTracks, setYtPlaylistTracks] = useState<YouTubeSearchResult[]>([]);
  const [isLoadingYtPlaylist, setIsLoadingYtPlaylist] = useState(false);

  // Spotify playlist expansion state
  const [selectedSpotifyPlaylist, setSelectedSpotifyPlaylist] = useState<SpotifyPlaylistSummary | null>(null);
  const [spotifyTracks, setSpotifyTracks] = useState<SpotifyTrackItem[]>([]);
  const [isLoadingSpotifyTracks, setIsLoadingSpotifyTracks] = useState(false);

  const savedUrls = new Set(savedStreams.map((s) => s.url));

  const handleResolveAndAction = async (mode: "play" | "queue" | "save") => {
    const trimmed = pasteUrl.trim();
    if (!trimmed || isResolvingUrl) return;
    setIsResolvingUrl(true);
    try {
      const resolved = await resolveStreamUrl(trimmed);
      setPasteUrl("");
      if (mode === "play") {
        onPlayStream(resolved);
        onNotice("success", `Now streaming "${resolved.title}" (${STREAM_SOURCE_META[resolved.source].label}).`);
      } else if (mode === "queue") {
        onAddToQueue(resolved);
        onNotice("success", `Added "${resolved.title}" to Up Next queue.`);
      } else {
        onSaveStream(resolved);
      }
    } catch (err) {
      onNotice("error", err instanceof Error ? err.message : "Could not resolve that link.");
    } finally {
      setIsResolvingUrl(false);
    }
  };

  const handleYouTubeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytQuery.trim() || isSearchingYt) return;
    setIsSearchingYt(true);
    try {
      const results = await searchYouTubeMusic(ytQuery.trim(), ytSearchType);
      setYtResults(results);
      if (results.length === 0) {
        onNotice("error", "No embeddable YouTube results found for that query.");
      }
    } catch (err) {
      onNotice("error", err instanceof Error ? err.message : "YouTube search failed.");
    } finally {
      setIsSearchingYt(false);
    }
  };

  const handleInspectYtPlaylist = async (listId: string) => {
    if (expandedYtPlaylistId === listId) {
      setExpandedYtPlaylistId(null);
      return;
    }
    setExpandedYtPlaylistId(listId);
    setIsLoadingYtPlaylist(true);
    try {
      const items = await fetchYouTubePlaylistTracks(listId);
      setYtPlaylistTracks(items);
    } catch (err) {
      onNotice("error", err instanceof Error ? err.message : "Could not load playlist tracks.");
      setExpandedYtPlaylistId(null);
    } finally {
      setIsLoadingYtPlaylist(false);
    }
  };

  const handleSelectSpotifyPlaylist = async (playlist: SpotifyPlaylistSummary) => {
    if (selectedSpotifyPlaylist?.id === playlist.id) {
      setSelectedSpotifyPlaylist(null);
      return;
    }
    setSelectedSpotifyPlaylist(playlist);
    setIsLoadingSpotifyTracks(true);
    try {
      const tracks = await fetchSpotifyPlaylistTracks(playlist.id);
      setSpotifyTracks(tracks);
    } catch (err) {
      onNotice("error", err instanceof Error ? err.message : "Could not load Spotify playlist tracks.");
    } finally {
      setIsLoadingSpotifyTracks(false);
    }
  };

  const toYouTubeStreamItem = (res: YouTubeSearchResult): StreamItem => ({
    id: res.id,
    source: "youtube",
    kind: res.kind,
    title: res.title,
    subtitle: `${res.channelTitle} · YouTube Music`,
    url: res.url,
    externalId: res.externalId,
    artworkUrl: res.artworkUrl,
    durationSeconds: 0,
    isFavorite: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  const toSpotifyTrackStreamItem = (t: SpotifyTrackItem): StreamItem => ({
    id: `sp_${t.id}`,
    source: "spotify",
    kind: "track",
    title: t.title,
    subtitle: `${t.artist}${t.album ? ` · ${t.album}` : ""}`,
    url: t.externalUrl,
    externalId: t.uri,
    artworkUrl: t.artworkUrl,
    durationSeconds: t.durationSeconds,
    isFavorite: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  const toSpotifyPlaylistStreamItem = (pl: SpotifyPlaylistSummary): StreamItem => ({
    id: `sp_pl_${pl.id}`,
    source: "spotify",
    kind: "playlist",
    title: pl.name,
    subtitle: `${pl.ownerName} · ${pl.trackCount} tracks`,
    url: pl.externalUrl,
    externalId: pl.uri,
    artworkUrl: pl.artworkUrl,
    durationSeconds: 0,
    isFavorite: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  const runDailymotionSearch = async (queryText: string) => {
    const clean = queryText.trim();
    if (!clean || isSearchingDm) return;
    setIsSearchingDm(true);
    setHasSearchedDm(true);
    try {
      const results = await searchDailymotionVideos(clean, 8);
      setDmResults(results);
      if (results.length === 0) {
        onNotice("error", "No Dailymotion videos matched that query.");
      }
    } catch (err) {
      onNotice("error", err instanceof Error ? err.message : "Dailymotion search failed.");
    } finally {
      setIsSearchingDm(false);
    }
  };

  const toDailymotionStreamItem = (res: DailymotionSearchResult): StreamItem => ({
    id: res.id,
    source: "dailymotion",
    kind: "video",
    title: res.title,
    subtitle: `${res.channelTitle} · Dailymotion`,
    url: res.url,
    externalId: res.externalId,
    artworkUrl: res.artworkUrl,
    durationSeconds: res.durationSeconds,
    isFavorite: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  const showSection = (sec: Exclude<StreamTabFilter, "all">) => filter === "all" || filter === sec;

  const isLiveRadioActive = activeStream?.source === "radio" && isStreamPlaying;
  const isHtml5VideoActive = activeStream?.source === "video" && isStreamPlaying;

  return (
    <div className="space-y-6 pb-8">
      {/* Top Hero Console: Universal URL Quick-Add & Source Filters */}
      <section className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#F3EFE8]/[0.07]">
          <div>
            <h1 className="font-display text-xl font-semibold text-[#F3EFE8]">Stream Hub</h1>
            <p className="mt-1 text-xs leading-relaxed text-[#9A9286]">
              Stream HTML5 MP4/WebM videos, zero-key Dailymotion, Vimeo, PeerTube, YouTube Music, Spotify, SoundCloud, and live internet radio—layered with 6-channel ambient foley and Focus Mode.
            </p>
          </div>

          {/* Segmented Source Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#F3EFE8]/[0.08] bg-[#121110] p-1">
            {(
              [
                ["all", "All"],
                ["video", "Video"],
                ["youtube", "YouTube"],
                ["radio", "Live Radio"],
                ["spotify", "Spotify"],
                ["soundcloud", "SoundCloud"],
                ["saved", `Saved (${savedStreams.length})`],
              ] as Array<[StreamTabFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === key ? "bg-[#23211E] text-[#F0AE52]" : "text-[#9A9286] hover:text-[#F3EFE8]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Universal Paste-Any-Link Quick-Add */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleResolveAndAction("play");
          }}
          className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <Link2
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#E59A3C]"
              aria-hidden="true"
            />
            <input
              type="url"
              value={pasteUrl}
              onChange={(e) => setPasteUrl(e.target.value)}
              placeholder="Paste any MP4/WebM video, Dailymotion, Vimeo, PeerTube, YouTube, Spotify, SoundCloud, or radio URL..."
              className="h-10 w-full rounded-lg border border-[#F3EFE8]/[0.12] bg-[#121110] pl-10 pr-3 text-xs text-[#F3EFE8] placeholder:text-[#9A9286]/65 focus:border-[#E59A3C] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={!pasteUrl.trim() || isResolvingUrl}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#E59A3C] px-4 text-xs font-semibold text-[#121110] transition-colors hover:bg-[#F0AE52] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {isResolvingUrl ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Play Link</span>
            </button>

            <button
              type="button"
              disabled={!pasteUrl.trim() || isResolvingUrl}
              onClick={() => void handleResolveAndAction("queue")}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#23211E] px-3 text-xs font-medium text-[#F3EFE8] hover:border-[#F3EFE8]/25 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <ListPlus className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              <span>Queue</span>
            </button>

            <button
              type="button"
              disabled={!pasteUrl.trim() || isResolvingUrl}
              onClick={() => void handleResolveAndAction("save")}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] px-3 text-xs font-medium text-[#9A9286] hover:border-[#E59A3C]/50 hover:text-[#F3EFE8] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save</span>
            </button>
          </div>
        </form>
      </section>

      {/* SECTION 0: HTML5 VIDEO PLAYER, LOCAL VIDEO UPLOAD & ZERO-KEY DAILYMOTION SEARCH */}
      {showSection("video") && (
        <section className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#F3EFE8]/[0.07]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F3EFE8]">
                HTML5 Video Player &amp; Dailymotion · Zero API Key
              </h2>
              <p className="mt-0.5 text-xs text-[#9A9286]">
                Native MP4/WebM streams and local video files route audio straight through AmberReel&apos;s analog EQ, warmth, and stereo VU meters.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <AnalogVuMeters active={isHtml5VideoActive} />
              <input
                ref={localVideoInputRef}
                type="file"
                accept="video/mp4,video/webm,video/ogg,video/quicktime,.mp4,.webm,.ogv,.mov"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportLocalVideo(file);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => localVideoInputRef.current?.click()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#E59A3C] px-3.5 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload Local Video</span>
              </button>
              <button
                type="button"
                onClick={onOpenAnalogDeck}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] px-3 text-xs font-medium text-[#F3EFE8] hover:border-[#E59A3C]/50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
                <span>Shape EQ</span>
              </button>
            </div>
          </div>

          {/* Zero-Key Dailymotion Video Search */}
          <div className="space-y-3">
            <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-[#E59A3C]" aria-hidden="true" />
                <span className="text-xs font-semibold text-[#F3EFE8]">
                  Dailymotion Search (Free · No API Key Needed)
                </span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runDailymotionSearch(dmQuery);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1 md:w-72">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9A9286]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={dmQuery}
                    onChange={(e) => setDmQuery(e.target.value)}
                    placeholder="Search Dailymotion videos..."
                    className="h-10 w-full rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] pl-8 pr-3 text-xs text-[#F3EFE8] placeholder:text-[#9A9286]/65 focus:border-[#E59A3C] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!dmQuery.trim() || isSearchingDm}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E59A3C]/45 bg-[#E59A3C]/12 px-3.5 text-xs font-semibold text-[#F0AE52] hover:bg-[#E59A3C]/22 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSearchingDm ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                  <span>Search</span>
                </button>
              </form>
            </div>

            {/* One-tap quick topic chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {DAILYMOTION_QUICK_TOPICS.map((topic) => (
                <button
                  key={topic.label}
                  type="button"
                  onClick={() => {
                    setDmQuery(topic.query);
                    void runDailymotionSearch(topic.query);
                  }}
                  className="rounded-md border border-[#F3EFE8]/[0.08] bg-[#121110] px-2.5 py-1.5 text-xs font-medium text-[#9A9286] transition-colors hover:border-[#E59A3C]/50 hover:text-[#F3EFE8] whitespace-nowrap cursor-pointer"
                >
                  {topic.label}
                </button>
              ))}
            </div>

            {/* Dailymotion live search results */}
            {dmResults.length > 0 && (
              <div className="grid grid-cols-1 gap-2.5 pt-1 md:grid-cols-2">
                {dmResults.map((res) => {
                  const streamItem = toDailymotionStreamItem(res);
                  const isCurrent = activeStream?.source === "dailymotion" && activeStream?.externalId === res.externalId;
                  const isSaved = savedUrls.has(res.url);
                  return (
                    <div
                      key={res.id}
                      className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 transition-colors ${
                        isCurrent
                          ? "border-[#E59A3C]/65 bg-[#E59A3C]/[0.08]"
                          : "border-[#F3EFE8]/[0.07] bg-[#121110] hover:border-[#F3EFE8]/[0.18]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {res.artworkUrl ? (
                          <img
                            src={res.artworkUrl}
                            alt={res.title}
                            referrerPolicy="no-referrer"
                            className="h-12 w-20 shrink-0 rounded object-cover bg-[#23211E]"
                          />
                        ) : (
                          <div className="flex h-12 w-20 shrink-0 items-center justify-center rounded bg-[#23211E] text-[#9A9286]">
                            <Video className="h-4 w-4" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F3EFE8] truncate">{res.title}</div>
                          <div className="mt-0.5 text-[11px] text-[#9A9286] truncate">
                            {res.channelTitle}
                            {res.durationSeconds > 0 ? (
                              <>
                                {" · "}
                                <span className="font-mono tabular-nums">{formatTimecode(res.durationSeconds)}</span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPlayStream(streamItem)}
                          className="inline-flex h-9 items-center gap-1 rounded-md bg-[#E59A3C] px-2.5 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] whitespace-nowrap cursor-pointer"
                        >
                          {isCurrent && isStreamPlaying ? (
                            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{isCurrent && isStreamPlaying ? "Pause" : "Play"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToQueue(streamItem)}
                          title="Add to Up Next"
                          className="flex h-9 w-9 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8] cursor-pointer"
                        >
                          <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSaveStream(streamItem)}
                          title="Save to Cloud Library"
                          className={`flex h-9 w-9 items-center justify-center rounded-md cursor-pointer ${
                            isSaved ? "text-[#F0AE52]" : "text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8]"
                          }`}
                        >
                          {isSaved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {hasSearchedDm && !isSearchingDm && dmResults.length === 0 && (
              <p className="text-xs text-[#9A9286]">
                No Dailymotion videos matched that search. Try one of the quick topics above.
              </p>
            )}
          </div>

          {/* Built-In Royalty-Free HTML5 Video Loops (Routed through Analog EQ & Stereo VU) */}
          <div className="pt-4 border-t border-[#F3EFE8]/[0.07]">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F3EFE8]">
                Built-In Ambient HTML5 Video Loops · Analog EQ &amp; VU Routed
              </span>
              <span className="text-[11px] text-[#9A9286]">
                Also paste any <span className="font-mono text-[#F3EFE8]">vimeo.com</span>, PeerTube, or direct{" "}
                <span className="font-mono text-[#F3EFE8]">.mp4/.webm</span> link above
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {CURATED_VIDEO_LOOPS.map((loop) => {
                const isCurrent = activeStream?.url === loop.url;
                const isSaved = savedUrls.has(loop.url);
                return (
                  <div
                    key={loop.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 transition-colors ${
                      isCurrent
                        ? "border-[#E59A3C]/65 bg-[#E59A3C]/[0.08]"
                        : "border-[#F3EFE8]/[0.07] bg-[#121110] hover:border-[#F3EFE8]/[0.18]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {loop.artworkUrl ? (
                        <img
                          src={loop.artworkUrl}
                          alt={loop.title}
                          referrerPolicy="no-referrer"
                          className="h-12 w-20 shrink-0 rounded object-cover bg-[#23211E]"
                        />
                      ) : (
                        <div className="flex h-12 w-20 shrink-0 items-center justify-center rounded bg-[#23211E] text-[#E59A3C]">
                          <Video className="h-4 w-4" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#F3EFE8] truncate">{loop.title}</div>
                        <div className="mt-0.5 text-[11px] text-[#9A9286] truncate">{loop.subtitle}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayStream(loop)}
                        aria-label={`${isCurrent && isStreamPlaying ? "Pause" : "Play"} ${loop.title}`}
                        className={`flex h-9 w-9 items-center justify-center rounded-md cursor-pointer ${
                          isCurrent && isStreamPlaying
                            ? "bg-[#E59A3C] text-[#121110]"
                            : "border border-[#F3EFE8]/[0.1] bg-[#1A1917] text-[#F3EFE8] hover:border-[#E59A3C]/60"
                        }`}
                      >
                        {isCurrent && isStreamPlaying ? (
                          <Pause className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Play className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddToQueue(loop)}
                        title="Add to Up Next"
                        className="flex h-9 w-9 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8] cursor-pointer"
                      >
                        <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSaveStream(loop)}
                        title={isSaved ? "Saved to Cloud Library" : "Save video to Cloud Library"}
                        className={`flex h-9 w-9 items-center justify-center rounded-md cursor-pointer ${
                          isSaved ? "text-[#F0AE52]" : "text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8]"
                        }`}
                      >
                        {isSaved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 1: LIVE INTERNET RADIO (ROUTED THROUGH ANALOG EQ, TAPE WARMTH & STEREO VU METERS) */}
      {showSection("radio") && (
        <section className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#F3EFE8]/[0.07]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F3EFE8]">
                Live Internet Radio · Analog Console DSP
              </h2>
              <p className="mt-0.5 text-xs text-[#9A9286]">
                Direct HTTPS broadcasts routed through AmberReel&apos;s 3-band EQ, tape warmth, wow &amp; flutter, reverb spaces, and stereo VU meters.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <AnalogVuMeters active={isLiveRadioActive} />
              <button
                type="button"
                onClick={onOpenAnalogDeck}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] px-3 text-xs font-medium text-[#F3EFE8] hover:border-[#E59A3C]/50 whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
                <span>Shape EQ</span>
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {CURATED_RADIO_STATIONS.map((station) => {
              const isCurrent = activeStream?.url === station.url;
              const isSaved = savedUrls.has(station.url);
              return (
                <div
                  key={station.id}
                  className={`flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors ${
                    isCurrent
                      ? "border-[#E59A3C]/65 bg-[#E59A3C]/[0.08]"
                      : "border-[#F3EFE8]/[0.07] bg-[#121110] hover:border-[#F3EFE8]/[0.18]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => onPlayStream(station)}
                      aria-label={`Play ${station.title}`}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border cursor-pointer ${
                        isCurrent && isStreamPlaying
                          ? "border-[#E59A3C] bg-[#E59A3C] text-[#121110]"
                          : "border-[#F3EFE8]/[0.12] bg-[#1A1917] text-[#F3EFE8] hover:border-[#E59A3C]/60"
                      }`}
                    >
                      {isCurrent && isStreamPlaying ? (
                        <Pause className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Radio className="h-4 w-4 text-[#E59A3C]" aria-hidden="true" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F3EFE8] truncate">{station.title}</div>
                      <div className="mt-0.5 text-[11px] text-[#9A9286] truncate">{station.subtitle}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAddToQueue(station)}
                      title="Add to Up Next queue"
                      className="flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8] cursor-pointer"
                    >
                      <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSaveStream(station)}
                      title={isSaved ? "Saved to Cloud Library" : "Save station to Cloud Library"}
                      className={`flex h-8 w-8 items-center justify-center rounded-md cursor-pointer ${
                        isSaved ? "text-[#F0AE52]" : "text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8]"
                      }`}
                    >
                      {isSaved ? (
                        <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 2: YOUTUBE & YOUTUBE MUSIC SEARCH + CURATED STUDY PLAYLISTS */}
      {showSection("youtube") && (
        <section className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#F3EFE8]/[0.07]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F3EFE8]">
                YouTube &amp; YouTube Music
              </h2>
              <p className="mt-0.5 text-xs text-[#9A9286]">
                {youtubeConfigured
                  ? "Search embeddable songs & playlists live via YouTube Data API v3, or play curated study streams."
                  : "Curated study channels & pasted YouTube/YouTube Music URLs play immediately. Add YOUTUBE_API_KEY in Secrets to enable live search."}
              </p>
            </div>

            <form onSubmit={handleYouTubeSearch} className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-0.5 rounded-lg border border-[#F3EFE8]/[0.08] bg-[#121110] p-0.5">
                <button
                  type="button"
                  onClick={() => setYtSearchType("video")}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    ytSearchType === "video" ? "bg-[#23211E] text-[#F0AE52]" : "text-[#9A9286]"
                  }`}
                >
                  Songs
                </button>
                <button
                  type="button"
                  onClick={() => setYtSearchType("playlist")}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    ytSearchType === "playlist" ? "bg-[#23211E] text-[#F0AE52]" : "text-[#9A9286]"
                  }`}
                >
                  Playlists
                </button>
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9A9286]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={ytQuery}
                  onChange={(e) => setYtQuery(e.target.value)}
                  placeholder="Search YouTube Music..."
                  className="h-9 w-52 sm:w-64 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] pl-8 pr-3 text-xs text-[#F3EFE8] placeholder:text-[#9A9286]/65 focus:border-[#E59A3C] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={!ytQuery.trim() || isSearchingYt}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E59A3C]/45 bg-[#E59A3C]/12 px-3 text-xs font-medium text-[#F0AE52] hover:bg-[#E59A3C]/20 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {isSearchingYt ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                <span>Search</span>
              </button>
            </form>
          </div>

          {/* Live YouTube Search Results */}
          {ytResults.length > 0 && (
            <div className="mt-4 pb-4 border-b border-[#F3EFE8]/[0.07]">
              <div className="mb-2.5 text-xs font-medium text-[#9A9286]">
                Search Results ({ytResults.length})
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {ytResults.map((res) => {
                  const streamItem = toYouTubeStreamItem(res);
                  const isCurrent = activeStream?.externalId === res.externalId;
                  const isSaved = savedUrls.has(res.url);
                  return (
                    <div
                      key={res.id}
                      className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 ${
                        isCurrent
                          ? "border-[#E59A3C]/65 bg-[#E59A3C]/[0.08]"
                          : "border-[#F3EFE8]/[0.07] bg-[#121110]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {res.artworkUrl ? (
                          <img
                            src={res.artworkUrl}
                            alt={res.title}
                            referrerPolicy="no-referrer"
                            className="h-11 w-16 shrink-0 rounded object-cover"
                          />
                        ) : (
                          <div className="flex h-11 w-16 shrink-0 items-center justify-center rounded bg-[#23211E] text-[#9A9286]">
                            <Tv2 className="h-4 w-4" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F3EFE8] truncate">{res.title}</div>
                          <div className="mt-0.5 text-[11px] text-[#9A9286] truncate">
                            {res.channelTitle} · {res.kind === "playlist" ? "Playlist" : "Track"}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPlayStream(streamItem)}
                          className="inline-flex h-8 items-center gap-1 rounded-md bg-[#E59A3C] px-2.5 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] cursor-pointer"
                        >
                          <Play className="h-3 w-3" aria-hidden="true" />
                          <span>Play</span>
                        </button>
                        {res.kind === "playlist" && youtubeConfigured && (
                          <button
                            type="button"
                            onClick={() => void handleInspectYtPlaylist(res.externalId)}
                            className="h-8 rounded-md border border-[#F3EFE8]/[0.1] px-2 text-[11px] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
                          >
                            Tracks
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onAddToQueue(streamItem)}
                          title="Add to Up Next"
                          className="flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8] cursor-pointer"
                        >
                          <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSaveStream(streamItem)}
                          title="Save to Cloud Library"
                          className={`flex h-8 w-8 items-center justify-center rounded-md cursor-pointer ${
                            isSaved ? "text-[#F0AE52]" : "text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8]"
                          }`}
                        >
                          {isSaved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {expandedYtPlaylistId && (
                <div className="mt-3 rounded-lg border border-[#F3EFE8]/[0.08] bg-[#121110] p-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#F3EFE8] mb-2">
                    <span>Playlist Tracks</span>
                    {isLoadingYtPlaylist && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E59A3C]" />}
                  </div>
                  <div className="divide-y divide-[#F3EFE8]/[0.06] max-h-56 overflow-y-auto">
                    {ytPlaylistTracks.map((tr) => {
                      const item = toYouTubeStreamItem(tr);
                      return (
                        <div key={tr.id} className="flex items-center justify-between gap-2 py-2">
                          <div className="min-w-0">
                            <div className="text-xs text-[#F3EFE8] truncate">{tr.title}</div>
                            <div className="text-[11px] text-[#9A9286] truncate">{tr.channelTitle}</div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onPlayStream(item)}
                              className="h-7 rounded bg-[#23211E] px-2 text-[11px] font-medium text-[#F0AE52] hover:bg-[#E59A3C] hover:text-[#121110] cursor-pointer"
                            >
                              Play
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddToQueue(item)}
                              className="h-7 rounded border border-[#F3EFE8]/[0.08] px-2 text-[11px] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
                            >
                              + Queue
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Curated Zero-Setup YouTube Study Channels & Playlists */}
          <div className="mt-4">
            <div className="mb-2.5 text-xs font-medium text-[#9A9286]">Instant Study Channels &amp; Playlists</div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {CURATED_YOUTUBE_STREAMS.map((item) => {
                const isCurrent = activeStream?.externalId === item.externalId;
                const isSaved = savedUrls.has(item.url);
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 transition-colors ${
                      isCurrent
                        ? "border-[#E59A3C]/65 bg-[#E59A3C]/[0.08]"
                        : "border-[#F3EFE8]/[0.07] bg-[#121110] hover:border-[#F3EFE8]/[0.18]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src={item.artworkUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="h-12 w-20 shrink-0 rounded object-cover bg-[#23211E]"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#F3EFE8] truncate">{item.title}</div>
                        <div className="mt-0.5 text-[11px] text-[#9A9286] truncate">
                          {item.subtitle} · {item.kind === "playlist" ? "Playlist" : "Live"}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayStream(item)}
                        className={`flex h-8 w-8 items-center justify-center rounded-md cursor-pointer ${
                          isCurrent && isStreamPlaying
                            ? "bg-[#E59A3C] text-[#121110]"
                            : "border border-[#F3EFE8]/[0.1] bg-[#1A1917] text-[#F3EFE8] hover:border-[#E59A3C]/60"
                        }`}
                        aria-label={`Play ${item.title}`}
                      >
                        {isCurrent && isStreamPlaying ? (
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddToQueue(item)}
                        title="Add to Up Next"
                        className="flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8] cursor-pointer"
                      >
                        <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSaveStream(item)}
                        title="Save to Cloud Library"
                        className={`flex h-8 w-8 items-center justify-center rounded-md cursor-pointer ${
                          isSaved ? "text-[#F0AE52]" : "text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8]"
                        }`}
                      >
                        {isSaved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 3: SPOTIFY OAUTH & PLAYLIST LIBRARY */}
      {showSection("spotify") && (
        <section className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#F3EFE8]/[0.07]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F3EFE8]">
                Spotify Connect &amp; Playlists
              </h2>
              <p className="mt-0.5 text-xs text-[#9A9286]">
                {spotifyStatus.connected
                  ? `Connected as ${spotifyStatus.displayName || "Spotify Listener"} · ${
                      spotifyStatus.product === "premium"
                        ? "Premium · Full Web Playback SDK"
                        : "Free tier · Embedded Player Mode"
                    }`
                  : "Sign in via Spotify OAuth to browse your playlists, or paste any open.spotify.com link above."}
              </p>
            </div>

            {spotifyStatus.connected ? (
              <button
                type="button"
                onClick={onDisconnectSpotify}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.12] bg-[#121110] px-3 text-xs font-medium text-[#9A9286] hover:text-[#F3EFE8] whitespace-nowrap cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Disconnect Spotify</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isConnectingSpotify || !spotifyStatus.configured}
                onClick={onConnectSpotify}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#5FA67A] px-3.5 text-xs font-semibold text-[#121110] hover:bg-[#72BB8D] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {isConnectingSpotify ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Disc3 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{spotifyStatus.configured ? "Connect Spotify" : "Spotify Keys Needed"}</span>
              </button>
            )}
          </div>

          {!spotifyStatus.configured && (
            <div className="mt-4 rounded-lg border border-[#F3EFE8]/[0.08] bg-[#121110] p-4 text-xs text-[#9A9286] space-y-2">
              <div className="font-semibold text-[#F3EFE8]">Optional Spotify Developer Setup</div>
              <p className="leading-relaxed">
                You can already paste any <span className="font-mono text-[#F3EFE8]">open.spotify.com</span> track, album, or playlist URL in the Quick-Add bar above. To browse your private playlists and stream via the Web Playback SDK, add <span className="font-mono text-[#F0AE52]">SPOTIFY_CLIENT_ID</span> and <span className="font-mono text-[#F0AE52]">SPOTIFY_CLIENT_SECRET</span> in Settings &gt; Secrets and register this Redirect URI in the Spotify Developer Dashboard:
              </p>
              {spotifyStatus.callbackUrlDev && (
                <div className="rounded border border-[#F3EFE8]/[0.08] bg-[#1A1917] px-3 py-2 font-mono text-[11px] text-[#F3EFE8] break-all">
                  {spotifyStatus.callbackUrlDev}
                </div>
              )}
            </div>
          )}

          {spotifyStatus.connected && (
            <div className="mt-4 space-y-4">
              {spotifyPlaylists.length === 0 ? (
                <p className="text-xs text-[#9A9286]">No Spotify playlists found on this account yet.</p>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {spotifyPlaylists.map((pl) => {
                    const plItem = toSpotifyPlaylistStreamItem(pl);
                    const isExpanded = selectedSpotifyPlaylist?.id === pl.id;
                    return (
                      <div
                        key={pl.id}
                        className={`flex items-center justify-between gap-2.5 rounded-lg border p-2.5 ${
                          isExpanded
                            ? "border-[#E59A3C]/65 bg-[#E59A3C]/[0.08]"
                            : "border-[#F3EFE8]/[0.07] bg-[#121110]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleSelectSpotifyPlaylist(pl)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {pl.artworkUrl ? (
                            <img
                              src={pl.artworkUrl}
                              alt={pl.name}
                              referrerPolicy="no-referrer"
                              className="h-11 w-11 shrink-0 rounded object-cover"
                            />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded bg-[#23211E] text-[#9A9286]">
                              <Music2 className="h-4 w-4" aria-hidden="true" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#F3EFE8] truncate">{pl.name}</div>
                            <div className="mt-0.5 text-[11px] text-[#9A9286] truncate tabular-nums">
                              {pl.trackCount} tracks · {pl.ownerName}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPlayStream(plItem)}
                            title="Play playlist"
                            className="flex h-8 w-8 items-center justify-center rounded-md bg-[#E59A3C] text-[#121110] hover:bg-[#F0AE52] cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onSaveStream(plItem)}
                            title="Save playlist to Cloud Library"
                            className="flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8] cursor-pointer"
                          >
                            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedSpotifyPlaylist && (
                <div className="rounded-lg border border-[#F3EFE8]/[0.08] bg-[#121110] p-3">
                  <div className="flex items-center justify-between pb-2 border-b border-[#F3EFE8]/[0.06]">
                    <span className="text-xs font-semibold text-[#F3EFE8]">
                      {selectedSpotifyPlaylist.name} — Tracks
                    </span>
                    {isLoadingSpotifyTracks && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E59A3C]" />}
                  </div>
                  <div className="divide-y divide-[#F3EFE8]/[0.06] max-h-64 overflow-y-auto">
                    {spotifyTracks.map((t) => {
                      const trackItem = toSpotifyTrackStreamItem(t);
                      return (
                        <div key={t.id} className="flex items-center justify-between gap-3 py-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-[#F3EFE8] truncate">{t.title}</div>
                            <div className="text-[11px] text-[#9A9286] truncate">
                              {t.artist} · <span className="font-mono tabular-nums">{formatTimecode(t.durationSeconds)}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onPlayStream(trackItem)}
                              className="h-7 rounded bg-[#23211E] px-2.5 text-[11px] font-medium text-[#F0AE52] hover:bg-[#E59A3C] hover:text-[#121110] cursor-pointer"
                            >
                              Play
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddToQueue(trackItem)}
                              className="h-7 rounded border border-[#F3EFE8]/[0.08] px-2 text-[11px] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
                            >
                              + Queue
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* SECTION 4: SOUNDCLOUD LINK GUIDE */}
      {showSection("soundcloud") && (
        <section className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F3EFE8]">SoundCloud Link Player</h2>
              <p className="mt-0.5 text-xs text-[#9A9286]">
                Paste any public <span className="font-mono text-[#F3EFE8]">soundcloud.com</span> track or playlist URL into the Quick-Add bar above to stream it inside AmberReel with live foley layering and Sleep Fade sync.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* SECTION 5: CLOUD-SAVED EXTERNAL PLAYLISTS & STATIONS */}
      {showSection("saved") && (
        <section className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#F3EFE8]/[0.07]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F3EFE8]">
                Saved External Playlists &amp; Stations
              </h2>
              <p className="mt-0.5 text-xs text-[#9A9286]">
                {savedStreams.length} saved · Stored locally and synced to your Firebase cloud library when signed in
              </p>
            </div>
          </div>

          {savedStreams.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-[#F3EFE8]/[0.1] bg-[#121110] px-4 py-7 text-center">
              <p className="text-xs font-medium text-[#F3EFE8]">No external playlists or stations saved yet</p>
              <p className="mt-1 text-xs text-[#9A9286]">
                Bookmark any YouTube playlist, Spotify playlist, SoundCloud link, or live radio station above to build your cross-platform shelf.
              </p>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-[#F3EFE8]/[0.06]">
              {savedStreams.map((item) => {
                const isCurrent = activeStream?.url === item.url;
                const meta = STREAM_SOURCE_META[item.source];
                return (
                  <li
                    key={item.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-3 ${
                      isCurrent ? "bg-[#E59A3C]/[0.05] -mx-3 px-3 rounded-lg" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onPlayStream(item)}
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border cursor-pointer ${
                          isCurrent && isStreamPlaying
                            ? "border-[#E59A3C] bg-[#E59A3C] text-[#121110]"
                            : "border-[#F3EFE8]/[0.1] bg-[#121110] text-[#F3EFE8] hover:border-[#E59A3C]/60"
                        }`}
                        aria-label={`Play ${item.title}`}
                      >
                        {isCurrent && isStreamPlaying ? (
                          <Pause className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Play className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>

                      {item.artworkUrl ? (
                        <img
                          src={item.artworkUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="hidden sm:block h-9 w-9 shrink-0 rounded object-cover"
                        />
                      ) : (
                        <div className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded bg-[#23211E] text-[#E59A3C]">
                          {item.kind === "video" ? (
                            <Video className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Radio className="h-4 w-4" aria-hidden="true" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-[#F3EFE8] truncate">{item.title}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#9A9286]">
                          <span className="text-[#F0AE52]/90">{meta.label}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{item.subtitle || item.kind}</span>
                          {item.syncedToCloud && (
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
                        onClick={() => onAddToQueue(item)}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#F3EFE8]/[0.08] bg-[#121110] px-2.5 text-xs text-[#9A9286] hover:text-[#F3EFE8] whitespace-nowrap cursor-pointer"
                      >
                        <ListPlus className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
                        <span>Queue</span>
                      </button>

                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open original source"
                        className="flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>

                      <button
                        type="button"
                        onClick={() => onDeleteSavedStream(item.id)}
                        aria-label={`Remove ${item.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-[#9A9286] hover:bg-[#23211E] hover:text-[#F08A8A] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
