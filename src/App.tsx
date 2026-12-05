import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { CloudSyncBar } from "./components/CloudSyncBar";
import { ComposerConsole } from "./components/ComposerConsole";
import { ExportStudioModal } from "./components/ExportStudioModal";
import { FoleyMixer } from "./components/FoleyMixer";
import { FullscreenFocusOverlay } from "./components/FullscreenFocusOverlay";
import { PomodoroPanel } from "./components/PomodoroPanel";
import { RadioPlaylistsPanel } from "./components/RadioPlaylistsPanel";
import { SessionLibrary } from "./components/SessionLibrary";
import { TapeDeck } from "./components/TapeDeck";
import { TopBar } from "./components/TopBar";
import { DEFAULT_MASTERING_FX, INSTRUMENT_OPTIONS, MOOD_PRESETS } from "./data/studioPresets";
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
  deletePlaylistFromCloud,
  deleteTrackFromCloud,
  ensureCloudUserProfile,
  signInWithGoogle,
  signOutAccount,
  subscribeToCloudPlaylists,
  subscribeToCloudTracks,
  syncCloudProfileStats,
  syncPlaylistToCloud,
  syncTrackToCloud,
} from "./lib/firebase";
import {
  deletePlaylist,
  deleteTrack,
  getAllPlaylists,
  getAllTracks,
  loadMixerDefaults,
  loadPomodoroDurations,
  saveMixerDefaults,
  savePlaylist,
  savePomodoroDurations,
  saveTrack,
} from "./lib/trackDb";
import type {
  CuratedScene,
  MasteringFxState,
  MixerSettings,
  PomodoroDurations,
  PomodoroPhase,
  SceneImageAttachment,
  StudioTrack,
  StudioView,
  StudyPlaylist,
  TrackLengthMode,
} from "./types/studio";

