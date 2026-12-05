import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { BottomMiniPlayer } from "./components/BottomMiniPlayer";
import { CloudSyncBar } from "./components/CloudSyncBar";
import { ComposerConsole } from "./components/ComposerConsole";
import { ExportStudioModal } from "./components/ExportStudioModal";
import { FocusTasksPanel } from "./components/FocusTasksPanel";
import { FoleyMixer } from "./components/FoleyMixer";
import { FullscreenFocusOverlay } from "./components/FullscreenFocusOverlay";
import type { FocusWallpaperOption } from "./components/FullscreenFocusOverlay";
import { JamPadsAndMemoPanel } from "./components/JamPadsAndMemoPanel";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { PomodoroPanel } from "./components/PomodoroPanel";
import { PrivateStudioGate } from "./components/PrivateStudioGate";
import { RadioPlaylistsPanel } from "./components/RadioPlaylistsPanel";
import { SessionLibrary } from "./components/SessionLibrary";
import { StreamHub } from "./components/StreamHub";
import { StreamPlayerHost } from "./components/StreamPlayerHost";
import type { StreamPlayerHandle } from "./components/StreamPlayerHost";
import { TapeDeck } from "./components/TapeDeck";
import { TopBar } from "./components/TopBar";
import { DEFAULT_MASTERING_FX, INSTRUMENT_OPTIONS, MOOD_PRESETS } from "./data/studioPresets";
import { useMediaSession } from "./hooks/useMediaSession";
import {
  analyzeScenePhoto,
  dataUrlToBlob,
  fileToSceneAttachment,
  generateCoverArt,
  generateLicenseId,
  generateStudioMusic,
  sanitizeFilename,
  triggerDownload,
  urlToSceneAttachment,
} from "./lib/api";
import { studioAudio } from "./lib/audioEngine";
import {
  auth,
  clearWorkspaceAccessToken,
  deleteFocusTaskFromCloud,
  deletePlaylistFromCloud,
  deleteStreamItemFromCloud,
  deleteTrackFromCloud,
  ensureCloudUserProfile,
  getWorkspaceAccessToken,
  isAuthorizedOwner,
  signInWithGoogle,
  signOutAccount,
  subscribeToCloudFocusTasks,
  subscribeToCloudPlaylists,
  subscribeToCloudStreamItems,
  subscribeToCloudTracks,
  syncCloudProfileStats,
  syncFocusTaskToCloud,
  syncPlaylistToCloud,
  syncStreamItemToCloud,
  syncTrackToCloud,
} from "./lib/firebase";
import {
  downloadDriveFileAsLocalFile,
  openGooglePicker,
  uploadBlobToGoogleDrive,
} from "./lib/googlePicker";
import {
  disconnectSpotifyAccount,
  fetchSpotifyAuthUrl,
  fetchSpotifyPlaylists,
  fetchSpotifyStatus,
  fetchYouTubeStatus,
  setSpotifySessionToken,
} from "./lib/streamApi";
import {
  deleteCustomWallpaper,
  deleteFocusTask,
  deletePlaylist,
  deleteStreamItem,
  deleteTrack,
  getAllCustomWallpapers,
  getAllFocusTasks,
  getAllPlaylists,
  getAllStreamItems,
  getAllTracks,
  getLocalDateStamp,
  loadFocusStreakStats,
  loadMixerDefaults,
  loadPomodoroDurations,
  loadSelectedWallpaperId,
  loadVisualizerMode,
  saveCustomWallpaper,
  saveFocusStreakStats,
  saveFocusTask,
  saveMixerDefaults,
  savePlaylist,
  savePomodoroDurations,
  saveSelectedWallpaperId,
  saveStreamItem,
  saveTrack,
  saveVisualizerMode,
} from "./lib/trackDb";
import type {
  ABLoopState,
  CuratedScene,
  CustomWallpaperRecord,
  FocusStreakStats,
  FocusTask,
  MasteringFxState,
  MixerSettings,
  PomodoroDurations,
  PomodoroPhase,
  QueueEntry,
  SceneImageAttachment,
  SpotifyConnectionStatus,
  SpotifyPlaylistSummary,
  StreamItem,
  StudioTrack,
  StudioView,
  StudyPlaylist,
  TrackLengthMode,
  VisualizerMode,
} from "./types/studio";

const DEFAULT_MIXER: MixerSettings = {
  musicVolume: 85,
  rainLevel: 28,
  vinylLevel: 32,
  cafeLevel: 0,
  fireplaceLevel: 0,
  nightWindLevel: 0,
  softKeysLevel: 0,
  pinkNoiseLevel: 0,
  brownNoiseLevel: 0,
  whiteNoiseLevel: 0,
  binaural: {
    enabled: false,
    preset: "alpha",
    carrierHz: 200,
    beatHz: 10,
    level: 22,
  },
  playbackRate: 1.0,
  preservePitch: true,
  isLooping: true,
  isMuted: false,
  fx: { ...DEFAULT_MASTERING_FX },
};

interface NoticeBanner {
  type: "error" | "success";
  text: string;
}

export default function App() {
  const [activeView, setActiveView] = useState<StudioView>("studio");

  // Composer state
  const [moodId, setMoodId] = useState<string>("midnight-study");
  const [bpm, setBpm] = useState<number>(76);
  const [instruments, setInstruments] = useState<string[]>(["rhodes", "dusty-drums", "upright-bass"]);
  const [lengthMode, setLengthMode] = useState<TrackLengthMode>("clip");
  const [variationCount, setVariationCount] = useState<1 | 2 | 3>(1);
  const [autoGenerateCover, setAutoGenerateCover] = useState<boolean>(true);
  const [customPrompt, setCustomPrompt] = useState<string>("");
  const [titleHint, setTitleHint] = useState<string>("");
  const [instrumentalOnly, setInstrumentalOnly] = useState<boolean>(true);
  const [sceneAttachment, setSceneAttachment] = useState<SceneImageAttachment | null>(null);
  const [isAnalyzingScene, setIsAnalyzingScene] = useState<boolean>(false);

  // Generation & Export state
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isGeneratingCover, setIsGeneratingCover] = useState<boolean>(false);
  const [generationProgressLabel, setGenerationProgressLabel] = useState<string>("Recording tape...");
  const [generationElapsedSec, setGenerationElapsedSec] = useState<number>(0);
  const [isExportingWav, setIsExportingWav] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [exportModalTab, setExportModalTab] = useState<"audio" | "video" | "license">("audio");
  const [exportTargetTrackId, setExportTargetTrackId] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeBanner | null>(null);

  // Library, Playlists & Playback state
  const [tracks, setTracks] = useState<StudioTrack[]>([]);
  const [playlists, setPlaylists] = useState<StudyPlaylist[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [isRadioRunning, setIsRadioRunning] = useState<boolean>(false);
  const [isCrossfading, setIsCrossfading] = useState<boolean>(false);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [foleyEnabled, setFoleyEnabled] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);

  const [mixer, setMixer] = useState<MixerSettings>(() => {
    const saved = loadMixerDefaults();
    return saved
      ? {
          ...DEFAULT_MIXER,
          ...saved,
          binaural: saved.binaural
            ? { ...DEFAULT_MIXER.binaural!, ...saved.binaural }
            : { ...DEFAULT_MIXER.binaural! },
          fx: saved.fx ? { ...DEFAULT_MASTERING_FX, ...saved.fx } : { ...DEFAULT_MASTERING_FX },
        }
      : DEFAULT_MIXER;
  });

  // Slowed + Reverb & A-B Loop state
  const [slowedReverbActive, setSlowedReverbActive] = useState<boolean>(false);
  const [abLoop, setAbLoop] = useState<ABLoopState>({ pointA: null, pointB: null });

  // Pomodoro, Focus Checklist, Streaks, Visualizer & Custom Wallpapers state
  const [pomodoroDurations, setPomodoroDurations] = useState<PomodoroDurations>(() => loadPomodoroDurations());
  const [pomodoroPhase, setPomodoroPhase] = useState<PomodoroPhase>("focus");
  const [secondsRemaining, setSecondsRemaining] = useState<number>(() => loadPomodoroDurations().focus * 60);
  const [pomodoroRunning, setPomodoroRunning] = useState<boolean>(false);
  const [completedSessions, setCompletedSessions] = useState<number>(0);
  const [syncWithAudio, setSyncWithAudio] = useState<boolean>(true);
  const [fullscreenFocusOpen, setFullscreenFocusOpen] = useState<boolean>(false);
  const [sleepMinutes, setSleepMinutes] = useState<number | null>(null);
  const [sleepSecondsRemaining, setSleepSecondsRemaining] = useState<number | null>(null);
  const [focusTasks, setFocusTasks] = useState<FocusTask[]>([]);
  const [streakStats, setStreakStats] = useState<FocusStreakStats>(() => loadFocusStreakStats());
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>(() => loadVisualizerMode());
  const [selectedWallpaperId, setSelectedWallpaperId] = useState<string>(() => loadSelectedWallpaperId());
  const [customWallpaperOptions, setCustomWallpaperOptions] = useState<FocusWallpaperOption[]>([]);

  // Stream Hub & Unified Up Next Queue state
  const [savedStreams, setSavedStreams] = useState<StreamItem[]>([]);
  const [activePlaybackSource, setActivePlaybackSource] = useState<"amberreel" | "stream">("amberreel");
  const [activeStream, setActiveStream] = useState<StreamItem | null>(null);
  const [isStreamPlaying, setIsStreamPlaying] = useState<boolean>(false);
  const [streamCurrentTime, setStreamCurrentTime] = useState<number>(0);
  const [streamDuration, setStreamDuration] = useState<number>(0);
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
  const [youtubeConfigured, setYoutubeConfigured] = useState<boolean>(false);
  const [spotifyStatus, setSpotifyStatus] = useState<SpotifyConnectionStatus>({
    configured: false,
    connected: false,
  });
  const [spotifyPlaylists, setSpotifyPlaylists] = useState<SpotifyPlaylistSummary[]>([]);
  const [isConnectingSpotify, setIsConnectingSpotify] = useState<boolean>(false);

  // Firebase Cloud Sync & Google Picker Workspace state
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [hasDriveToken, setHasDriveToken] = useState<boolean>(false);
  const [isPickingDriveScene, setIsPickingDriveScene] = useState<boolean>(false);
  const [isPickingDriveAudio, setIsPickingDriveAudio] = useState<boolean>(false);
  const [isSavingToDrive, setIsSavingToDrive] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<"signed-out" | "syncing" | "synced" | "error">("signed-out");

  // Dual audio elements (Deck A & Deck B) + Persistent Stream Player Host
  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  const streamPlayerRef = useRef<StreamPlayerHandle | null>(null);
  const deckUrlsRef = useRef<{ A: string | null; B: string | null }>({ A: null, B: null });
  const localVideoObjectUrlRef = useRef<string | null>(null);
  const wallpaperUrlsRef = useRef<Map<string, string>>(new Map());
  const preSlowedSnapshotRef = useRef<{
    playbackRate: number;
    preservePitch: boolean;
    fx: MasteringFxState;
  } | null>(null);
  const skipNextDeckLoadRef = useRef<boolean>(false);
  const crossfadeLockRef = useRef<boolean>(false);

  const sceneSectionRef = useRef<HTMLDivElement | null>(null);
  const pomodoroTargetEndRef = useRef<number | null>(null);
  const sleepTargetEndRef = useRef<number | null>(null);
  const sleepFadeTriggeredRef = useRef<boolean>(false);
  const debouncedCloudSaveRef = useRef<number | null>(null);
  const tracksRef = useRef<StudioTrack[]>(tracks);
  tracksRef.current = tracks;
  const savedStreamsRef = useRef<StreamItem[]>(savedStreams);
  savedStreamsRef.current = savedStreams;
  const queueRef = useRef<QueueEntry[]>(queue);
  queueRef.current = queue;
  const queueIndexRef = useRef<number>(queueIndex);
  queueIndexRef.current = queueIndex;
  const abLoopRef = useRef<ABLoopState>(abLoop);
  abLoopRef.current = abLoop;
  const focusTasksRef = useRef<FocusTask[]>(focusTasks);
  focusTasksRef.current = focusTasks;
  const streakStatsRef = useRef<FocusStreakStats>(streakStats);
  streakStatsRef.current = streakStats;

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) ?? null,
    [tracks, activeTrackId]
  );

  const exportTargetTrack = useMemo(
    () => tracks.find((t) => t.id === (exportTargetTrackId ?? activeTrackId)) ?? activeTrack,
    [tracks, exportTargetTrackId, activeTrackId, activeTrack]
  );

  const takeSiblings = useMemo(() => {
    if (!activeTrack?.takeGroupId) return [];
    return tracks
      .filter((t) => t.takeGroupId === activeTrack.takeGroupId)
      .sort((a, b) => (a.takeLabel || "").localeCompare(b.takeLabel || ""));
  }, [tracks, activeTrack]);

  const activeFocusTask = useMemo(
    () =>
      focusTasks.find((t) => t.activeForSession && !t.completed) ??
      focusTasks.find((t) => !t.completed) ??
      null,
    [focusTasks]
  );

  const isOwner = isAuthorizedOwner(cloudUser);

  // Bind Dual Audio Elements to Web Audio studio engine & clean up object URLs on unmount
  useEffect(() => {
    if (isOwner && deckARef.current && deckBRef.current) {
      studioAudio.bindAudioElements(deckARef.current, deckBRef.current);
    }
    return () => {
      if (localVideoObjectUrlRef.current) {
        URL.revokeObjectURL(localVideoObjectUrlRef.current);
        localVideoObjectUrlRef.current = null;
      }
      wallpaperUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      wallpaperUrlsRef.current.clear();
    };
  }, [isOwner]);

  // Load local IndexedDB tracks, playlists, streams, focus tasks & custom wallpapers once owner is verified
  useEffect(() => {
    if (!authReady || !isOwner) return;
    let mounted = true;
    Promise.all([
      getAllTracks().catch(() => []),
      getAllPlaylists().catch(() => []),
      getAllStreamItems().catch(() => []),
      getAllFocusTasks().catch(() => []),
      getAllCustomWallpapers().catch(() => []),
    ]).then(([loadedTracks, loadedPlaylists, loadedStreams, loadedTasks, loadedWallpapers]) => {
      if (!mounted) return;
      setTracks(loadedTracks);
      setPlaylists(loadedPlaylists);
      setSavedStreams(loadedStreams);
      setFocusTasks(loadedTasks);

      wallpaperUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      wallpaperUrlsRef.current.clear();
      const wpOptions: FocusWallpaperOption[] = loadedWallpapers.map((wp) => {
        const objectUrl = URL.createObjectURL(wp.blob);
        wallpaperUrlsRef.current.set(wp.id, objectUrl);
        return {
          id: wp.id,
          label: wp.name,
          kind: wp.kind === "video" ? "custom-video" : "custom-image",
          src: objectUrl,
        };
      });
      setCustomWallpaperOptions(wpOptions);

      if (loadedTracks.length > 0) {
        setActiveTrackId((prev) => prev ?? loadedTracks[0].id);
      }
    });
    return () => {
      mounted = false;
    };
  }, [authReady, isOwner]);

  // Load YouTube & Spotify integration status only once owner is verified
  useEffect(() => {
    if (!authReady || !isOwner) return;
    let mounted = true;
    fetchYouTubeStatus()
      .then((res) => {
        if (mounted) setYoutubeConfigured(res.configured);
      })
      .catch(() => {});
    fetchSpotifyStatus()
      .then((status) => {
        if (mounted) setSpotifyStatus(status);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [authReady, isOwner]);

  // Load Spotify playlists whenever connected
  useEffect(() => {
    if (!spotifyStatus.connected) {
      setSpotifyPlaylists([]);
      return;
    }
    let mounted = true;
    fetchSpotifyPlaylists()
      .then((pls) => {
        if (mounted) setSpotifyPlaylists(pls);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [spotifyStatus.connected]);

  // Listen for Spotify OAuth popup postMessage callback (validated origin)
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin || "";
      const isTrustedOrigin =
        origin === window.location.origin ||
        origin.endsWith(".run.app") ||
        origin.startsWith("http://localhost:") ||
        origin.startsWith("http://127.0.0.1:");
      if (!isTrustedOrigin || !event.data || typeof event.data !== "object") return;

      const payload = event.data as {
        type?: string;
        provider?: string;
        sessionToken?: string;
        message?: string;
      };
      if (payload.provider !== "spotify") return;

      if (payload.type === "OAUTH_AUTH_SUCCESS") {
        if (payload.sessionToken) {
          setSpotifySessionToken(payload.sessionToken);
        }
        setIsConnectingSpotify(false);
        void fetchSpotifyStatus()
          .then((status) => {
            setSpotifyStatus(status);
            if (status.connected) {
              setNotice({
                type: "success",
                text: `Connected Spotify as ${status.displayName || "Spotify Listener"}.`,
              });
              return fetchSpotifyPlaylists().then(setSpotifyPlaylists);
            }
          })
          .catch(() => {});
      } else if (payload.type === "OAUTH_AUTH_ERROR") {
        setIsConnectingSpotify(false);
        setNotice({
          type: "error",
          text: payload.message || "Spotify authorization was cancelled or failed.",
        });
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  // Firebase Auth listener (clears in-memory tokens when signed out or unauthorized)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      setAuthReady(true);
      if (!user || !isAuthorizedOwner(user)) {
        clearWorkspaceAccessToken();
        setSpotifySessionToken(null);
        setHasDriveToken(false);
        setSyncStatus("signed-out");
      } else {
        setHasDriveToken(Boolean(getWorkspaceAccessToken()));
      }
    });
    return unsub;
  }, []);

  // Firebase Cloud Sync subscriptions (strictly gated to verified private owner)
  useEffect(() => {
    if (!authReady || !cloudUser || !isOwner) return;
    let cancelled = false;
    setSyncStatus("syncing");

    let unsubTracks: (() => void) | null = null;
    let unsubPlaylists: (() => void) | null = null;
    let unsubStreams: (() => void) | null = null;
    let unsubFocusTasks: (() => void) | null = null;

    ensureCloudUserProfile(cloudUser, pomodoroDurations, completedSessions, streakStatsRef.current)
      .then((profile) => {
        if (cancelled) return;
        setPomodoroDurations(profile.durations);
        savePomodoroDurations(profile.durations);
        setCompletedSessions(profile.completedSessions);
        setStreakStats(profile.streakStats);
        saveFocusStreakStats(profile.streakStats);

        // Push any local-only tracks, saved streams & focus tasks up to Firestore once on sign-in
        const unsyncedLocals = tracksRef.current.filter((t) => !t.syncedToCloud).slice(0, 15);
        for (const localTrack of unsyncedLocals) {
          void syncTrackToCloud(cloudUser.uid, localTrack).catch(() => {});
        }
        const unsyncedStreams = savedStreamsRef.current.filter((s) => !s.syncedToCloud).slice(0, 20);
        for (const localStream of unsyncedStreams) {
          void syncStreamItemToCloud(cloudUser.uid, localStream).catch(() => {});
        }
        const unsyncedTasks = focusTasksRef.current.filter((t) => !t.syncedToCloud).slice(0, 30);
        for (const localTask of unsyncedTasks) {
          void syncFocusTaskToCloud(cloudUser.uid, localTask).catch(() => {});
        }

        unsubTracks = subscribeToCloudTracks(
          cloudUser.uid,
          (cloudTracks) => {
            if (cancelled) return;
            setTracks((prev) => {
              const byId = new Map<string, StudioTrack>();
              for (const local of prev) {
                byId.set(local.id, local);
              }
              for (const cloud of cloudTracks) {
                const local = byId.get(cloud.id);
                if (local) {
                  // Preserve local audio & cover blobs while merging cloud metadata
                  byId.set(cloud.id, {
                    ...cloud,
                    audioBlob: local.audioBlob,
                    coverArtDataUrl: local.coverArtDataUrl,
                    sceneThumbnailUrl: local.sceneThumbnailUrl,
                    syncedToCloud: true,
                  });
                } else {
                  byId.set(cloud.id, cloud);
                }
              }
              return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
            });
            setSyncStatus("synced");
          },
          () => {
            if (!cancelled) setSyncStatus("error");
          }
        );

        unsubPlaylists = subscribeToCloudPlaylists(
          cloudUser.uid,
          (cloudPlaylists) => {
            if (cancelled) return;
            setPlaylists((prev) => {
              const byId = new Map<string, StudyPlaylist>();
              for (const local of prev) byId.set(local.id, local);
              for (const cloud of cloudPlaylists) {
                byId.set(cloud.id, cloud);
                void savePlaylist(cloud).catch(() => {});
              }
              return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
            });
          },
          () => {
            if (!cancelled) setSyncStatus("error");
          }
        );

        unsubStreams = subscribeToCloudStreamItems(
          cloudUser.uid,
          (cloudStreams) => {
            if (cancelled) return;
            setSavedStreams((prev) => {
              const byId = new Map<string, StreamItem>();
              for (const local of prev) byId.set(local.id, local);
              for (const cloud of cloudStreams) {
                byId.set(cloud.id, cloud);
                void saveStreamItem(cloud).catch(() => {});
              }
              return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
            });
          },
          () => {
            if (!cancelled) setSyncStatus("error");
          }
        );

        unsubFocusTasks = subscribeToCloudFocusTasks(
          cloudUser.uid,
          (cloudTasks) => {
            if (cancelled) return;
            setFocusTasks((prev) => {
              const byId = new Map<string, FocusTask>();
              for (const local of prev) byId.set(local.id, local);
              for (const cloud of cloudTasks) {
                byId.set(cloud.id, cloud);
                void saveFocusTask(cloud).catch(() => {});
              }
              return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
            });
          },
          () => {
            if (!cancelled) setSyncStatus("error");
          }
        );
      })
      .catch(() => {
        if (!cancelled) setSyncStatus("error");
      });

    return () => {
      cancelled = true;
      unsubTracks?.();
      unsubPlaylists?.();
      unsubStreams?.();
      unsubFocusTasks?.();
    };
  }, [authReady, cloudUser?.uid, isOwner]);

  // Load audio source onto active deck when activeTrack changes (unless swapped via crossfade)
  useEffect(() => {
    setAbLoop({ pointA: null, pointB: null });
    const activeEl = studioAudio.getActiveAudioElement();
    const inactiveEl = studioAudio.getInactiveAudioElement();
    if (!activeEl) return;

    if (skipNextDeckLoadRef.current) {
      skipNextDeckLoadRef.current = false;
      if (activeTrack?.audioBlob) {
        studioAudio.computeWaveformPeaks(activeTrack.audioBlob, 88).then(setPeaks);
      }
      return;
    }

    if (inactiveEl) {
      inactiveEl.pause();
    }
    studioAudio.resetDecksToActive("A");

    if (deckUrlsRef.current.A) {
      URL.revokeObjectURL(deckUrlsRef.current.A);
      deckUrlsRef.current.A = null;
    }

    const deckA = deckARef.current;
    if (!deckA) return;

    if (!activeTrack || !activeTrack.audioBlob) {
      deckA.pause();
      deckA.removeAttribute("src");
      deckA.load();
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(activeTrack?.durationSeconds || 0);
      setPeaks([]);
      return;
    }

    const url = URL.createObjectURL(activeTrack.audioBlob);
    deckUrlsRef.current.A = url;
    deckA.src = url;
    deckA.loop = false; // Handled smoothly with trim bounds & crossfade
    studioAudio.applyDeckElementProps(deckA, mixer);

    const startAt = Math.max(0, activeTrack.trimStartSec || 0);
    deckA.currentTime = startAt;
    setCurrentTime(startAt);
    setDuration(activeTrack.durationSeconds || 0);

    // Hydrate saved mastering FX for this track if present
    if (activeTrack.masteringFx) {
      setMixer((prev) => ({ ...prev, fx: { ...DEFAULT_MASTERING_FX, ...activeTrack.masteringFx } }));
    }

    let cancelled = false;
    studioAudio.computeWaveformPeaks(activeTrack.audioBlob, 88).then((computed) => {
      if (!cancelled) setPeaks(computed);
    });

    return () => {
      cancelled = true;
    };
  }, [activeTrack?.id, Boolean(activeTrack?.audioBlob)]);

  // Live mixer & mastering FX application
  useEffect(() => {
    studioAudio.applyMixer(mixer, foleyEnabled);
    saveMixerDefaults(mixer);
  }, [mixer, foleyEnabled]);

  // Generation elapsed timer
  useEffect(() => {
    if (!isGenerating) {
      setGenerationElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setGenerationElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [isGenerating]);

  const startTrackPlaybackAt = useCallback(
    async (startSec?: number) => {
      const el = studioAudio.getActiveAudioElement();
      if (!el || !activeTrack?.audioBlob) return;
      streamPlayerRef.current?.stopAll();
      setActivePlaybackSource("amberreel");
      studioAudio.ensureContext();
      studioAudio.restoreMasterGain(mixer.isMuted);
      studioAudio.applyMixer(mixer, foleyEnabled);
      if (typeof startSec === "number") {
        el.currentTime = Math.max(0, startSec);
        setCurrentTime(el.currentTime);
      }
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    },
    [activeTrack, mixer, foleyEnabled]
  );

  const pauseTrackPlayback = useCallback(() => {
    deckARef.current?.pause();
    deckBRef.current?.pause();
    setIsPlaying(false);
  }, []);

  // Crossfade to next track in Study Radio OR seamless loop wraparound
  const triggerRadioNext = useCallback(async () => {
    if (crossfadeLockRef.current) return;
    const pl = playlists.find((p) => p.id === activePlaylistId);
    if (!pl) return;

    const playableIds = pl.trackIds.filter((id) => Boolean(tracks.find((t) => t.id === id)?.audioBlob));
    if (playableIds.length === 0) {
      setIsRadioRunning(false);
      return;
    }

    const currentIdx = activeTrackId ? playableIds.indexOf(activeTrackId) : -1;
    let nextId = playableIds[0];
    if (pl.shuffle && playableIds.length > 1) {
      const candidates = playableIds.filter((id) => id !== activeTrackId);
      nextId = candidates[Math.floor(Math.random() * candidates.length)];
    } else {
      nextId = playableIds[(currentIdx + 1) % playableIds.length];
    }

    const nextTrack = tracks.find((t) => t.id === nextId);
    if (!nextTrack?.audioBlob) return;

    crossfadeLockRef.current = true;
    setIsCrossfading(true);

    const nextDeckKey = studioAudio.getActiveDeckName() === "A" ? "B" : "A";
    if (deckUrlsRef.current[nextDeckKey]) {
      URL.revokeObjectURL(deckUrlsRef.current[nextDeckKey]!);
    }
    const nextUrl = URL.createObjectURL(nextTrack.audioBlob);
    deckUrlsRef.current[nextDeckKey] = nextUrl;

    skipNextDeckLoadRef.current = true;
    setActiveTrackId(nextTrack.id);
    setDuration(nextTrack.durationSeconds || 30);

    const fadeSec = Math.max(1.5, Math.min(8, pl.crossfadeSec || 4));
    await studioAudio.performCrossfade(nextUrl, fadeSec, nextTrack.trimStartSec || 0, mixer);
    setIsPlaying(true);

    window.setTimeout(() => {
      crossfadeLockRef.current = false;
      setIsCrossfading(false);
    }, Math.ceil(fadeSec * 1000) + 150);
  }, [playlists, activePlaylistId, tracks, activeTrackId, mixer]);

  const handleTimeUpdateForDeck = (deckName: "A" | "B", el: HTMLAudioElement) => {
    if (studioAudio.getActiveDeckName() !== deckName) return;
    const nowSec = el.currentTime;
    setCurrentTime(nowSec);

    if (!activeTrack?.audioBlob || !isPlaying || crossfadeLockRef.current) return;

    // Case 0: Active A-B Repeat Markers take priority over loop/radio wraparound
    const { pointA, pointB } = abLoopRef.current;
    if (pointA !== null && pointB !== null && pointB > pointA + 0.3) {
      if (nowSec >= pointB - 0.04) {
        el.currentTime = pointA;
        setCurrentTime(pointA);
      }
      return;
    }

    const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : activeTrack.durationSeconds || 30;
    const trimStart = Math.max(0, activeTrack.trimStartSec || 0);
    const trimEnd = activeTrack.trimEndSec > trimStart + 1 ? Math.min(total, activeTrack.trimEndSec) : total;

    // Case 1: Continuous Study Radio crossfade before end of current track
    if (isRadioRunning && activePlaylistId) {
      const pl = playlists.find((p) => p.id === activePlaylistId);
      const fadeSec = pl ? Math.min(pl.crossfadeSec, Math.max(1.5, (trimEnd - trimStart) / 3)) : 3.5;
      if (nowSec >= trimEnd - fadeSec) {
        void triggerRadioNext();
      }
      return;
    }

    // Case 2: Seamless Loop Trim with equal-power dual-deck edge crossfade
    if (mixer.isLooping) {
      const edgeFade = Math.min(activeTrack.loopCrossfadeSec || 0.35, (trimEnd - trimStart) / 3);
      if (edgeFade >= 0.15 && nowSec >= trimEnd - edgeFade) {
        crossfadeLockRef.current = true;
        const nextDeckKey = deckName === "A" ? "B" : "A";
        if (deckUrlsRef.current[nextDeckKey]) {
          URL.revokeObjectURL(deckUrlsRef.current[nextDeckKey]!);
        }
        const loopUrl = URL.createObjectURL(activeTrack.audioBlob);
        deckUrlsRef.current[nextDeckKey] = loopUrl;
        void studioAudio.performCrossfade(loopUrl, edgeFade, trimStart, mixer).then(() => {
          window.setTimeout(() => {
            crossfadeLockRef.current = false;
          }, Math.ceil(edgeFade * 1000) + 80);
        });
      } else if (nowSec >= trimEnd - 0.06) {
        el.currentTime = trimStart;
      }
    } else if (nowSec >= trimEnd) {
      el.pause();
      setIsPlaying(false);
    }
  };

  // Drift-free Pomodoro countdown synced to playback & cloud profile
  useEffect(() => {
    if (!pomodoroRunning) {
      pomodoroTargetEndRef.current = null;
      return;
    }
    if (!pomodoroTargetEndRef.current) {
      pomodoroTargetEndRef.current = Date.now() + secondsRemaining * 1000;
    }

    const intervalId = window.setInterval(() => {
      const target = pomodoroTargetEndRef.current;
      if (!target) return;
      const remaining = Math.max(0, Math.ceil((target - Date.now()) / 1000));
      setSecondsRemaining(remaining);

      if (remaining === 0) {
        window.clearInterval(intervalId);
        pomodoroTargetEndRef.current = null;
        setPomodoroRunning(false);
        studioAudio.playFocusChime();

        if (pomodoroPhase === "focus") {
          const today = getLocalDateStamp();
          const yesterday = getLocalDateStamp(new Date(Date.now() - 86400000));
          const prevStreaks = streakStatsRef.current;
          const nextCurrentStreak =
            prevStreaks.lastFocusDate === today
              ? Math.max(1, prevStreaks.currentStreakDays)
              : prevStreaks.lastFocusDate === yesterday
                ? prevStreaks.currentStreakDays + 1
                : 1;
          const nextStreaks: FocusStreakStats = {
            currentStreakDays: nextCurrentStreak,
            longestStreakDays: Math.max(prevStreaks.longestStreakDays, nextCurrentStreak),
            lastFocusDate: today,
            todayFocusDate: today,
            todayFocusMinutes:
              (prevStreaks.todayFocusDate === today ? prevStreaks.todayFocusMinutes : 0) +
              pomodoroDurations.focus,
            totalFocusMinutes: prevStreaks.totalFocusMinutes + pomodoroDurations.focus,
          };
          setStreakStats(nextStreaks);
          saveFocusStreakStats(nextStreaks);

          // Credit active focus task with +1 completed Pomodoro session
          const pinnedTask =
            focusTasksRef.current.find((t) => t.activeForSession && !t.completed) ??
            focusTasksRef.current.find((t) => !t.completed);
          if (pinnedTask) {
            const incremented: FocusTask = {
              ...pinnedTask,
              completedPomodoros: pinnedTask.completedPomodoros + 1,
              updatedAt: Date.now(),
              syncedToCloud: Boolean(cloudUser),
            };
            setFocusTasks((prev) => prev.map((t) => (t.id === incremented.id ? incremented : t)));
            void saveFocusTask(incremented).catch(() => {});
            if (cloudUser) {
              void syncFocusTaskToCloud(cloudUser.uid, incremented).catch(() => {});
            }
          }

          setCompletedSessions((prev) => {
            const nextCount = prev + 1;
            if (cloudUser) {
              void syncCloudProfileStats(
                cloudUser.uid,
                cloudUser.displayName || "AmberReel Creator",
                pomodoroDurations,
                nextCount,
                nextStreaks
              ).catch(() => {});
            }
            return nextCount;
          });
          if (syncWithAudio) {
            pauseTrackPlayback();
            streamPlayerRef.current?.pause();
          }
          setNotice({
            type: "success",
            text: `Focus block complete (${nextStreaks.currentStreakDays}-day streak · ${nextStreaks.todayFocusMinutes}m today). Playback paused for your breather.`,
          });
        } else {
          setNotice({
            type: "success",
            text: "Break complete. Ready for your next focus session.",
          });
        }
      }
    }, 250);

    return () => window.clearInterval(intervalId);
  }, [pomodoroRunning, pomodoroPhase, syncWithAudio, pauseTrackPlayback, cloudUser, pomodoroDurations]);

  // Auto-Fade Sleep Timer (ramps Web Audio master AND external streams smoothly to silence over final 6s)
  useEffect(() => {
    if (sleepMinutes === null) {
      sleepTargetEndRef.current = null;
      sleepFadeTriggeredRef.current = false;
      setSleepSecondsRemaining(null);
      return;
    }

    if (!sleepTargetEndRef.current) {
      sleepTargetEndRef.current = Date.now() + sleepMinutes * 60 * 1000;
      sleepFadeTriggeredRef.current = false;
      setSleepSecondsRemaining(sleepMinutes * 60);
    }

    const intervalId = window.setInterval(() => {
      const target = sleepTargetEndRef.current;
      if (!target) return;
      const remaining = Math.max(0, Math.ceil((target - Date.now()) / 1000));
      setSleepSecondsRemaining(remaining);

      if (remaining <= 6 && remaining > 0) {
        if (!sleepFadeTriggeredRef.current) {
          sleepFadeTriggeredRef.current = true;
          studioAudio.fadeMasterOut(remaining);
        }
        const scaledVol = Math.round((remaining / 6) * (mixer.isMuted ? 0 : mixer.musicVolume));
        streamPlayerRef.current?.setVolume(scaledVol);
      }

      if (remaining === 0) {
        window.clearInterval(intervalId);
        sleepTargetEndRef.current = null;
        sleepFadeTriggeredRef.current = false;
        setSleepMinutes(null);
        setSleepSecondsRemaining(null);
        setIsRadioRunning(false);
        pauseTrackPlayback();
        streamPlayerRef.current?.pause();
        setFoleyEnabled(false);
        studioAudio.restoreMasterGain(mixer.isMuted);
        streamPlayerRef.current?.setVolume(mixer.isMuted ? 0 : mixer.musicVolume);
        setNotice({
          type: "success",
          text: "Sleep fade completed. Music, streams, and ambient foley have gently faded out.",
        });
      }
    }, 300);

    return () => window.clearInterval(intervalId);
  }, [sleepMinutes, pauseTrackPlayback, mixer.isMuted, mixer.musicVolume]);

  // Debounced persist of Mastering FX & Loop Trim onto active track (local + cloud)
  const schedulePersistTrack = useCallback(
    (updatedTrack: StudioTrack) => {
      void saveTrack(updatedTrack).catch(() => {});
      if (!cloudUser) return;
      if (debouncedCloudSaveRef.current) {
        window.clearTimeout(debouncedCloudSaveRef.current);
      }
      debouncedCloudSaveRef.current = window.setTimeout(() => {
        setSyncStatus("syncing");
        void syncTrackToCloud(cloudUser.uid, updatedTrack)
          .then(() => setSyncStatus("synced"))
          .catch(() => setSyncStatus("error"));
      }, 1500);
    },
    [cloudUser]
  );

  // Composer handlers
  const handleSelectMood = (nextMoodId: string) => {
    setMoodId(nextMoodId);
    const preset = MOOD_PRESETS.find((m) => m.id === nextMoodId);
    if (preset) {
      setBpm(preset.defaultBpm);
      setInstruments(preset.defaultInstruments);
      setMixer((prev) => ({
        ...prev,
        rainLevel: preset.suggestedFoley.rain,
        vinylLevel: preset.suggestedFoley.vinyl,
        cafeLevel: preset.suggestedFoley.cafe,
        fireplaceLevel: preset.suggestedFoley.fireplace,
        nightWindLevel: preset.suggestedFoley.nightWind,
        softKeysLevel: preset.suggestedFoley.softKeys,
      }));
    }
  };

  const handleToggleInstrument = (instrumentId: string) => {
    setInstruments((prev) => {
      if (prev.includes(instrumentId)) {
        return prev.length > 1 ? prev.filter((id) => id !== instrumentId) : prev;
      }
      return [...prev, instrumentId];
    });
  };

  const handleSurpriseRecipe = () => {
    const candidates = MOOD_PRESETS.filter((m) => m.id !== moodId);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] ?? MOOD_PRESETS[0];
    const bpmJitter = Math.floor(Math.random() * 9) - 4;
    const nextBpm = Math.max(62, Math.min(116, chosen.defaultBpm + bpmJitter));

    const extraPool = INSTRUMENT_OPTIONS.filter((opt) => !chosen.defaultInstruments.includes(opt.id));
    const bonusInst = extraPool[Math.floor(Math.random() * extraPool.length)];
    const nextInstruments = bonusInst
      ? [...chosen.defaultInstruments.slice(0, 3), bonusInst.id]
      : [...chosen.defaultInstruments];

    setMoodId(chosen.id);
    setBpm(nextBpm);
    setInstruments(nextInstruments);
    setTitleHint("");
    setMixer((prev) => ({
      ...prev,
      rainLevel: chosen.suggestedFoley.rain,
      vinylLevel: chosen.suggestedFoley.vinyl,
      cafeLevel: chosen.suggestedFoley.cafe,
      fireplaceLevel: chosen.suggestedFoley.fireplace,
      nightWindLevel: chosen.suggestedFoley.nightWind,
      softKeysLevel: chosen.suggestedFoley.softKeys,
    }));
    setNotice({
      type: "success",
      text: `Loaded surprise recipe: ${chosen.label} at ${nextBpm} BPM.`,
    });
  };

  const handleLoadTrackRecipe = (track: StudioTrack) => {
    const matchedMood = MOOD_PRESETS.find((m) => m.id === track.moodId) ?? MOOD_PRESETS[0];
    const mappedInstIds = track.instruments
      .map((label) => {
        const lower = label.toLowerCase();
        return INSTRUMENT_OPTIONS.find(
          (opt) => opt.id === lower || opt.shortLabel.toLowerCase() === lower
        )?.id;
      })
      .filter((id): id is string => Boolean(id));

    setMoodId(matchedMood.id);
    setBpm(Math.max(60, Math.min(120, Math.round(track.bpm || matchedMood.defaultBpm))));
    setInstruments(mappedInstIds.length > 0 ? mappedInstIds : matchedMood.defaultInstruments);
    setLengthMode(track.lengthMode);
    setTitleHint(`${track.title} Remix`);

    if (track.savedFoley) {
      setMixer((prev) => ({
        ...prev,
        rainLevel: track.savedFoley!.rain,
        vinylLevel: track.savedFoley!.vinyl,
        cafeLevel: track.savedFoley!.cafe,
        fireplaceLevel: track.savedFoley!.fireplace,
        nightWindLevel: track.savedFoley!.nightWind,
        softKeysLevel: track.savedFoley!.softKeys,
      }));
    }

    setActiveView("studio");
    window.scrollTo({ top: 0, behavior: "smooth" });
    setNotice({
      type: "success",
      text: `Loaded "${track.title}" recipe (${track.bpm} BPM · ${matchedMood.label}) into Composer.`,
    });
  };

  const runSceneAnalysis = async (attachment: SceneImageAttachment) => {
    setIsAnalyzingScene(true);
    setNotice(null);
    try {
      const analysis = await analyzeScenePhoto(attachment.base64, attachment.mimeType);
      setMoodId(analysis.moodId);
      setBpm(analysis.bpm);
      setInstruments(analysis.instruments);
      setTitleHint(analysis.title);
      setSceneAttachment((prev) => (prev ? { ...prev, caption: analysis.sceneCaption } : prev));
      setMixer((prev) => ({
        ...prev,
        rainLevel: analysis.suggestedFoley.rain,
        vinylLevel: analysis.suggestedFoley.vinyl,
        cafeLevel: analysis.suggestedFoley.cafe,
        fireplaceLevel: analysis.suggestedFoley.fireplace,
        nightWindLevel: analysis.suggestedFoley.nightWind,
        softKeysLevel: analysis.suggestedFoley.softKeys,
      }));
      setNotice({
        type: "success",
        text: `Matched "${analysis.title}" (${analysis.bpm} BPM) from your scene photo.`,
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not analyze scene photo.",
      });
    } finally {
      setIsAnalyzingScene(false);
    }
  };

  const handleUploadSceneFile = async (file: File) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setNotice({ type: "error", text: "Please upload a JPEG, PNG, or WebP photograph." });
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setNotice({ type: "error", text: "Scene photo must be 8 MB or smaller." });
      return;
    }
    try {
      const attachment = await fileToSceneAttachment(file);
      setSceneAttachment(attachment);
      await runSceneAnalysis(attachment);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load image.",
      });
    }
  };

  const handleSelectCuratedScene = async (scene: CuratedScene) => {
    setMoodId(scene.moodId);
    setBpm(scene.bpm);
    setInstruments(scene.instruments);
    setTitleHint(scene.title);
    setMixer((prev) => ({
      ...prev,
      rainLevel: scene.foley.rain,
      vinylLevel: scene.foley.vinyl,
      cafeLevel: scene.foley.cafe,
      fireplaceLevel: scene.foley.fireplace,
      nightWindLevel: scene.foley.nightWind,
      softKeysLevel: scene.foley.softKeys,
    }));
    try {
      const attachment = await urlToSceneAttachment(scene.imageUrl, scene.title, scene.caption);
      setSceneAttachment(attachment);
      setNotice({
        type: "success",
        text: `Loaded "${scene.title}" scene (${scene.bpm} BPM) ready for Lyria scoring.`,
      });
    } catch {
      setNotice({ type: "error", text: "Could not load starter scene asset." });
    }
  };

  const probeAudioDuration = (blob: Blob, fallbackSec: number): Promise<number> =>
    new Promise((resolve) => {
      const probe = document.createElement("audio");
      const probeUrl = URL.createObjectURL(blob);
      probe.preload = "metadata";
      probe.onloadedmetadata = () => {
        const d = Number.isFinite(probe.duration) ? probe.duration : fallbackSec;
        URL.revokeObjectURL(probeUrl);
        resolve(d);
      };
      probe.onerror = () => {
        URL.revokeObjectURL(probeUrl);
        resolve(fallbackSec);
      };
      probe.src = probeUrl;
    });

  const handleGenerate = async () => {
    if (isGenerating) return;
    setIsGenerating(true);
    setIsRadioRunning(false);
    setNotice(null);

    const moodPreset = MOOD_PRESETS.find((m) => m.id === moodId) ?? MOOD_PRESETS[0];
    const instrumentPhrases = instruments
      .map((id) => INSTRUMENT_OPTIONS.find((opt) => opt.id === id)?.promptPhrase)
      .filter((v): v is string => Boolean(v));
    const instrumentLabels = instruments
      .map((id) => INSTRUMENT_OPTIONS.find((opt) => opt.id === id)?.shortLabel)
      .filter((v): v is string => Boolean(v));

    const baseTitle = titleHint.trim() || `${moodPreset.label} Tape`;
    const takeGroupId = variationCount > 1 ? crypto.randomUUID() : undefined;
    const takeLetters = ["A", "B", "C"];

    try {
      // Optional AI album cover generated once for the recipe / take group
      let generatedCoverUrl: string | undefined;
      if (autoGenerateCover) {
        setGenerationProgressLabel("Painting 1:1 album cover art...");
        try {
          const coverRes = await generateCoverArt({
            title: baseTitle,
            moodLabel: moodPreset.label,
            instruments: instrumentLabels,
            sceneCaption: sceneAttachment?.caption || customPrompt,
          });
          generatedCoverUrl = coverRes.coverDataUrl;
        } catch {
          // Proceed with music generation even if cover art fails
        }
      }

      const createdTakes: StudioTrack[] = [];

      for (let i = 0; i < variationCount; i++) {
        const takeNum = i + 1;
        setGenerationProgressLabel(
          variationCount > 1
            ? `Recording Take ${takeLetters[i]} (${takeNum} of ${variationCount})...`
            : `Recording ${lengthMode === "clip" ? "30s Loop" : "Full Track"}...`
        );

        const result = await generateStudioMusic({
          moodLabel: moodPreset.label,
          moodCue: moodPreset.promptCue,
          bpm,
          instruments: instrumentPhrases,
          lengthMode,
          customPrompt: [sceneAttachment?.caption, customPrompt].filter(Boolean).join(" "),
          titleHint: baseTitle,
          instrumentalOnly,
          variationIndex: variationCount > 1 ? takeNum : undefined,
          sceneImage: sceneAttachment
            ? { base64: sceneAttachment.base64, mimeType: sceneAttachment.mimeType }
            : null,
        });

        const audioBlob = dataUrlToBlob(result.audioDataUrl);
        const decodedDuration = await probeAudioDuration(audioBlob, lengthMode === "clip" ? 30 : 120);

        const newTrack: StudioTrack = {
          id: crypto.randomUUID(),
          title: result.title || baseTitle,
          createdAt: Date.now() + i,
          lengthMode,
          durationSeconds: decodedDuration,
          bpm,
          moodId: moodPreset.id,
          moodLabel: moodPreset.label,
          instruments: instrumentLabels,
          promptSummary: result.promptUsed,
          notesText: result.notesText,
          modelUsed: result.modelUsed,
          sceneThumbnailUrl: sceneAttachment?.dataUrl,
          coverArtDataUrl: generatedCoverUrl,
          audioBlob,
          mimeType: result.mimeType,
          isFavorite: false,
          takeGroupId,
          takeLabel: variationCount > 1 ? takeLetters[i] : undefined,
          licenseId: generateLicenseId(),
          trimStartSec: 0,
          trimEndSec: decodedDuration,
          loopCrossfadeSec: 0.35,
          masteringFx: { ...mixer.fx },
          savedFoley: {
            rain: mixer.rainLevel,
            vinyl: mixer.vinylLevel,
            cafe: mixer.cafeLevel,
            fireplace: mixer.fireplaceLevel,
            nightWind: mixer.nightWindLevel,
            softKeys: mixer.softKeysLevel,
          },
          syncedToCloud: Boolean(cloudUser),
        };

        await saveTrack(newTrack).catch(() => {});
        if (cloudUser) {
          void syncTrackToCloud(cloudUser.uid, newTrack).catch(() => {});
        }
        createdTakes.push(newTrack);
      }

      setTracks((prev) => [...createdTakes.reverse(), ...prev]);
      setActiveTrackId(createdTakes[0].id);
      setNotice({
        type: "success",
        text:
          createdTakes.length > 1
            ? `Recorded ${createdTakes.length} takes (A/${createdTakes.length === 2 ? "B" : "B/C"}) for "${baseTitle}". Switch takes on the deck to audition.`
            : `Mastered "${createdTakes[0].title}". Press Play Tape or shape with 3-band EQ & reverb.`,
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Music generation failed.",
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateCoverForTrack = async (track: StudioTrack) => {
    if (isGeneratingCover) return;
    setIsGeneratingCover(true);
    setNotice(null);
    try {
      const res = await generateCoverArt({
        title: track.title,
        moodLabel: track.moodLabel,
        instruments: track.instruments,
        sceneCaption: track.promptSummary.slice(0, 220),
      });
      const updated: StudioTrack = { ...track, coverArtDataUrl: res.coverDataUrl };
      setTracks((prev) => prev.map((t) => (t.id === track.id ? updated : t)));
      await saveTrack(updated).catch(() => {});
      setNotice({ type: "success", text: `Generated new album cover art for "${track.title}".` });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not generate album cover art.",
      });
    } finally {
      setIsGeneratingCover(false);
    }
  };

  const handleRerenderCloudTrack = async (cloudTrack: StudioTrack) => {
    if (isGenerating) return;
    setIsGenerating(true);
    setGenerationProgressLabel(`Re-rendering "${cloudTrack.title}"...`);
    setNotice(null);

    try {
      const moodPreset = MOOD_PRESETS.find((m) => m.id === cloudTrack.moodId) ?? MOOD_PRESETS[0];
      const result = await generateStudioMusic({
        moodLabel: cloudTrack.moodLabel,
        moodCue: moodPreset.promptCue,
        bpm: cloudTrack.bpm,
        instruments: cloudTrack.instruments,
        lengthMode: cloudTrack.lengthMode,
        customPrompt: cloudTrack.promptSummary,
        titleHint: cloudTrack.title,
        instrumentalOnly: true,
        sceneImage: null,
      });
      const audioBlob = dataUrlToBlob(result.audioDataUrl);
      const decodedDuration = await probeAudioDuration(audioBlob, cloudTrack.durationSeconds || 30);

      const hydrated: StudioTrack = {
        ...cloudTrack,
        audioBlob,
        mimeType: result.mimeType,
        durationSeconds: decodedDuration,
        trimEndSec:
          cloudTrack.trimEndSec > cloudTrack.trimStartSec + 1
            ? Math.min(decodedDuration, cloudTrack.trimEndSec)
            : decodedDuration,
      };
      await saveTrack(hydrated).catch(() => {});
      setTracks((prev) => prev.map((t) => (t.id === hydrated.id ? hydrated : t)));
      setActiveTrackId(hydrated.id);
      setNotice({ type: "success", text: `Audio cached locally for "${hydrated.title}".` });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not re-render cloud track.",
      });
    } finally {
      setIsGenerating(false);
    }
  };

  // Playback & Mastering handlers
  const handleTogglePlay = () => {
    if (!activeTrack?.audioBlob) return;
    if (isPlaying) {
      pauseTrackPlayback();
    } else {
      const el = studioAudio.getActiveAudioElement();
      const startAt =
        el && el.currentTime >= (activeTrack.trimStartSec || 0) && el.currentTime < (activeTrack.trimEndSec || duration)
          ? undefined
          : activeTrack.trimStartSec || 0;
      void startTrackPlaybackAt(startAt);
    }
  };

  const handleRestart = () => {
    if (!activeTrack?.audioBlob) return;
    void startTrackPlaybackAt(activeTrack.trimStartSec || 0);
  };

  const handleSeek = (fraction: number) => {
    const el = studioAudio.getActiveAudioElement();
    if (!el || !duration) return;
    const next = fraction * duration;
    el.currentTime = next;
    setCurrentTime(next);
  };

  // One-Tap Slowed + Reverb Macro & A-B Loop Repeat Markers
  const handleToggleSlowedReverb = () => {
    if (!slowedReverbActive) {
      preSlowedSnapshotRef.current = {
        playbackRate: mixer.playbackRate,
        preservePitch: mixer.preservePitch,
        fx: { ...mixer.fx },
      };
      const slowedFx: MasteringFxState = {
        ...mixer.fx,
        reverbSpace: "hall",
        reverbMix: 46,
        tapeWarmth: 44,
        eqLowDb: 2,
        eqHighDb: -1.5,
        eqPreset: "custom",
      };
      setMixer((prev) => ({
        ...prev,
        playbackRate: 0.85,
        preservePitch: false,
        fxBypassed: false,
        fx: slowedFx,
      }));
      setSlowedReverbActive(true);
    } else {
      const snap = preSlowedSnapshotRef.current;
      setMixer((prev) => ({
        ...prev,
        playbackRate: snap?.playbackRate ?? 1.0,
        preservePitch: snap?.preservePitch ?? true,
        fx: snap?.fx ? { ...snap.fx } : { ...DEFAULT_MASTERING_FX },
      }));
      preSlowedSnapshotRef.current = null;
      setSlowedReverbActive(false);
    }
  };

  const handleSetLoopPointA = () => {
    if (!activeTrack?.audioBlob || duration <= 0) return;
    const clamped = Math.max(0, Math.min(duration, currentTime));
    setAbLoop((prev) => ({
      pointA: clamped,
      pointB: prev.pointB !== null && prev.pointB > clamped + 0.35 ? prev.pointB : null,
    }));
  };

  const handleSetLoopPointB = () => {
    if (!activeTrack?.audioBlob || duration <= 0) return;
    const clamped = Math.max(0, Math.min(duration, currentTime));
    setAbLoop((prev) => {
      const baseA = prev.pointA !== null ? prev.pointA : Math.max(0, activeTrack.trimStartSec || 0);
      if (clamped <= baseA + 0.35) {
        setNotice({
          type: "error",
          text: "Point B needs to be at least 0.4s after Point A.",
        });
        return prev;
      }
      return { pointA: baseA, pointB: clamped };
    });
  };

  const handleClearABLoop = () => {
    setAbLoop({ pointA: null, pointB: null });
  };

  // Stream Hub & Unified Up Next Queue Handlers
  const handlePlayStream = useCallback(
    (item: StreamItem, fromQueueIndex?: number) => {
      pauseTrackPlayback();
      setIsRadioRunning(false);

      // Clicking the currently active stream toggles pause/resume
      if (
        fromQueueIndex === undefined &&
        activePlaybackSource === "stream" &&
        activeStream?.url === item.url &&
        activeStream?.externalId === item.externalId
      ) {
        streamPlayerRef.current?.togglePlay();
        return;
      }

      setActivePlaybackSource("stream");
      setActiveStream(item);
      setStreamCurrentTime(0);
      setStreamDuration(item.durationSeconds || 0);
      void streamPlayerRef.current?.playStream(item);

      if (typeof fromQueueIndex === "number") {
        setQueueIndex(fromQueueIndex);
      } else {
        const existingIdx = queueRef.current.findIndex(
          (entry) => entry.streamItem?.url === item.url && entry.streamItem?.externalId === item.externalId
        );
        if (existingIdx >= 0) {
          setQueueIndex(existingIdx);
        } else if (queueRef.current.length === 0) {
          const entry: QueueEntry = {
            id: crypto.randomUUID(),
            source: item.source,
            kind: item.kind,
            title: item.title,
            subtitle: item.subtitle,
            artworkUrl: item.artworkUrl,
            streamItem: item,
            durationSeconds: item.durationSeconds,
          };
          setQueue([entry]);
          setQueueIndex(0);
        }
      }
    },
    [pauseTrackPlayback, activePlaybackSource, activeStream]
  );

  const handleAddStreamToQueue = useCallback((item: StreamItem) => {
    const entry: QueueEntry = {
      id: crypto.randomUUID(),
      source: item.source,
      kind: item.kind,
      title: item.title,
      subtitle: item.subtitle,
      artworkUrl: item.artworkUrl,
      streamItem: item,
      durationSeconds: item.durationSeconds,
    };
    setQueue((prev) => [...prev, entry]);
    setNotice({ type: "success", text: `Added "${item.title}" to Up Next queue.` });
  }, []);

  const handleAddTrackToQueue = useCallback((track: StudioTrack) => {
    const entry: QueueEntry = {
      id: crypto.randomUUID(),
      source: "amberreel",
      kind: "track",
      title: track.title,
      subtitle: `${track.bpm} BPM · ${track.moodLabel}`,
      artworkUrl: track.coverArtDataUrl || track.sceneThumbnailUrl,
      trackId: track.id,
      durationSeconds: track.durationSeconds,
    };
    setQueue((prev) => [...prev, entry]);
    setNotice({ type: "success", text: `Added "${track.title}" to Up Next queue.` });
  }, []);

  const handleJumpToQueueIndex = useCallback(
    (idx: number) => {
      const entry = queueRef.current[idx];
      if (!entry) return;
      setQueueIndex(idx);
      if (entry.source === "amberreel" && entry.trackId) {
        const target = tracksRef.current.find((t) => t.id === entry.trackId);
        if (!target?.audioBlob) {
          setNotice({ type: "error", text: `"${entry.title}" needs local audio cached before playing.` });
          return;
        }
        streamPlayerRef.current?.stopAll();
        setActivePlaybackSource("amberreel");
        setIsRadioRunning(false);
        setActiveTrackId(target.id);
        window.setTimeout(() => {
          void startTrackPlaybackAt(target.trimStartSec || 0);
        }, 120);
      } else if (entry.streamItem) {
        handlePlayStream(entry.streamItem, idx);
      }
    },
    [handlePlayStream, startTrackPlaybackAt]
  );

  const handleQueueNext = useCallback(() => {
    const list = queueRef.current;
    if (list.length === 0) return;
    const nextIdx = (queueIndexRef.current + 1) % list.length;
    handleJumpToQueueIndex(nextIdx);
  }, [handleJumpToQueueIndex]);

  const handleQueuePrev = useCallback(() => {
    const list = queueRef.current;
    if (list.length === 0) return;
    const cur = queueIndexRef.current;
    const prevIdx = cur <= 0 ? list.length - 1 : cur - 1;
    handleJumpToQueueIndex(prevIdx);
  }, [handleJumpToQueueIndex]);

  const handleMoveQueueItem = useCallback((index: number, direction: -1 | 1) => {
    setQueue((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
    setQueueIndex((cur) => {
      if (cur === index) return index + direction;
      if (cur === index + direction) return index;
      return cur;
    });
  }, []);

  const handleRemoveQueueItem = useCallback((id: string) => {
    const removedIdx = queueRef.current.findIndex((e) => e.id === id);
    setQueue((prev) => prev.filter((e) => e.id !== id));
    setQueueIndex((cur) => {
      if (removedIdx < 0) return cur;
      if (cur === removedIdx) return -1;
      if (cur > removedIdx) return cur - 1;
      return cur;
    });
  }, []);

  const handleShuffleQueue = useCallback(() => {
    setQueue((prev) => {
      if (prev.length < 2) return prev;
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    setQueueIndex(0);
    setNotice({ type: "success", text: "Shuffled Up Next queue." });
  }, []);

  const handleClearQueue = useCallback(() => {
    setQueue([]);
    setQueueIndex(-1);
  }, []);

  const handleImportLocalVideo = useCallback(
    (file: File) => {
      const lowerName = file.name.toLowerCase();
      const isSupportedVideo =
        file.type.startsWith("video/") ||
        /\.(mp4|webm|ogv|ogg|m4v|mov)$/.test(lowerName);
      if (!isSupportedVideo) {
        setNotice({
          type: "error",
          text: "Please select an MP4, WebM, OGG, or MOV video file.",
        });
        return;
      }

      if (localVideoObjectUrlRef.current) {
        URL.revokeObjectURL(localVideoObjectUrlRef.current);
      }
      const objectUrl = URL.createObjectURL(file);
      localVideoObjectUrlRef.current = objectUrl;

      const cleanTitle = file.name.replace(/\.[^.]+$/, "").trim() || "Local Studio Video";
      const now = Date.now();
      const localItem: StreamItem = {
        id: `local_vid_${crypto.randomUUID()}`,
        source: "video",
        kind: "video",
        title: cleanTitle,
        subtitle: "Local Device Video · Analog EQ & VU",
        url: objectUrl,
        externalId: cleanTitle,
        artworkUrl: "",
        durationSeconds: 0,
        isFavorite: false,
        isLocalFile: true,
        createdAt: now,
        updatedAt: now,
      };

      setActiveView("stream");
      handlePlayStream(localItem);
      window.scrollTo({ top: 0, behavior: "smooth" });
      setNotice({
        type: "success",
        text: `Playing local video "${cleanTitle}" through AmberReel's analog EQ and VU meters.`,
      });
    },
    [handlePlayStream]
  );

  const handleSaveStream = useCallback(
    (item: StreamItem) => {
      if (item.isLocalFile || !item.url.startsWith("https://")) {
        setNotice({
          type: "error",
          text: "Local device video files play directly from your device and cannot be cloud-bookmarked. Public HTTPS video links can be saved & synced.",
        });
        return;
      }
      const already = savedStreamsRef.current.find((s) => s.url === item.url);
      if (already) {
        setNotice({ type: "success", text: `"${item.title}" is already in your Saved Streams.` });
        return;
      }
      const now = Date.now();
      const record: StreamItem = {
        ...item,
        id: item.id || crypto.randomUUID(),
        createdAt: item.createdAt || now,
        updatedAt: now,
        syncedToCloud: Boolean(cloudUser),
      };
      setSavedStreams((prev) => [record, ...prev]);
      void saveStreamItem(record).catch(() => {});
      if (cloudUser) {
        void syncStreamItemToCloud(cloudUser.uid, record).catch(() => {});
      }
      setNotice({
        type: "success",
        text: cloudUser
          ? `Saved "${record.title}" to your Firebase cloud stream library.`
          : `Saved "${record.title}" locally. Sign in with Google to sync across devices.`,
      });
    },
    [cloudUser]
  );

  const handleDeleteSavedStream = useCallback(
    (id: string) => {
      setSavedStreams((prev) => prev.filter((s) => s.id !== id));
      void deleteStreamItem(id).catch(() => {});
      if (cloudUser) {
        void deleteStreamItemFromCloud(cloudUser.uid, id).catch(() => {});
      }
    },
    [cloudUser]
  );

  const handleConnectSpotify = async () => {
    if (isConnectingSpotify) return;
    setIsConnectingSpotify(true);
    setNotice(null);
    try {
      const { url } = await fetchSpotifyAuthUrl();
      const popup = window.open(url, "spotify_oauth", "width=600,height=720");
      if (!popup) {
        setIsConnectingSpotify(false);
        setNotice({
          type: "error",
          text: "Popup was blocked by your browser. Please allow popups for this site to connect Spotify.",
        });
      }
    } catch (err) {
      setIsConnectingSpotify(false);
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not start Spotify OAuth sign-in.",
      });
    }
  };

  const handleDisconnectSpotify = async () => {
    try {
      await disconnectSpotifyAccount();
    } catch {
      // Clear local state regardless
    }
    setSpotifySessionToken(null);
    setSpotifyPlaylists([]);
    setSpotifyStatus((prev) => ({ ...prev, connected: false, displayName: undefined, product: undefined }));
    if (activeStream?.source === "spotify") {
      streamPlayerRef.current?.stopAll();
    }
    setNotice({ type: "success", text: "Disconnected Spotify account." });
  };

  const handleUnifiedTogglePlay = () => {
    if (activePlaybackSource === "stream" && activeStream) {
      streamPlayerRef.current?.togglePlay();
      return;
    }
    handleTogglePlay();
  };

  const handleUnifiedSeek = (fraction: number) => {
    if (activePlaybackSource === "stream" && activeStream) {
      if (streamDuration > 0) {
        streamPlayerRef.current?.seekTo(fraction * streamDuration);
      }
      return;
    }
    handleSeek(fraction);
  };

  const handleChangeFx = (patch: Partial<MasteringFxState>) => {
    const nextFx: MasteringFxState = { ...mixer.fx, ...patch };
    setMixer((prev) => ({ ...prev, fx: nextFx }));
    if (activeTrack) {
      const updated: StudioTrack = { ...activeTrack, masteringFx: nextFx, updatedAt: Date.now() };
      setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      schedulePersistTrack(updated);
    }
  };

  const handleUpdateTrim = (trimStartSec: number, trimEndSec: number, loopCrossfadeSec: number) => {
    if (!activeTrack) return;
    const updated: StudioTrack = {
      ...activeTrack,
      trimStartSec,
      trimEndSec,
      loopCrossfadeSec,
      updatedAt: Date.now(),
    };
    setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    schedulePersistTrack(updated);
  };

  const handleSelectTrackFromLibrary = (track: StudioTrack) => {
    setIsRadioRunning(false);
    if (track.id === activeTrackId) {
      handleTogglePlay();
      return;
    }
    setActiveTrackId(track.id);
    setActiveView("studio");
    if (track.audioBlob) {
      window.setTimeout(() => {
        void startTrackPlaybackAt(track.trimStartSec || 0);
      }, 120);
    }
  };

  const handleSelectTake = (trackId: string) => {
    if (trackId === activeTrackId) return;
    const wasPlaying = isPlaying;
    setActiveTrackId(trackId);
    if (wasPlaying) {
      window.setTimeout(() => {
        void startTrackPlaybackAt(0);
      }, 120);
    }
  };

  const handleToggleFavorite = (id: string) => {
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const updated: StudioTrack = { ...t, isFavorite: !t.isFavorite, updatedAt: Date.now() };
        void saveTrack(updated).catch(() => {});
        if (cloudUser) void syncTrackToCloud(cloudUser.uid, updated).catch(() => {});
        return updated;
      })
    );
  };

  const handleRenameTrack = (id: string, title: string) => {
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const updated: StudioTrack = { ...t, title, updatedAt: Date.now() };
        void saveTrack(updated).catch(() => {});
        if (cloudUser) void syncTrackToCloud(cloudUser.uid, updated).catch(() => {});
        return updated;
      })
    );
  };

  const handleDeleteTrack = (id: string) => {
    void deleteTrack(id).catch(() => {});
    if (cloudUser) void deleteTrackFromCloud(cloudUser.uid, id).catch(() => {});
    setTracks((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (activeTrackId === id) {
        setActiveTrackId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  // Playlists & Study Radio handlers
  const handleCreatePlaylist = (name: string) => {
    const now = Date.now();
    const pl: StudyPlaylist = {
      id: crypto.randomUUID(),
      name,
      trackIds: activeTrack?.audioBlob ? [activeTrack.id] : [],
      crossfadeSec: 4,
      shuffle: false,
      createdAt: now,
      updatedAt: now,
    };
    setPlaylists((prev) => [pl, ...prev]);
    void savePlaylist(pl).catch(() => {});
    if (cloudUser) void syncPlaylistToCloud(cloudUser.uid, pl).catch(() => {});
    setNotice({ type: "success", text: `Created Study Radio playlist "${name}".` });
  };

  const handleUpdatePlaylist = (updated: StudyPlaylist) => {
    setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    void savePlaylist(updated).catch(() => {});
    if (cloudUser) void syncPlaylistToCloud(cloudUser.uid, updated).catch(() => {});
  };

  const handleDeletePlaylist = (id: string) => {
    if (activePlaylistId === id) {
      setIsRadioRunning(false);
      setActivePlaylistId(null);
    }
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    void deletePlaylist(id).catch(() => {});
    if (cloudUser) void deletePlaylistFromCloud(cloudUser.uid, id).catch(() => {});
  };

  const handleStartStopRadio = (playlistId: string) => {
    if (isRadioRunning && activePlaylistId === playlistId) {
      setIsRadioRunning(false);
      pauseTrackPlayback();
      return;
    }
    const pl = playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const firstPlayable = pl.trackIds
      .map((id) => tracks.find((t) => t.id === id))
      .find((t): t is StudioTrack => Boolean(t?.audioBlob));
    if (!firstPlayable) {
      setNotice({
        type: "error",
        text: "Add at least one locally cached track to start Study Radio playback.",
      });
      return;
    }
    setActivePlaylistId(playlistId);
    setIsRadioRunning(true);
    setActiveTrackId(firstPlayable.id);
    window.setTimeout(() => {
      void startTrackPlaybackAt(firstPlayable.trimStartSec || 0);
    }, 120);
  };

  // Export handlers
  const handleExportMp3 = (track: StudioTrack) => {
    if (!track.audioBlob) return;
    const ext = track.mimeType.includes("wav") ? "wav" : "mp3";
    triggerDownload(track.audioBlob, `${sanitizeFilename(track.title)}-master.${ext}`);
    setNotice({ type: "success", text: `Downloaded "${track.title}" royalty-free master.` });
  };

  const handleExportMixedWav = async (track: StudioTrack) => {
    if (!track.audioBlob || isExportingWav) return;
    setIsExportingWav(true);
    try {
      const wavBlob = await studioAudio.renderMixedWav(
        track.audioBlob,
        {
          ...mixer,
          rainLevel: foleyEnabled ? mixer.rainLevel : 0,
          vinylLevel: foleyEnabled ? mixer.vinylLevel : 0,
          cafeLevel: foleyEnabled ? mixer.cafeLevel : 0,
          fireplaceLevel: foleyEnabled ? mixer.fireplaceLevel : 0,
          nightWindLevel: foleyEnabled ? mixer.nightWindLevel : 0,
          softKeysLevel: foleyEnabled ? mixer.softKeysLevel : 0,
          pinkNoiseLevel: foleyEnabled ? mixer.pinkNoiseLevel || 0 : 0,
          brownNoiseLevel: foleyEnabled ? mixer.brownNoiseLevel || 0 : 0,
          whiteNoiseLevel: foleyEnabled ? mixer.whiteNoiseLevel || 0 : 0,
        },
        {
          trimStartSec: track.trimStartSec || 0,
          trimEndSec: track.trimEndSec > track.trimStartSec ? track.trimEndSec : track.durationSeconds || 30,
          loopCrossfadeSec: track.loopCrossfadeSec || 0.35,
        }
      );
      triggerDownload(wavBlob, `${sanitizeFilename(track.title)}-mastered-loop.wav`);
      setNotice({
        type: "success",
        text: `Exported mastered stereo WAV for "${track.title}".`,
      });
    } catch {
      setNotice({ type: "error", text: "Could not render WAV mixdown for this audio file." });
    } finally {
      setIsExportingWav(false);
    }
  };

  const handleImportLocalAudio = async (file: File) => {
    const durationSec = await probeAudioDuration(file, 30);
    const cleanName = file.name.replace(/\.[^.]+$/, "");
    const importedTrack: StudioTrack = {
      id: crypto.randomUUID(),
      title: cleanName || "Imported Tape",
      createdAt: Date.now(),
      lengthMode: durationSec <= 40 ? "clip" : "pro",
      durationSeconds: durationSec,
      bpm,
      moodId,
      moodLabel: "Imported Master",
      instruments: ["Local Audio"],
      promptSummary: "Imported into AmberReel studio deck.",
      notesText: "",
      modelUsed: "local-import",
      audioBlob: file,
      mimeType: file.type || "audio/mpeg",
      isFavorite: false,
      licenseId: generateLicenseId(),
      trimStartSec: 0,
      trimEndSec: durationSec,
      loopCrossfadeSec: 0.35,
      masteringFx: { ...mixer.fx },
      syncedToCloud: Boolean(cloudUser),
    };

    await saveTrack(importedTrack).catch(() => {});
    if (cloudUser) void syncTrackToCloud(cloudUser.uid, importedTrack).catch(() => {});
    setTracks((prev) => [importedTrack, ...prev]);
    setActiveTrackId(importedTrack.id);
    setActiveView("studio");
    setNotice({ type: "success", text: `Loaded "${importedTrack.title}" onto the analog deck.` });
  };

  const handleSaveMicMemo = async (blob: Blob, title: string, fallbackDurationSec: number) => {
    const durationSec = await probeAudioDuration(blob, Math.max(1, fallbackDurationSec));
    const memoTrack: StudioTrack = {
      id: crypto.randomUUID(),
      title,
      createdAt: Date.now(),
      lengthMode: durationSec <= 40 ? "clip" : "pro",
      durationSeconds: durationSec,
      bpm,
      moodId,
      moodLabel: "Mic Memo",
      instruments: ["Microphone"],
      promptSummary: "Recorded live with AmberReel Microphone Memo Recorder.",
      notesText: "",
      modelUsed: "mic-memo-recorder",
      audioBlob: blob,
      mimeType: blob.type || "audio/webm",
      isFavorite: false,
      licenseId: generateLicenseId(),
      trimStartSec: 0,
      trimEndSec: durationSec,
      loopCrossfadeSec: 0.25,
      masteringFx: { ...mixer.fx },
      syncedToCloud: Boolean(cloudUser),
    };

    await saveTrack(memoTrack).catch(() => {});
    if (cloudUser) void syncTrackToCloud(cloudUser.uid, memoTrack).catch(() => {});
    setTracks((prev) => [memoTrack, ...prev]);
    setActiveTrackId(memoTrack.id);
    setNotice({
      type: "success",
      text: `Saved mic memo "${title}" to your library and loaded it onto the tape deck.`,
    });
  };

  // Focus Tasks, Visualizer & Custom Wallpaper handlers
  const handleAddFocusTask = (title: string) => {
    const now = Date.now();
    const hasActiveUncompleted = focusTasks.some((t) => t.activeForSession && !t.completed);
    const task: FocusTask = {
      id: crypto.randomUUID(),
      title,
      completed: false,
      activeForSession: !hasActiveUncompleted,
      completedPomodoros: 0,
      createdAt: now,
      updatedAt: now,
      syncedToCloud: Boolean(cloudUser),
    };
    setFocusTasks((prev) => [task, ...prev]);
    void saveFocusTask(task).catch(() => {});
    if (cloudUser) void syncFocusTaskToCloud(cloudUser.uid, task).catch(() => {});
  };

  const handleToggleFocusTask = (id: string) => {
    setFocusTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const updated: FocusTask = {
          ...t,
          completed: !t.completed,
          updatedAt: Date.now(),
          syncedToCloud: Boolean(cloudUser),
        };
        void saveFocusTask(updated).catch(() => {});
        if (cloudUser) void syncFocusTaskToCloud(cloudUser.uid, updated).catch(() => {});
        return updated;
      })
    );
  };

  const handleSetActiveFocusTask = (id: string) => {
    const now = Date.now();
    setFocusTasks((prev) =>
      prev.map((t) => {
        const shouldBeActive = t.id === id && !t.completed;
        if (t.activeForSession === shouldBeActive) return t;
        const updated: FocusTask = {
          ...t,
          activeForSession: shouldBeActive,
          updatedAt: now,
          syncedToCloud: Boolean(cloudUser),
        };
        void saveFocusTask(updated).catch(() => {});
        if (cloudUser) void syncFocusTaskToCloud(cloudUser.uid, updated).catch(() => {});
        return updated;
      })
    );
  };

  const handleDeleteFocusTask = (id: string) => {
    setFocusTasks((prev) => prev.filter((t) => t.id !== id));
    void deleteFocusTask(id).catch(() => {});
    if (cloudUser) void deleteFocusTaskFromCloud(cloudUser.uid, id).catch(() => {});
  };

  const handleClearCompletedFocusTasks = () => {
    const completedIds = focusTasks.filter((t) => t.completed).map((t) => t.id);
    setFocusTasks((prev) => prev.filter((t) => !t.completed));
    for (const id of completedIds) {
      void deleteFocusTask(id).catch(() => {});
      if (cloudUser) void deleteFocusTaskFromCloud(cloudUser.uid, id).catch(() => {});
    }
  };

  const handleChangeVisualizerMode = (mode: VisualizerMode) => {
    setVisualizerMode(mode);
    saveVisualizerMode(mode);
  };

  const handleSelectWallpaper = (id: string) => {
    setSelectedWallpaperId(id);
    saveSelectedWallpaperId(id);
  };

  const handleUploadWallpaper = async (file: File) => {
    const isImage = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
    const isVideo = ["video/mp4", "video/webm"].includes(file.type);
    if (!isImage && !isVideo) {
      setNotice({
        type: "error",
        text: "Please upload a JPEG/PNG/WebP image or an MP4/WebM looping video.",
      });
      return;
    }
    if (file.size > 40 * 1024 * 1024) {
      setNotice({ type: "error", text: "Custom focus wallpaper must be 40 MB or smaller." });
      return;
    }

    const record: CustomWallpaperRecord = {
      id: `wp_${crypto.randomUUID()}`,
      name: file.name.replace(/\.[^.]+$/, "").slice(0, 48) || "Custom Scene",
      kind: isVideo ? "video" : "image",
      mimeType: file.type,
      blob: file,
      createdAt: Date.now(),
    };
    await saveCustomWallpaper(record).catch(() => {});
    const objectUrl = URL.createObjectURL(file);
    wallpaperUrlsRef.current.set(record.id, objectUrl);
    const option: FocusWallpaperOption = {
      id: record.id,
      label: record.name,
      kind: isVideo ? "custom-video" : "custom-image",
      src: objectUrl,
    };
    setCustomWallpaperOptions((prev) => [option, ...prev]);
    handleSelectWallpaper(record.id);
    setNotice({
      type: "success",
      text: `Saved custom Focus Mode wallpaper "${record.name}" locally on this device.`,
    });
  };

  const handleDeleteCustomWallpaper = (id: string) => {
    const existingUrl = wallpaperUrlsRef.current.get(id);
    if (existingUrl) {
      URL.revokeObjectURL(existingUrl);
      wallpaperUrlsRef.current.delete(id);
    }
    void deleteCustomWallpaper(id).catch(() => {});
    setCustomWallpaperOptions((prev) => prev.filter((wp) => wp.id !== id));
    if (selectedWallpaperId === id) {
      handleSelectWallpaper("auto");
    }
  };

  // Cloud Sign-in / Sign-out & Google Picker Workspace Token Helper
  const obtainWorkspaceToken = async (): Promise<string | null> => {
    const existing = getWorkspaceAccessToken();
    if (existing) {
      setHasDriveToken(true);
      return existing;
    }
    setIsSigningIn(true);
    try {
      const { accessToken } = await signInWithGoogle();
      setHasDriveToken(Boolean(accessToken));
      return accessToken;
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignIn = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    setNotice(null);
    try {
      const { user, accessToken } = await signInWithGoogle();
      if (!isAuthorizedOwner(user)) {
        clearWorkspaceAccessToken();
        setHasDriveToken(false);
        setNotice({
          type: "error",
          text: `${user.email || "This account"} is not authorized to access this private studio.`,
        });
        return;
      }
      setHasDriveToken(Boolean(accessToken));
      setNotice({
        type: "success",
        text: `Unlocked private studio as ${user.displayName || user.email}. Cloud library and Google Picker are ready.`,
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Google Sign-In was cancelled or blocked.",
      });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    pauseTrackPlayback();
    streamPlayerRef.current?.stopAll();
    setFoleyEnabled(false);
    setIsRadioRunning(false);
    setSpotifySessionToken(null);
    setTracks([]);
    setPlaylists([]);
    setSavedStreams([]);
    setFocusTasks([]);
    wallpaperUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    wallpaperUrlsRef.current.clear();
    setCustomWallpaperOptions([]);
    setAbLoop({ pointA: null, pointB: null });
    setSlowedReverbActive(false);
    preSlowedSnapshotRef.current = null;
    setActiveTrackId(null);
    setActiveStream(null);
    setQueue([]);
    setQueueIndex(-1);
    await signOutAccount();
    setHasDriveToken(false);
    setNotice(null);
  };

  const handlePickDriveScene = async () => {
    if (isPickingDriveScene) return;
    setNotice(null);
    try {
      const token = await obtainWorkspaceToken();
      if (!token) {
        setNotice({ type: "error", text: "Sign in with Google and grant Drive access to open Google Picker." });
        return;
      }
      setIsPickingDriveScene(true);
      const picked = await openGooglePicker(token, "image");
      if (!picked) return;

      const file = await downloadDriveFileAsLocalFile(picked, token);
      await handleUploadSceneFile(file);
    } catch (err) {
      if (typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "TOKEN_EXPIRED") {
        clearWorkspaceAccessToken();
        setHasDriveToken(false);
      }
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not load scene photo from Google Drive.",
      });
    } finally {
      setIsPickingDriveScene(false);
    }
  };

  const handlePickDriveAudio = async () => {
    if (isPickingDriveAudio) return;
    setNotice(null);
    try {
      const token = await obtainWorkspaceToken();
      if (!token) {
        setNotice({ type: "error", text: "Sign in with Google and grant Drive access to import from Google Picker." });
        return;
      }
      setIsPickingDriveAudio(true);
      const picked = await openGooglePicker(token, "audio");
      if (!picked) return;

      const file = await downloadDriveFileAsLocalFile(picked, token);
      await handleImportLocalAudio(file);
    } catch (err) {
      if (typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "TOKEN_EXPIRED") {
        clearWorkspaceAccessToken();
        setHasDriveToken(false);
      }
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not import audio from Google Drive.",
      });
    } finally {
      setIsPickingDriveAudio(false);
    }
  };

  const handleSaveToGoogleDrive = async (track: StudioTrack, format: "mp3" | "wav") => {
    if (!track.audioBlob || isSavingToDrive) return;
    setIsSavingToDrive(true);
    setNotice(null);
    try {
      const token = await obtainWorkspaceToken();
      if (!token) {
        setNotice({ type: "error", text: "Sign in with Google to save masters to Google Drive." });
        return;
      }

      let uploadBlob: Blob = track.audioBlob;
      let mimeType = track.mimeType || "audio/mpeg";
      let filename = `${sanitizeFilename(track.title)}-master.${mimeType.includes("wav") ? "wav" : "mp3"}`;

      if (format === "wav") {
        uploadBlob = await studioAudio.renderMixedWav(
          track.audioBlob,
          {
            ...mixer,
            rainLevel: foleyEnabled ? mixer.rainLevel : 0,
            vinylLevel: foleyEnabled ? mixer.vinylLevel : 0,
            cafeLevel: foleyEnabled ? mixer.cafeLevel : 0,
            fireplaceLevel: foleyEnabled ? mixer.fireplaceLevel : 0,
            nightWindLevel: foleyEnabled ? mixer.nightWindLevel : 0,
            softKeysLevel: foleyEnabled ? mixer.softKeysLevel : 0,
            pinkNoiseLevel: foleyEnabled ? mixer.pinkNoiseLevel || 0 : 0,
            brownNoiseLevel: foleyEnabled ? mixer.brownNoiseLevel || 0 : 0,
            whiteNoiseLevel: foleyEnabled ? mixer.whiteNoiseLevel || 0 : 0,
          },
          {
            trimStartSec: track.trimStartSec || 0,
            trimEndSec: track.trimEndSec > track.trimStartSec ? track.trimEndSec : track.durationSeconds || 30,
            loopCrossfadeSec: track.loopCrossfadeSec || 0.35,
          }
        );
        mimeType = "audio/wav";
        filename = `${sanitizeFilename(track.title)}-mastered-loop.wav`;
      }

      const saved = await uploadBlobToGoogleDrive(uploadBlob, filename, mimeType, token);
      setNotice({
        type: "success",
        text: `Saved "${saved.name}" to your Google Drive.`,
      });
    } catch (err) {
      if (typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "TOKEN_EXPIRED") {
        clearWorkspaceAccessToken();
        setHasDriveToken(false);
      }
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not upload track to Google Drive.",
      });
    } finally {
      setIsSavingToDrive(false);
    }
  };

  // Pomodoro & Fullscreen Focus handlers
  const handleSelectPomodoroPhase = (nextPhase: PomodoroPhase) => {
    setPomodoroRunning(false);
    pomodoroTargetEndRef.current = null;
    setPomodoroPhase(nextPhase);
    setSecondsRemaining(pomodoroDurations[nextPhase] * 60);
  };

  const handleTogglePomodoroRun = () => {
    if (pomodoroRunning) {
      setPomodoroRunning(false);
      pomodoroTargetEndRef.current = null;
      return;
    }
    const startSeconds = secondsRemaining === 0 ? pomodoroDurations[pomodoroPhase] * 60 : secondsRemaining;
    setSecondsRemaining(startSeconds);
    pomodoroTargetEndRef.current = Date.now() + startSeconds * 1000;
    setPomodoroRunning(true);

    if (syncWithAudio && pomodoroPhase === "focus") {
      if (activePlaybackSource === "stream" && activeStream && !isStreamPlaying) {
        streamPlayerRef.current?.resume();
      } else if (activeTrack?.audioBlob && !isPlaying) {
        void startTrackPlaybackAt(activeTrack.trimStartSec || 0);
      } else if (!activeTrack?.audioBlob && !activeStream && !foleyEnabled) {
        studioAudio.ensureContext();
        setFoleyEnabled(true);
      }
    }
  };

  const handleResetPomodoro = () => {
    setPomodoroRunning(false);
    pomodoroTargetEndRef.current = null;
    setSecondsRemaining(pomodoroDurations[pomodoroPhase] * 60);
  };

  const handleUpdatePomodoroDuration = (phase: PomodoroPhase, minutes: number) => {
    const next = { ...pomodoroDurations, [phase]: minutes };
    setPomodoroDurations(next);
    savePomodoroDurations(next);
    if (phase === pomodoroPhase && !pomodoroRunning) {
      setSecondsRemaining(minutes * 60);
    }
    if (cloudUser) {
      void syncCloudProfileStats(
        cloudUser.uid,
        cloudUser.displayName || "AmberReel Creator",
        next,
        completedSessions,
        streakStatsRef.current
      ).catch(() => {});
    }
  };

  const handleSetSleepMinutes = (minutes: number | null) => {
    sleepTargetEndRef.current = minutes !== null ? Date.now() + minutes * 60 * 1000 : null;
    sleepFadeTriggeredRef.current = false;
    setSleepMinutes(minutes);
    setSleepSecondsRemaining(minutes !== null ? minutes * 60 : null);
    if (minutes === null) {
      studioAudio.restoreMasterGain(mixer.isMuted);
      streamPlayerRef.current?.setVolume(mixer.isMuted ? 0 : mixer.musicVolume);
    }
  };

  const handleEnterFullscreen = () => {
    setFullscreenFocusOpen(true);
    if (document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {
        // Graceful fixed-overlay fallback in restricted iframes
      });
    }
  };

  const handleExitFullscreen = () => {
    setFullscreenFocusOpen(false);
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  // Global Studio Keyboard Shortcuts (Space, M, L, B, F, Left/Right seek)
  useEffect(() => {
    if (!isOwner) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (exportModalOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === "Space") {
        if (activePlaybackSource === "stream" && activeStream) {
          e.preventDefault();
          handleUnifiedTogglePlay();
          return;
        }
        if (!activeTrack?.audioBlob) return;
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === "KeyM") {
        e.preventDefault();
        setMixer((prev) => ({ ...prev, isMuted: !prev.isMuted }));
      } else if (e.code === "KeyL") {
        e.preventDefault();
        setMixer((prev) => ({ ...prev, isLooping: !prev.isLooping }));
      } else if (e.code === "KeyB") {
        e.preventDefault();
        setMixer((prev) => ({ ...prev, fxBypassed: !prev.fxBypassed }));
      } else if (e.code === "KeyF") {
        e.preventDefault();
        if (fullscreenFocusOpen) {
          handleExitFullscreen();
        } else {
          handleEnterFullscreen();
        }
      } else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        const delta = e.code === "ArrowRight" ? 5 : -5;
        if (activePlaybackSource === "stream" && activeStream && streamDuration > 0) {
          e.preventDefault();
          const nextSec = Math.max(0, Math.min(streamDuration, streamCurrentTime + delta));
          streamPlayerRef.current?.seekTo(nextSec);
          return;
        }
        if (!activeTrack?.audioBlob || !duration) return;
        e.preventDefault();
        const nextSec = Math.max(0, Math.min(duration, currentTime + delta));
        handleSeek(nextSec / duration);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const openExportModalForTrack = (track: StudioTrack, tab: "audio" | "video" | "license") => {
    setExportTargetTrackId(track.id);
    setExportModalTab(tab);
    setExportModalOpen(true);
  };

  const anyFoleyActive =
    (foleyEnabled &&
      (mixer.rainLevel > 0 ||
        mixer.vinylLevel > 0 ||
        mixer.cafeLevel > 0 ||
        mixer.fireplaceLevel > 0 ||
        mixer.nightWindLevel > 0 ||
        mixer.softKeysLevel > 0 ||
        (mixer.pinkNoiseLevel || 0) > 0 ||
        (mixer.brownNoiseLevel || 0) > 0 ||
        (mixer.whiteNoiseLevel || 0) > 0)) ||
    Boolean(mixer.binaural?.enabled);

  const miniPlayerVisible =
    (activePlaybackSource === "stream" && Boolean(activeStream)) ||
    (activePlaybackSource === "amberreel" && Boolean(activeTrack)) ||
    queue.length > 0;

  const unifiedPlaying = activePlaybackSource === "stream" ? isStreamPlaying : isPlaying;
  const unifiedCurrentTime = activePlaybackSource === "stream" ? streamCurrentTime : currentTime;
  const unifiedDuration = activePlaybackSource === "stream" ? streamDuration : duration;

  // OS Lock-Screen & Bluetooth Headset Controls (Media Session API)
  useMediaSession({
    title:
      activePlaybackSource === "stream" && activeStream
        ? activeStream.title
        : activeTrack?.title || "AmberReel Studio",
    artist:
      activePlaybackSource === "stream" && activeStream
        ? activeStream.subtitle || "AmberReel Stream"
        : activeTrack
          ? `${activeTrack.bpm} BPM · ${activeTrack.moodLabel}`
          : "AmberReel Private Studio",
    album: "AmberReel Studio",
    artworkUrl:
      activePlaybackSource === "stream" && activeStream
        ? activeStream.artworkUrl || undefined
        : activeTrack?.coverArtDataUrl || activeTrack?.sceneThumbnailUrl || undefined,
    isPlaying: unifiedPlaying,
    currentTime: unifiedCurrentTime,
    duration: unifiedDuration,
    playbackRate: mixer.playbackRate,
    onPlay: () => {
      if (activePlaybackSource === "stream" && activeStream) {
        streamPlayerRef.current?.resume();
      } else if (activeTrack?.audioBlob) {
        void startTrackPlaybackAt();
      }
    },
    onPause: () => {
      if (activePlaybackSource === "stream" && activeStream) {
        streamPlayerRef.current?.pause();
      } else {
        pauseTrackPlayback();
      }
    },
    onPrev: queue.length > 1 ? handleQueuePrev : undefined,
    onNext: queue.length > 1 ? handleQueueNext : undefined,
    onSeekTo: (sec) => {
      if (activePlaybackSource === "stream" && activeStream) {
        streamPlayerRef.current?.seekTo(sec);
      } else if (duration > 0) {
        handleSeek(Math.max(0, Math.min(1, sec / duration)));
      }
    },
  });

  if (!authReady || !isOwner) {
    return (
      <PrivateStudioGate
        authReady={authReady}
        signedInEmail={cloudUser?.email ?? null}
        isUnauthorizedUser={Boolean(cloudUser && !isOwner)}
        isSigningIn={isSigningIn}
        errorMessage={notice?.type === "error" ? notice.text : null}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  return (
    <div className={`min-h-screen bg-[#121110] text-[#F3EFE8] flex flex-col ${miniPlayerVisible ? "pb-20" : ""}`}>
      {/* Dual HTML audio decks routed through Web Audio Mastering & Crossfade Graph */}
      <audio
        ref={deckARef}
        crossOrigin="anonymous"
        onTimeUpdate={(e) => handleTimeUpdateForDeck("A", e.currentTarget)}
        onLoadedMetadata={(e) => {
          if (studioAudio.getActiveDeckName() === "A" && Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          if (studioAudio.getActiveDeckName() !== "A") return;
          if (isRadioRunning) void triggerRadioNext();
          else if (!mixer.isLooping && queueRef.current.length > 1) handleQueueNext();
          else if (!mixer.isLooping) setIsPlaying(false);
        }}
      />
      <audio
        ref={deckBRef}
        crossOrigin="anonymous"
        onTimeUpdate={(e) => handleTimeUpdateForDeck("B", e.currentTarget)}
        onLoadedMetadata={(e) => {
          if (studioAudio.getActiveDeckName() === "B" && Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          if (studioAudio.getActiveDeckName() !== "B") return;
          if (isRadioRunning) void triggerRadioNext();
          else if (!mixer.isLooping && queueRef.current.length > 1) handleQueueNext();
          else if (!mixer.isLooping) setIsPlaying(false);
        }}
      />

      <TopBar
        activeView={activeView}
        onChangeView={setActiveView}
        trackCount={tracks.length}
        isRadioActive={isRadioRunning}
        isStreamActive={activePlaybackSource === "stream" && isStreamPlaying}
        hasActiveTrack={Boolean(activeTrack)}
        onPrimaryAction={() => {
          if (activeTrack) {
            openExportModalForTrack(activeTrack, "audio");
          } else {
            setActiveView("studio");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
        }}
      />

      {/* Persistent Stream Player Host (stays mounted across views so Video/YouTube/Spotify/SoundCloud/Radio never drop audio) */}
      <StreamPlayerHost
        ref={streamPlayerRef}
        activeStream={activeStream}
        volume={mixer.musicVolume}
        isMuted={mixer.isMuted}
        spotifyConnected={spotifyStatus.connected}
        spotifyProduct={spotifyStatus.product}
        showVisualStage={activeView === "stream"}
        onPlayingChange={setIsStreamPlaying}
        onProgress={(cur, dur) => {
          setStreamCurrentTime(cur);
          if (dur > 0) setStreamDuration(dur);
        }}
        onStreamEnded={() => {
          if (queueRef.current.length > 1) {
            handleQueueNext();
          }
        }}
        onToggleMute={() => setMixer((prev) => ({ ...prev, isMuted: !prev.isMuted }))}
        onOpenAnalogDeck={() => {
          setActiveView("studio");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onError={(message) => setNotice({ type: "error", text: message })}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 space-y-5">
        {/* Cloud Sync & Google Picker Status Strip */}
        <CloudSyncBar
          userDisplayName={cloudUser?.displayName || cloudUser?.email || null}
          userEmail={cloudUser?.email || null}
          syncStatus={syncStatus}
          hasDriveToken={hasDriveToken}
          syncedTrackCount={tracks.filter((t) => t.syncedToCloud).length}
          playlistCount={playlists.length}
          isSigningIn={isSigningIn}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />

        {/* Actionable Notice Banner */}
        {notice && (
          <div
            role={notice.type === "error" ? "alert" : "status"}
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
              notice.type === "error"
                ? "border-[#D65A5A]/45 bg-[#D65A5A]/12 text-[#F5B5B5]"
                : "border-[#5FA67A]/45 bg-[#5FA67A]/12 text-[#C4E8D1]"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {notice.type === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-[#D65A5A]" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5FA67A]" aria-hidden="true" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss message"
              onClick={() => setNotice(null)}
              className="rounded p-1 hover:bg-black/20 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* STUDIO WORKSPACE VIEW */}
        {activeView === "studio" && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[410px_minmax(0,1fr)]">
            <ComposerConsole
              moodId={moodId}
              bpm={bpm}
              instruments={instruments}
              lengthMode={lengthMode}
              variationCount={variationCount}
              autoGenerateCover={autoGenerateCover}
              customPrompt={customPrompt}
              titleHint={titleHint}
              instrumentalOnly={instrumentalOnly}
              sceneAttachment={sceneAttachment}
              isAnalyzingScene={isAnalyzingScene}
              isPickingDriveScene={isPickingDriveScene}
              isGenerating={isGenerating}
              generationProgressLabel={generationProgressLabel}
              generationElapsedSec={generationElapsedSec}
              sceneSectionRef={sceneSectionRef}
              onSelectMood={handleSelectMood}
              onChangeBpm={setBpm}
              onToggleInstrument={handleToggleInstrument}
              onChangeLengthMode={setLengthMode}
              onChangeVariationCount={setVariationCount}
              onToggleAutoCover={() => setAutoGenerateCover((v) => !v)}
              onChangeCustomPrompt={setCustomPrompt}
              onChangeTitleHint={setTitleHint}
              onToggleInstrumentalOnly={() => setInstrumentalOnly((v) => !v)}
              onUploadSceneFile={handleUploadSceneFile}
              onPickDriveScene={() => void handlePickDriveScene()}
              onSelectCuratedScene={handleSelectCuratedScene}
              onRemoveScene={() => setSceneAttachment(null)}
              onReanalyzeScene={() => {
                if (sceneAttachment) void runSceneAnalysis(sceneAttachment);
              }}
              onSurpriseRecipe={handleSurpriseRecipe}
              onGenerate={handleGenerate}
            />

            <div className="flex flex-col gap-6 min-w-0">
              <TapeDeck
                track={activeTrack}
                takeSiblings={takeSiblings}
                peaks={peaks}
                isPlaying={isPlaying}
                isFoleyPlaying={anyFoleyActive}
                isGenerating={isGenerating}
                isGeneratingCover={isGeneratingCover}
                isRadioRunning={isRadioRunning}
                isCrossfading={isCrossfading}
                generationProgressLabel={generationProgressLabel}
                generationElapsedSec={generationElapsedSec}
                currentTime={currentTime}
                duration={duration}
                mixer={mixer}
                slowedReverbActive={slowedReverbActive}
                abLoop={abLoop}
                onTogglePlay={handleTogglePlay}
                onRestart={handleRestart}
                onSeek={handleSeek}
                onToggleSlowedReverb={handleToggleSlowedReverb}
                onSetLoopPointA={handleSetLoopPointA}
                onSetLoopPointB={handleSetLoopPointB}
                onClearABLoop={handleClearABLoop}
                onSelectTake={handleSelectTake}
                onToggleFavorite={handleToggleFavorite}
                onRenameTrack={handleRenameTrack}
                onChangeMixer={(patch) => setMixer((prev) => ({ ...prev, ...patch }))}
                onChangeFx={handleChangeFx}
                onUpdateTrim={handleUpdateTrim}
                onGenerateCoverForTrack={handleGenerateCoverForTrack}
                onRerenderCloudTrack={handleRerenderCloudTrack}
                onOpenExportModal={(tab) => {
                  if (activeTrack) openExportModalForTrack(activeTrack, tab);
                }}
              />

              <FoleyMixer
                settings={mixer}
                foleyEnabled={foleyEnabled}
                isMediaPlaying={unifiedPlaying}
                hasPlayableMedia={
                  activePlaybackSource === "stream" ? Boolean(activeStream) : Boolean(activeTrack?.audioBlob)
                }
                mediaLabel={activePlaybackSource === "stream" ? "Stream" : "Tape"}
                onToggleMediaPlay={handleUnifiedTogglePlay}
                onToggleFoley={() => {
                  studioAudio.ensureContext();
                  setFoleyEnabled((prev) => !prev);
                }}
                onChange={(patch) => setMixer((prev) => ({ ...prev, ...patch }))}
              />

              <JamPadsAndMemoPanel
                onSaveMicMemo={handleSaveMicMemo}
                onError={(message) => setNotice({ type: "error", text: message })}
              />

              <PomodoroPanel
                phase={pomodoroPhase}
                durations={pomodoroDurations}
                secondsRemaining={secondsRemaining}
                isRunning={pomodoroRunning}
                completedSessions={completedSessions}
                syncWithAudio={syncWithAudio}
                onSelectPhase={handleSelectPomodoroPhase}
                onToggleRun={handleTogglePomodoroRun}
                onReset={handleResetPomodoro}
                onToggleSync={() => setSyncWithAudio((v) => !v)}
                onUpdateDuration={handleUpdatePomodoroDuration}
                onEnterFullscreen={handleEnterFullscreen}
              />

              <SessionLibrary
                tracks={tracks}
                activeTrackId={activeTrackId}
                isPlaying={isPlaying}
                compact
                isPickingDriveAudio={isPickingDriveAudio}
                onSelectTrack={handleSelectTrackFromLibrary}
                onToggleFavorite={handleToggleFavorite}
                onDeleteTrack={handleDeleteTrack}
                onLoadRecipe={handleLoadTrackRecipe}
                onOpenExportForTrack={openExportModalForTrack}
                onRerenderCloudTrack={handleRerenderCloudTrack}
                onImportLocalAudio={handleImportLocalAudio}
                onPickDriveAudio={() => void handlePickDriveAudio()}
                onAddTrackToQueue={handleAddTrackToQueue}
                onViewAll={() => setActiveView("library")}
              />
            </div>
          </div>
        )}

        {/* FULL LIBRARY VIEW */}
        {activeView === "library" && (
          <div className="mx-auto max-w-5xl space-y-6">
            <SessionLibrary
              tracks={tracks}
              activeTrackId={activeTrackId}
              isPlaying={isPlaying}
              isPickingDriveAudio={isPickingDriveAudio}
              onSelectTrack={handleSelectTrackFromLibrary}
              onToggleFavorite={handleToggleFavorite}
              onDeleteTrack={handleDeleteTrack}
              onLoadRecipe={handleLoadTrackRecipe}
              onOpenExportForTrack={openExportModalForTrack}
              onRerenderCloudTrack={handleRerenderCloudTrack}
              onImportLocalAudio={handleImportLocalAudio}
              onPickDriveAudio={() => void handlePickDriveAudio()}
              onAddTrackToQueue={handleAddTrackToQueue}
            />
          </div>
        )}

        {/* STUDY RADIO PLAYLISTS VIEW */}
        {activeView === "radio" && (
          <RadioPlaylistsPanel
            playlists={playlists}
            tracks={tracks}
            activePlaylistId={activePlaylistId}
            isRadioRunning={isRadioRunning}
            isCrossfading={isCrossfading}
            activeTrackId={activeTrackId}
            onCreatePlaylist={handleCreatePlaylist}
            onUpdatePlaylist={handleUpdatePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onStartStopRadio={handleStartStopRadio}
            onSkipNextRadio={() => void triggerRadioNext()}
          />
        )}

        {/* STREAM HUB VIEW (HTML5 VIDEO, DAILYMOTION, YOUTUBE MUSIC, SPOTIFY, SOUNDCLOUD, ANALOG-DSP RADIO + LIVE FOLEY LAYERING) */}
        {activeView === "stream" && (
          <div className="space-y-6">
            <StreamHub
              activeStream={activeStream}
              isStreamPlaying={isStreamPlaying}
              savedStreams={savedStreams}
              youtubeConfigured={youtubeConfigured}
              spotifyStatus={spotifyStatus}
              spotifyPlaylists={spotifyPlaylists}
              isConnectingSpotify={isConnectingSpotify}
              onPlayStream={(item) => handlePlayStream(item)}
              onImportLocalVideo={handleImportLocalVideo}
              onAddToQueue={handleAddStreamToQueue}
              onSaveStream={handleSaveStream}
              onDeleteSavedStream={handleDeleteSavedStream}
              onConnectSpotify={() => void handleConnectSpotify()}
              onDisconnectSpotify={() => void handleDisconnectSpotify()}
              onOpenAnalogDeck={() => {
                setActiveView("studio");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onNotice={(type, text) => setNotice({ type, text })}
            />

            <FoleyMixer
              settings={mixer}
              foleyEnabled={foleyEnabled}
              isMediaPlaying={unifiedPlaying}
              hasPlayableMedia={
                activePlaybackSource === "stream" ? Boolean(activeStream) : Boolean(activeTrack?.audioBlob)
              }
              mediaLabel={
                activePlaybackSource === "stream"
                  ? activeStream?.kind === "video"
                    ? "Video"
                    : "Stream"
                  : "Tape"
              }
              onToggleMediaPlay={handleUnifiedTogglePlay}
              onToggleFoley={() => {
                studioAudio.ensureContext();
                setFoleyEnabled((prev) => !prev);
              }}
              onChange={(patch) => setMixer((prev) => ({ ...prev, ...patch }))}
            />
          </div>
        )}

        {/* DEDICATED FOCUS ROOM VIEW */}
        {activeView === "focus" && (
          <div className="mx-auto max-w-4xl space-y-6">
            <PomodoroPanel
              phase={pomodoroPhase}
              durations={pomodoroDurations}
              secondsRemaining={secondsRemaining}
              isRunning={pomodoroRunning}
              completedSessions={completedSessions}
              syncWithAudio={syncWithAudio}
              expanded
              onSelectPhase={handleSelectPomodoroPhase}
              onToggleRun={handleTogglePomodoroRun}
              onReset={handleResetPomodoro}
              onToggleSync={() => setSyncWithAudio((v) => !v)}
              onUpdateDuration={handleUpdatePomodoroDuration}
              onEnterFullscreen={handleEnterFullscreen}
            />

            <FocusTasksPanel
              tasks={focusTasks}
              streakStats={streakStats}
              onAddTask={handleAddFocusTask}
              onToggleTask={handleToggleFocusTask}
              onSetActiveTask={handleSetActiveFocusTask}
              onDeleteTask={handleDeleteFocusTask}
              onClearCompleted={handleClearCompletedFocusTasks}
            />

            <TapeDeck
              track={activeTrack}
              takeSiblings={takeSiblings}
              peaks={peaks}
              isPlaying={isPlaying}
              isFoleyPlaying={anyFoleyActive}
              isGenerating={isGenerating}
              isGeneratingCover={isGeneratingCover}
              isRadioRunning={isRadioRunning}
              isCrossfading={isCrossfading}
              generationProgressLabel={generationProgressLabel}
              generationElapsedSec={generationElapsedSec}
              currentTime={currentTime}
              duration={duration}
              mixer={mixer}
              slowedReverbActive={slowedReverbActive}
              abLoop={abLoop}
              onTogglePlay={handleTogglePlay}
              onRestart={handleRestart}
              onSeek={handleSeek}
              onToggleSlowedReverb={handleToggleSlowedReverb}
              onSetLoopPointA={handleSetLoopPointA}
              onSetLoopPointB={handleSetLoopPointB}
              onClearABLoop={handleClearABLoop}
              onSelectTake={handleSelectTake}
              onToggleFavorite={handleToggleFavorite}
              onRenameTrack={handleRenameTrack}
              onChangeMixer={(patch) => setMixer((prev) => ({ ...prev, ...patch }))}
              onChangeFx={handleChangeFx}
              onUpdateTrim={handleUpdateTrim}
              onGenerateCoverForTrack={handleGenerateCoverForTrack}
              onRerenderCloudTrack={handleRerenderCloudTrack}
              onOpenExportModal={(tab) => {
                if (activeTrack) openExportModalForTrack(activeTrack, tab);
              }}
            />

            <FoleyMixer
              settings={mixer}
              foleyEnabled={foleyEnabled}
              isMediaPlaying={unifiedPlaying}
              hasPlayableMedia={
                activePlaybackSource === "stream" ? Boolean(activeStream) : Boolean(activeTrack?.audioBlob)
              }
              mediaLabel={activePlaybackSource === "stream" ? "Stream" : "Tape"}
              onToggleMediaPlay={handleUnifiedTogglePlay}
              onToggleFoley={() => {
                studioAudio.ensureContext();
                setFoleyEnabled((prev) => !prev);
              }}
              onChange={(patch) => setMixer((prev) => ({ ...prev, ...patch }))}
            />
          </div>
        )}
      </main>

      {/* Export Studio Modal (MP3, Mastered WAV, Looping Video, License Card, Google Drive Save) */}
      <ExportStudioModal
        isOpen={exportModalOpen}
        initialTab={exportModalTab}
        track={exportTargetTrack}
        defaultCreatorName={cloudUser?.displayName || "AmberReel Creator"}
        isExportingWav={isExportingWav}
        isSavingToDrive={isSavingToDrive}
        onClose={() => setExportModalOpen(false)}
        onExportMp3={handleExportMp3}
        onExportMixedWav={handleExportMixedWav}
        onSaveToGoogleDrive={handleSaveToGoogleDrive}
        onStartPlaybackAt={async (sec) => {
          if (exportTargetTrack && exportTargetTrack.id !== activeTrackId) {
            setActiveTrackId(exportTargetTrack.id);
            await new Promise((r) => setTimeout(r, 150));
          }
          await startTrackPlaybackAt(sec);
        }}
        onPausePlayback={pauseTrackPlayback}
        onNotice={(type, text) => setNotice({ type, text })}
      />

      {/* Fullscreen Ambient Focus Mode Overlay */}
      <FullscreenFocusOverlay
        isOpen={fullscreenFocusOpen}
        track={activeTrack}
        activeSource={activePlaybackSource}
        activeStream={activeStream}
        peaks={peaks}
        progress={unifiedDuration > 0 ? Math.min(1, unifiedCurrentTime / unifiedDuration) : 0}
        isPlaying={unifiedPlaying}
        foleyEnabled={anyFoleyActive}
        phase={pomodoroPhase}
        secondsRemaining={secondsRemaining}
        isTimerRunning={pomodoroRunning}
        sleepMinutes={sleepMinutes}
        sleepSecondsRemaining={sleepSecondsRemaining}
        visualizerMode={visualizerMode}
        selectedWallpaperId={selectedWallpaperId}
        customWallpapers={customWallpaperOptions}
        activeTask={activeFocusTask}
        streakStats={streakStats}
        onChangeVisualizerMode={handleChangeVisualizerMode}
        onSelectWallpaper={handleSelectWallpaper}
        onUploadWallpaper={(file) => void handleUploadWallpaper(file)}
        onDeleteCustomWallpaper={handleDeleteCustomWallpaper}
        onToggleTaskCompleted={handleToggleFocusTask}
        onClose={handleExitFullscreen}
        onSelectPhase={handleSelectPomodoroPhase}
        onToggleTimer={handleTogglePomodoroRun}
        onResetTimer={handleResetPomodoro}
        onSetSleepMinutes={handleSetSleepMinutes}
        onTogglePlay={handleUnifiedTogglePlay}
        onToggleFoley={() => {
          studioAudio.ensureContext();
          setFoleyEnabled((prev) => !prev);
        }}
        onSeek={handleUnifiedSeek}
      />

      <OfflineIndicator />

      {/* Persistent Bottom Mini-Player & Unified Up Next Queue */}
      <BottomMiniPlayer
        activeSource={activePlaybackSource}
        activeTrack={activeTrack}
        activeStream={activeStream}
        isPlaying={unifiedPlaying}
        currentTime={unifiedCurrentTime}
        duration={unifiedDuration}
        volume={mixer.musicVolume}
        isMuted={mixer.isMuted}
        foleyEnabled={anyFoleyActive}
        queue={queue}
        queueIndex={queueIndex}
        onTogglePlay={handleUnifiedTogglePlay}
        onPrev={handleQueuePrev}
        onNext={handleQueueNext}
        onSeek={handleUnifiedSeek}
        onChangeVolume={(vol) => setMixer((prev) => ({ ...prev, musicVolume: vol, isMuted: vol === 0 }))}
        onToggleMute={() => setMixer((prev) => ({ ...prev, isMuted: !prev.isMuted }))}
        onToggleFoley={() => {
          studioAudio.ensureContext();
          setFoleyEnabled((prev) => !prev);
        }}
        onJumpToQueueIndex={handleJumpToQueueIndex}
        onMoveQueueItem={handleMoveQueueItem}
        onRemoveQueueItem={handleRemoveQueueItem}
        onShuffleQueue={handleShuffleQueue}
        onClearQueue={handleClearQueue}
        onAddCurrentTrackToQueue={() => {
          if (activeTrack) handleAddTrackToQueue(activeTrack);
        }}
        onOpenSourceView={() => {
          setActiveView(activePlaybackSource === "stream" ? "stream" : "studio");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />

      <footer className="mt-8 border-t border-[#F3EFE8]/[0.06] py-5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 text-xs text-[#9A9286] sm:px-6 lg:px-8">
          <span>AmberReel Pro Studio · Analog Mastering, Stream Hub &amp; Royalty-Free Exports</span>
          <span>Shortcuts: Space Play · B FX Bypass · L Loop · M Mute · F Focus · ←/→ Seek</span>
        </div>
      </footer>
    </div>
  );
}