const DEFAULT_MIXER: MixerSettings = {
  musicVolume: 85,
  rainLevel: 28,
  vinylLevel: 32,
  cafeLevel: 0,
  fireplaceLevel: 0,
  nightWindLevel: 0,
  softKeysLevel: 0,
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
          fx: saved.fx ? { ...DEFAULT_MASTERING_FX, ...saved.fx } : { ...DEFAULT_MASTERING_FX },
        }
      : DEFAULT_MIXER;
  });

  // Pomodoro & Fullscreen Focus state
  const [pomodoroDurations, setPomodoroDurations] = useState<PomodoroDurations>(() => loadPomodoroDurations());
  const [pomodoroPhase, setPomodoroPhase] = useState<PomodoroPhase>("focus");
  const [secondsRemaining, setSecondsRemaining] = useState<number>(() => loadPomodoroDurations().focus * 60);
  const [pomodoroRunning, setPomodoroRunning] = useState<boolean>(false);
  const [completedSessions, setCompletedSessions] = useState<number>(0);
  const [syncWithAudio, setSyncWithAudio] = useState<boolean>(true);
  const [fullscreenFocusOpen, setFullscreenFocusOpen] = useState<boolean>(false);

  // Firebase Cloud Sync state
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<"signed-out" | "syncing" | "synced" | "error">("signed-out");

  // Dual audio elements (Deck A & Deck B)
  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  const deckUrlsRef = useRef<{ A: string | null; B: string | null }>({ A: null, B: null });
  const skipNextDeckLoadRef = useRef<boolean>(false);
  const crossfadeLockRef = useRef<boolean>(false);

  const sceneSectionRef = useRef<HTMLDivElement | null>(null);
  const pomodoroTargetEndRef = useRef<number | null>(null);
  const debouncedCloudSaveRef = useRef<number | null>(null);
  const tracksRef = useRef<StudioTrack[]>(tracks);
  tracksRef.current = tracks;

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

  // Bind Dual Audio Elements to Web Audio studio engine
  useEffect(() => {
    if (deckARef.current && deckBRef.current) {
      studioAudio.bindAudioElements(deckARef.current, deckBRef.current);
    }
  }, []);

  // Load local IndexedDB tracks & playlists on mount
  useEffect(() => {
    let mounted = true;
    Promise.all([getAllTracks().catch(() => []), getAllPlaylists().catch(() => [])]).then(
      ([loadedTracks, loadedPlaylists]) => {
        if (!mounted) return;
        setTracks(loadedTracks);
        setPlaylists(loadedPlaylists);
        if (loadedTracks.length > 0) {
          setActiveTrackId(loadedTracks[0].id);
        }
      }
    );
    return () => {
      mounted = false;
    };
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      setAuthReady(true);
      if (!user) {
        setSyncStatus("signed-out");
      }
    });
    return unsub;
  }, []);

  // Firebase Cloud Sync subscriptions (only when authReady && verified user)
  useEffect(() => {
    if (!authReady || !cloudUser) return;
    let cancelled = false;
    setSyncStatus("syncing");

    let unsubTracks: (() => void) | null = null;
    let unsubPlaylists: (() => void) | null = null;

    ensureCloudUserProfile(cloudUser, pomodoroDurations, completedSessions)
      .then((profile) => {
        if (cancelled) return;
        setPomodoroDurations(profile.durations);
        savePomodoroDurations(profile.durations);
        setCompletedSessions(profile.completedSessions);

        // Push any local-only tracks up to Firestore once on sign-in
        const unsyncedLocals = tracksRef.current.filter((t) => !t.syncedToCloud).slice(0, 15);
        for (const localTrack of unsyncedLocals) {
          void syncTrackToCloud(cloudUser.uid, localTrack).catch(() => {});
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
      })
      .catch(() => {
        if (!cancelled) setSyncStatus("error");
      });

    return () => {
      cancelled = true;
      unsubTracks?.();
      unsubPlaylists?.();
    };
  }, [authReady, cloudUser?.uid]);

  // Load audio source onto active deck when activeTrack changes (unless swapped via crossfade)
  useEffect(() => {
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
      studioAudio.ensureContext();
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
          setCompletedSessions((prev) => {
            const nextCount = prev + 1;
            if (cloudUser) {
              void syncCloudProfileStats(
                cloudUser.uid,
                cloudUser.displayName || "AmberReel Creator",
                pomodoroDurations,
                nextCount
              ).catch(() => {});
            }
            return nextCount;
          });
          if (syncWithAudio) {
            pauseTrackPlayback();
          }
          setNotice({
            type: "success",
            text: "Focus block complete. Take a short breather—your tape has been paused.",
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

  // Cloud Sign-in / Sign-out
  const handleSignIn = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    setNotice(null);
    try {
      const user = await signInWithGoogle();
      setNotice({
        type: "success",
        text: `Signed in as ${user.displayName || user.email}. Cloud library sync active.`,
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
    await signOutAccount();
    setNotice({ type: "success", text: "Signed out. Your local studio tapes remain stored in this browser." });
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
      if (activeTrack?.audioBlob && !isPlaying) {
        void startTrackPlaybackAt(activeTrack.trimStartSec || 0);
      } else if (!activeTrack?.audioBlob && !foleyEnabled) {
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
        completedSessions
      ).catch(() => {});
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

  const openExportModalForTrack = (track: StudioTrack, tab: "audio" | "video" | "license") => {
    setExportTargetTrackId(track.id);
    setExportModalTab(tab);
    setExportModalOpen(true);
  };

  const anyFoleyActive =
    foleyEnabled &&
    (mixer.rainLevel > 0 ||
      mixer.vinylLevel > 0 ||
      mixer.cafeLevel > 0 ||
      mixer.fireplaceLevel > 0 ||
      mixer.nightWindLevel > 0 ||
      mixer.softKeysLevel > 0);

  return (
    <div className="min-h-screen bg-[#121110] text-[#F3EFE8] flex flex-col">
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
          else if (!mixer.isLooping) setIsPlaying(false);
        }}
      />

      <TopBar
        activeView={activeView}
        onChangeView={setActiveView}
        trackCount={tracks.length}
        isRadioActive={isRadioRunning}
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

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 space-y-5">
        {/* Cloud Sync Status Strip */}
        <CloudSyncBar
          userDisplayName={cloudUser?.displayName || cloudUser?.email || null}
          userEmail={cloudUser?.email || null}
          syncStatus={syncStatus}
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
              onSelectCuratedScene={handleSelectCuratedScene}
              onRemoveScene={() => setSceneAttachment(null)}
              onReanalyzeScene={() => {
                if (sceneAttachment) void runSceneAnalysis(sceneAttachment);
              }}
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
                onTogglePlay={handleTogglePlay}
                onRestart={handleRestart}
                onSeek={handleSeek}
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
                onToggleFoley={() => {
                  studioAudio.ensureContext();
                  setFoleyEnabled((prev) => !prev);
                }}
                onChange={(patch) => setMixer((prev) => ({ ...prev, ...patch }))}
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
                onSelectTrack={handleSelectTrackFromLibrary}
                onToggleFavorite={handleToggleFavorite}
                onDeleteTrack={handleDeleteTrack}
                onOpenExportForTrack={openExportModalForTrack}
                onRerenderCloudTrack={handleRerenderCloudTrack}
                onImportLocalAudio={handleImportLocalAudio}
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
              onSelectTrack={handleSelectTrackFromLibrary}
              onToggleFavorite={handleToggleFavorite}
              onDeleteTrack={handleDeleteTrack}
              onOpenExportForTrack={openExportModalForTrack}
              onRerenderCloudTrack={handleRerenderCloudTrack}
              onImportLocalAudio={handleImportLocalAudio}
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
              onTogglePlay={handleTogglePlay}
              onRestart={handleRestart}
              onSeek={handleSeek}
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
              onToggleFoley={() => {
                studioAudio.ensureContext();
                setFoleyEnabled((prev) => !prev);
              }}
              onChange={(patch) => setMixer((prev) => ({ ...prev, ...patch }))}
            />
          </div>
        )}
      </main>

      {/* Export Studio Modal (MP3, Mastered WAV, Looping Video, License Card) */}
      <ExportStudioModal
        isOpen={exportModalOpen}
        initialTab={exportModalTab}
        track={exportTargetTrack}
        defaultCreatorName={cloudUser?.displayName || "AmberReel Creator"}
        isExportingWav={isExportingWav}
        onClose={() => setExportModalOpen(false)}
        onExportMp3={handleExportMp3}
        onExportMixedWav={handleExportMixedWav}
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
        peaks={peaks}
        progress={duration > 0 ? Math.min(1, currentTime / duration) : 0}
        isPlaying={isPlaying}
        foleyEnabled={anyFoleyActive}
        phase={pomodoroPhase}
        secondsRemaining={secondsRemaining}
        isTimerRunning={pomodoroRunning}
        onClose={handleExitFullscreen}
        onSelectPhase={handleSelectPomodoroPhase}
        onToggleTimer={handleTogglePomodoroRun}
        onResetTimer={handleResetPomodoro}
        onTogglePlay={handleTogglePlay}
        onToggleFoley={() => {
          studioAudio.ensureContext();
          setFoleyEnabled((prev) => !prev);
        }}
        onSeek={handleSeek}
      />

      <footer className="mt-8 border-t border-[#F3EFE8]/[0.06] py-5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 text-xs text-[#9A9286] sm:px-6 lg:px-8">
          <span>AmberReel Pro Studio · Analog Mastering, Study Radio &amp; Royalty-Free Exports</span>
          <span>6-channel ambient foley · Firebase cloud sync · Local IndexedDB tape archive</span>
        </div>
      </footer>
    </div>
  );
}
