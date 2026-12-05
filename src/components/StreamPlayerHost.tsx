import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { formatTimecode } from "../lib/api";
import { studioAudio } from "../lib/audioEngine";
import { fetchSpotifyAccessToken, startSpotifyDevicePlayback } from "../lib/streamApi";
import type { StreamItem } from "../types/studio";
import { AnalogVuMeters } from "./AnalogVuMeters";

export interface StreamPlayerHandle {
  playStream: (item: StreamItem) => Promise<void>;
  pause: () => void;
  resume: () => void;
  togglePlay: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (percent: number) => void;
  stopAll: () => void;
}

interface StreamPlayerHostProps {
  activeStream: StreamItem | null;
  volume: number; // 0-100
  isMuted: boolean;
  spotifyConnected: boolean;
  spotifyProduct?: string;
  showVisualStage: boolean;
  onPlayingChange: (playing: boolean) => void;
  onProgress: (currentSec: number, durationSec: number) => void;
  onStreamEnded: () => void;
  onToggleMute?: () => void;
  onOpenAnalogDeck?: () => void;
  onError: (message: string) => void;
}

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  loadPlaylist: (config: { listType: string; list: string; index?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface SCWidgetInstance {
  load: (url: string, options?: Record<string, unknown>) => void;
  play: () => void;
  pause: () => void;
  seekTo: (ms: number) => void;
  setVolume: (vol: number) => void;
  bind: (event: string, cb: (data?: { currentPosition?: number }) => void) => void;
  getDuration: (cb: (ms: number) => void) => void;
}

interface SpotifyPlayerInstance {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  addListener: (event: string, cb: (payload: Record<string, unknown>) => void) => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        config: Record<string, unknown>
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
    SC?: {
      Widget: ((iframe: HTMLIFrameElement) => SCWidgetInstance) & {
        Events: {
          PLAY: string;
          PAUSE: string;
          FINISH: string;
          PLAY_PROGRESS: string;
          READY: string;
        };
      };
    };
    Spotify?: {
      Player: new (config: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifyPlayerInstance;
    };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

const VIDEO_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

let scApiPromise: Promise<void> | null = null;
function loadSoundCloudWidgetApi(): Promise<void> {
  if (window.SC?.Widget) return Promise.resolve();
  if (scApiPromise) return scApiPromise;
  scApiPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://w.soundcloud.com/player/api.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load SoundCloud player API."));
    document.head.appendChild(script);
  });
  return scApiPromise;
}

let spotifySdkPromise: Promise<void> | null = null;
function loadSpotifyWebPlaybackSdk(): Promise<void> {
  if (window.Spotify?.Player) return Promise.resolve();
  if (spotifySdkPromise) return spotifySdkPromise;
  spotifySdkPromise = new Promise((resolve) => {
    const prev = window.onSpotifyWebPlaybackSDKReady;
    window.onSpotifyWebPlaybackSDKReady = () => {
      prev?.();
      resolve();
    };
    const script = document.createElement("script");
    script.src = "https://sdk.scdn.co/spotify-player.js";
    script.async = true;
    document.head.appendChild(script);
  });
  return spotifySdkPromise;
}

function getSpotifyEmbedUrl(item: StreamItem): string | null {
  const match = /spotify:(track|playlist|album):([a-zA-Z0-9]+)/.exec(item.externalId);
  if (match) {
    return `https://open.spotify.com/embed/${match[1]}/${match[2]}?utm_source=generator&theme=0`;
  }
  const urlMatch = /open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(track|playlist|album)\/([a-zA-Z0-9]+)/.exec(item.url);
  if (urlMatch) {
    return `https://open.spotify.com/embed/${urlMatch[1]}/${urlMatch[2]}?utm_source=generator&theme=0`;
  }
  return null;
}

function getDailymotionEmbedUrl(item: StreamItem): string | null {
  if (!/^[a-zA-Z0-9]{4,24}$/.test(item.externalId)) return null;
  return `https://geo.dailymotion.com/player.html?video=${encodeURIComponent(item.externalId)}&autoplay=1`;
}

function getVimeoEmbedUrl(item: StreamItem): string | null {
  if (!/^\d{5,15}$/.test(item.externalId)) return null;
  return `https://player.vimeo.com/video/${item.externalId}?autoplay=1&color=E59A3C&title=0&byline=0&portrait=0`;
}

function getPeerTubeEmbedUrl(item: StreamItem): string | null {
  try {
    const parsed = new URL(item.externalId);
    if (parsed.protocol !== "https:") return null;
    if (!parsed.pathname.startsWith("/videos/embed/")) return null;
    parsed.searchParams.set("autoplay", "1");
    return parsed.toString();
  } catch {
    return null;
  }
}

export const StreamPlayerHost = forwardRef<StreamPlayerHandle, StreamPlayerHostProps>(
  function StreamPlayerHost(
    {
      activeStream,
      volume,
      isMuted,
      spotifyConnected,
      spotifyProduct,
      showVisualStage,
      onPlayingChange,
      onProgress,
      onStreamEnded,
      onToggleMute,
      onOpenAnalogDeck,
      onError,
    },
    ref
  ) {
    const radioAudioRef = useRef<HTMLAudioElement | null>(null);
    const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
    const videoFrameRef = useRef<HTMLDivElement | null>(null);

    const ytContainerRef = useRef<HTMLDivElement | null>(null);
    const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
    const ytReadyRef = useRef<boolean>(false);
    const pendingYtItemRef = useRef<StreamItem | null>(null);

    const scIframeRef = useRef<HTMLIFrameElement | null>(null);
    const scWidgetRef = useRef<SCWidgetInstance | null>(null);
    const [scEmbedSrc, setScEmbedSrc] = useState<string>("");

    const spotifyPlayerRef = useRef<SpotifyPlayerInstance | null>(null);
    const spotifyDeviceIdRef = useRef<string | null>(null);
    const [spotifySdkReady, setSpotifySdkReady] = useState<boolean>(false);

    // Native HTML5 video UI state
    const [isLocalPlaying, setIsLocalPlaying] = useState<boolean>(false);
    const [videoCurrentSec, setVideoCurrentSec] = useState<number>(0);
    const [videoDurationSec, setVideoDurationSec] = useState<number>(0);
    const [videoLoop, setVideoLoop] = useState<boolean>(true);
    const [videoSpeed, setVideoSpeed] = useState<number>(1);
    const [videoDspActive, setVideoDspActive] = useState<boolean>(true);
    const [videoPointA, setVideoPointA] = useState<number | null>(null);
    const [videoPointB, setVideoPointB] = useState<number | null>(null);

    const isPlayingRef = useRef<boolean>(false);
    const activeStreamRef = useRef<StreamItem | null>(activeStream);
    activeStreamRef.current = activeStream;
    const videoLoopRef = useRef<boolean>(videoLoop);
    videoLoopRef.current = videoLoop;
    const videoABRef = useRef<{ a: number | null; b: number | null }>({ a: null, b: null });
    videoABRef.current = { a: videoPointA, b: videoPointB };

    const effectiveVol = isMuted ? 0 : Math.max(0, Math.min(100, volume));
    const effectiveVolRef = useRef<number>(effectiveVol);
    effectiveVolRef.current = effectiveVol;

    const callbacksRef = useRef({ onPlayingChange, onProgress, onStreamEnded, onError });
    callbacksRef.current = { onPlayingChange, onProgress, onStreamEnded, onError };

    const updatePlayingState = (playing: boolean) => {
      isPlayingRef.current = playing;
      setIsLocalPlaying(playing);
      callbacksRef.current.onPlayingChange(playing);
    };

    // Bind live radio <audio> and native HTML5 <video> elements directly into AmberReel Web Audio DSP chain
    useEffect(() => {
      if (radioAudioRef.current) {
        studioAudio.bindRadioElement(radioAudioRef.current);
      }
      if (htmlVideoRef.current) {
        studioAudio.bindVideoElement(htmlVideoRef.current);
      }
    }, []);

    // Sync video loop & speed onto mounted <video>
    useEffect(() => {
      if (htmlVideoRef.current) {
        htmlVideoRef.current.loop = videoLoop;
      }
    }, [videoLoop]);

    useEffect(() => {
      if (htmlVideoRef.current) {
        htmlVideoRef.current.playbackRate = videoSpeed;
      }
    }, [videoSpeed]);

    // Sync volume changes live across engines
    useEffect(() => {
      if (htmlVideoRef.current) {
        // When routed via Web Audio, musicGain handles volume; keep element volume at 1 unless CORS fallback bypassed DSP
        htmlVideoRef.current.volume = videoDspActive ? 1 : effectiveVol / 100;
        htmlVideoRef.current.muted = !videoDspActive && isMuted;
      }
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.setVolume(effectiveVol);
        } catch {
          // Ignore before player ready
        }
      }
      if (scWidgetRef.current) {
        try {
          scWidgetRef.current.setVolume(effectiveVol);
        } catch {
          // Ignore
        }
      }
      if (spotifyPlayerRef.current && spotifySdkReady) {
        void spotifyPlayerRef.current.setVolume(effectiveVol / 100).catch(() => {});
      }
    }, [effectiveVol, isMuted, spotifySdkReady, videoDspActive]);

    // Initialize Spotify Web Playback SDK when user is connected with Premium
    useEffect(() => {
      if (!spotifyConnected || spotifyProduct !== "premium") {
        spotifyPlayerRef.current?.disconnect();
        spotifyPlayerRef.current = null;
        spotifyDeviceIdRef.current = null;
        setSpotifySdkReady(false);
        return;
      }

      let cancelled = false;
      void loadSpotifyWebPlaybackSdk().then(() => {
        if (cancelled || !window.Spotify?.Player) return;
        const player = new window.Spotify.Player({
          name: "AmberReel Studio Player",
          getOAuthToken: (cb) => {
            void fetchSpotifyAccessToken()
              .then(({ accessToken }) => cb(accessToken))
              .catch(() => cb(""));
          },
          volume: effectiveVolRef.current / 100,
        });

        player.addListener("ready", (payload) => {
          if (cancelled) return;
          spotifyDeviceIdRef.current = String(payload.device_id || "");
          setSpotifySdkReady(true);
        });

        player.addListener("not_ready", () => {
          spotifyDeviceIdRef.current = null;
          setSpotifySdkReady(false);
        });

        player.addListener("player_state_changed", (state) => {
          if (!state || activeStreamRef.current?.source !== "spotify") return;
          const paused = Boolean(state.paused);
          const posSec = Number(state.position || 0) / 1000;
          const durSec = Number(state.duration || 0) / 1000;
          updatePlayingState(!paused);
          callbacksRef.current.onProgress(posSec, durSec);
        });

        player.addListener("playback_error", (err) => {
          callbacksRef.current.onError(String(err.message || "Spotify Web Playback error."));
        });

        void player.connect();
        spotifyPlayerRef.current = player;
      });

      return () => {
        cancelled = true;
        spotifyPlayerRef.current?.disconnect();
        spotifyPlayerRef.current = null;
        spotifyDeviceIdRef.current = null;
        setSpotifySdkReady(false);
      };
    }, [spotifyConnected, spotifyProduct]);

    // Poll YouTube player progress while active
    useEffect(() => {
      const id = window.setInterval(() => {
        if (
          activeStreamRef.current?.source === "youtube" &&
          ytPlayerRef.current &&
          ytReadyRef.current &&
          isPlayingRef.current
        ) {
          try {
            const cur = ytPlayerRef.current.getCurrentTime() || 0;
            const dur = ytPlayerRef.current.getDuration() || 0;
            callbacksRef.current.onProgress(cur, dur);
          } catch {
            // Ignore transient YT state
          }
        }
      }, 500);
      return () => window.clearInterval(id);
    }, []);

    const ensureYouTubePlayer = async (): Promise<YTPlayerInstance | null> => {
      await loadYouTubeIframeApi();
      if (ytPlayerRef.current && ytReadyRef.current) return ytPlayerRef.current;
      if (!ytContainerRef.current || !window.YT?.Player) return null;

      return new Promise((resolve) => {
        if (ytPlayerRef.current) {
          resolve(ytPlayerRef.current);
          return;
        }
        const player = new window.YT!.Player(ytContainerRef.current!, {
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 1,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              ytReadyRef.current = true;
              try {
                player.setVolume(effectiveVolRef.current);
              } catch {
                // ignore
              }
              const pending = pendingYtItemRef.current;
              if (pending) {
                pendingYtItemRef.current = null;
                if (pending.kind === "playlist") {
                  player.loadPlaylist({ listType: "playlist", list: pending.externalId, index: 0 });
                } else {
                  player.loadVideoById(pending.externalId);
                }
              }
              resolve(player);
            },
            onStateChange: (ev: { data: number }) => {
              if (activeStreamRef.current?.source !== "youtube") return;
              const states = window.YT?.PlayerState;
              if (ev.data === (states?.PLAYING ?? 1)) {
                updatePlayingState(true);
              } else if (ev.data === (states?.PAUSED ?? 2)) {
                updatePlayingState(false);
              } else if (ev.data === (states?.ENDED ?? 0)) {
                updatePlayingState(false);
                callbacksRef.current.onStreamEnded();
              }
            },
            onError: () => {
              callbacksRef.current.onError(
                "This YouTube video does not allow embedded playback. Try another track or playlist."
              );
              updatePlayingState(false);
            },
          },
        });
        ytPlayerRef.current = player;
      });
    };

    const stopAllInternal = () => {
      if (radioAudioRef.current) {
        radioAudioRef.current.pause();
        radioAudioRef.current.removeAttribute("src");
        radioAudioRef.current.load();
      }
      studioAudio.setRadioActive(false);

      if (htmlVideoRef.current) {
        htmlVideoRef.current.pause();
        htmlVideoRef.current.removeAttribute("src");
        htmlVideoRef.current.load();
      }
      studioAudio.setVideoActive(false);

      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {
          // ignore
        }
      }
      if (scWidgetRef.current) {
        try {
          scWidgetRef.current.pause();
        } catch {
          // ignore
        }
      }
      if (spotifyPlayerRef.current && spotifySdkReady) {
        void spotifyPlayerRef.current.pause().catch(() => {});
      }
      updatePlayingState(false);
    };

    const pauseCurrent = () => {
      const cur = activeStreamRef.current;
      if (!cur) return;
      if (cur.source === "radio") {
        radioAudioRef.current?.pause();
      } else if (cur.source === "video") {
        htmlVideoRef.current?.pause();
      } else if (cur.source === "youtube" && ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.pauseVideo();
      } else if (cur.source === "soundcloud" && scWidgetRef.current) {
        scWidgetRef.current.pause();
      } else if (cur.source === "spotify" && spotifyPlayerRef.current && spotifySdkReady) {
        void spotifyPlayerRef.current.pause().catch(() => {});
      }
      updatePlayingState(false);
    };

    const resumeCurrent = () => {
      const cur = activeStreamRef.current;
      if (!cur) return;
      if (cur.source === "radio" && radioAudioRef.current) {
        studioAudio.ensureContext();
        studioAudio.setRadioActive(true);
        void radioAudioRef.current.play().then(() => updatePlayingState(true)).catch(() => {});
      } else if (cur.source === "video" && htmlVideoRef.current) {
        studioAudio.ensureContext();
        studioAudio.setVideoActive(true);
        void htmlVideoRef.current.play().then(() => updatePlayingState(true)).catch(() => {});
      } else if (cur.source === "youtube" && ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.playVideo();
        updatePlayingState(true);
      } else if (cur.source === "soundcloud" && scWidgetRef.current) {
        scWidgetRef.current.play();
        updatePlayingState(true);
      } else if (cur.source === "spotify" && spotifyPlayerRef.current && spotifySdkReady) {
        void spotifyPlayerRef.current.resume().then(() => updatePlayingState(true)).catch(() => {});
      }
    };

    useImperativeHandle(ref, () => ({
      playStream: async (item: StreamItem) => {
        stopAllInternal();
        activeStreamRef.current = item;
        setVideoCurrentSec(0);
        setVideoDurationSec(item.durationSeconds || 0);
        setVideoPointA(null);
        setVideoPointB(null);
        callbacksRef.current.onProgress(0, item.durationSeconds || 0);

        if (item.source === "video") {
          const vEl = htmlVideoRef.current;
          if (!vEl) return;
          studioAudio.ensureContext();
          studioAudio.setVideoActive(true);
          setVideoDspActive(true);
          vEl.loop = videoLoopRef.current;
          vEl.playbackRate = videoSpeed;
          vEl.muted = false;
          vEl.volume = 1;

          if (item.url.startsWith("blob:")) {
            vEl.removeAttribute("crossorigin");
          } else {
            vEl.crossOrigin = "anonymous";
          }
          vEl.src = item.url;
          try {
            await vEl.play();
            updatePlayingState(true);
          } catch {
            // Graceful fallback if remote MP4 server blocks anonymous CORS
            if (!item.url.startsWith("blob:")) {
              try {
                setVideoDspActive(false);
                vEl.removeAttribute("crossorigin");
                vEl.volume = effectiveVolRef.current / 100;
                vEl.src = item.url;
                await vEl.play();
                updatePlayingState(true);
                return;
              } catch {
                // Fall through to error message
              }
            }
            callbacksRef.current.onError(
              `Could not play video "${item.title}". Make sure it is a direct MP4/WebM stream or local video file.`
            );
          }
          return;
        }

        if (item.source === "radio") {
          const el = radioAudioRef.current;
          if (!el) return;
          studioAudio.ensureContext();
          studioAudio.setRadioActive(true);
          el.crossOrigin = "anonymous";
          el.src = item.url;
          try {
            await el.play();
            updatePlayingState(true);
          } catch {
            try {
              el.removeAttribute("crossorigin");
              el.src = item.url;
              await el.play();
              updatePlayingState(true);
            } catch {
              callbacksRef.current.onError(
                `Could not connect to live stream "${item.title}". The station may be offline or blocked by CORS.`
              );
            }
          }
          return;
        }

        if (item.source === "youtube") {
          pendingYtItemRef.current = item;
          const player = await ensureYouTubePlayer();
          if (player && ytReadyRef.current) {
            pendingYtItemRef.current = null;
            try {
              player.setVolume(effectiveVolRef.current);
              if (item.kind === "playlist") {
                player.loadPlaylist({ listType: "playlist", list: item.externalId, index: 0 });
              } else {
                player.loadVideoById(item.externalId);
              }
              updatePlayingState(true);
            } catch {
              callbacksRef.current.onError("Could not start YouTube player.");
            }
          }
          return;
        }

        if (item.source === "soundcloud") {
          const widgetUrl = `https://w.soundcloud.com/player/?url=${encodeURIComponent(
            item.url
          )}&color=%23E59A3C&auto_play=true&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false`;
          setScEmbedSrc(widgetUrl);
          try {
            await loadSoundCloudWidgetApi();
            window.setTimeout(() => {
              if (!scIframeRef.current || !window.SC?.Widget) return;
              const widget = window.SC.Widget(scIframeRef.current);
              scWidgetRef.current = widget;
              const ev = window.SC.Widget.Events;
              widget.bind(ev.READY, () => {
                widget.setVolume(effectiveVolRef.current);
                widget.play();
              });
              widget.bind(ev.PLAY, () => updatePlayingState(true));
              widget.bind(ev.PAUSE, () => updatePlayingState(false));
              widget.bind(ev.FINISH, () => {
                updatePlayingState(false);
                callbacksRef.current.onStreamEnded();
              });
              widget.bind(ev.PLAY_PROGRESS, (d) => {
                const posSec = (d?.currentPosition || 0) / 1000;
                widget.getDuration((durMs) => {
                  callbacksRef.current.onProgress(posSec, (durMs || 0) / 1000);
                });
              });
            }, 250);
          } catch {
            // Iframe still renders directly
          }
          return;
        }

        if (item.source === "spotify") {
          if (spotifyConnected && spotifyProduct === "premium" && spotifyDeviceIdRef.current) {
            try {
              const { accessToken } = await fetchSpotifyAccessToken();
              await startSpotifyDevicePlayback(accessToken, spotifyDeviceIdRef.current, item.externalId);
              updatePlayingState(true);
              return;
            } catch (err) {
              callbacksRef.current.onError(
                err instanceof Error
                  ? `${err.message} Playing via embedded Spotify player instead.`
                  : "Using embedded Spotify player."
              );
            }
          }
          updatePlayingState(false);
          return;
        }

        // Embedded external video providers (Dailymotion, Vimeo, PeerTube) autoplay inside their iframe stage
        if (item.source === "dailymotion" || item.source === "vimeo" || item.source === "peertube") {
          updatePlayingState(true);
        }
      },

      pause: pauseCurrent,
      resume: resumeCurrent,
      togglePlay: () => {
        if (isPlayingRef.current) pauseCurrent();
        else resumeCurrent();
      },

      seekTo: (seconds: number) => {
        const cur = activeStreamRef.current;
        if (!cur) return;
        if (cur.source === "video" && htmlVideoRef.current) {
          htmlVideoRef.current.currentTime = Math.max(0, seconds);
          setVideoCurrentSec(htmlVideoRef.current.currentTime);
        } else if (cur.source === "youtube" && ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.seekTo(seconds, true);
        } else if (cur.source === "soundcloud" && scWidgetRef.current) {
          scWidgetRef.current.seekTo(seconds * 1000);
        } else if (cur.source === "spotify" && spotifyPlayerRef.current && spotifySdkReady) {
          void spotifyPlayerRef.current.seek(Math.round(seconds * 1000)).catch(() => {});
        }
      },

      setVolume: (percent: number) => {
        const clamped = Math.max(0, Math.min(100, percent));
        if (htmlVideoRef.current && !videoDspActive) {
          htmlVideoRef.current.volume = clamped / 100;
        }
        if (ytPlayerRef.current && ytReadyRef.current) {
          try {
            ytPlayerRef.current.setVolume(clamped);
          } catch {
            // ignore
          }
        }
        if (scWidgetRef.current) {
          try {
            scWidgetRef.current.setVolume(clamped);
          } catch {
            // ignore
          }
        }
        if (spotifyPlayerRef.current && spotifySdkReady) {
          void spotifyPlayerRef.current.setVolume(clamped / 100).catch(() => {});
        }
      },

      stopAll: stopAllInternal,
    }));

    const handleCycleSpeed = () => {
      const idx = VIDEO_SPEEDS.indexOf(videoSpeed as (typeof VIDEO_SPEEDS)[number]);
      const next = VIDEO_SPEEDS[(idx + 1) % VIDEO_SPEEDS.length];
      setVideoSpeed(next);
    };

    const handleTogglePip = async () => {
      const v = htmlVideoRef.current;
      if (!v || !("requestPictureInPicture" in v)) return;
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await v.requestPictureInPicture();
        }
      } catch {
        // Ignore if browser blocks PiP
      }
    };

    const handleToggleVideoFullscreen = () => {
      const frame = videoFrameRef.current || htmlVideoRef.current;
      if (!frame) return;
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      } else {
        void frame.requestFullscreen?.().catch(() => {});
      }
    };

    const spotifyEmbedUrl =
      activeStream?.source === "spotify" && !(spotifyConnected && spotifyProduct === "premium" && spotifySdkReady)
        ? getSpotifyEmbedUrl(activeStream)
        : null;
    const dailymotionEmbedUrl = activeStream?.source === "dailymotion" ? getDailymotionEmbedUrl(activeStream) : null;
    const vimeoEmbedUrl = activeStream?.source === "vimeo" ? getVimeoEmbedUrl(activeStream) : null;
    const peerTubeEmbedUrl = activeStream?.source === "peertube" ? getPeerTubeEmbedUrl(activeStream) : null;

    const isStageVisible = Boolean(showVisualStage && activeStream);
    const isNativeVideo = activeStream?.source === "video";
    const isDspStream = activeStream?.source === "radio" || (isNativeVideo && videoDspActive);
    const canHostControlPlay =
      activeStream?.source === "video" ||
      activeStream?.source === "radio" ||
      activeStream?.source === "youtube" ||
      activeStream?.source === "soundcloud" ||
      (activeStream?.source === "spotify" && !spotifyEmbedUrl);
    const videoPct = videoDurationSec > 0 ? Math.max(0, Math.min(100, (videoCurrentSec / videoDurationSec) * 100)) : 0;

    return (
      <>
        {/* Direct HTTPS Internet Radio <audio> routed through AmberReel Analog DSP + Stereo VU Meters */}
        <audio
          ref={radioAudioRef}
          crossOrigin="anonymous"
          onPlaying={() => {
            if (activeStreamRef.current?.source === "radio") updatePlayingState(true);
          }}
          onPause={() => {
            if (activeStreamRef.current?.source === "radio") updatePlayingState(false);
          }}
        />

        {/* Persistent Stream & HTML5 Video Stage (stays mounted offscreen when browsing other tabs so playback never drops) */}
        <div
          className={
            isStageVisible
              ? "mx-auto w-full max-w-[1440px] px-4 pt-5 sm:px-6 lg:px-8"
              : "pointer-events-none fixed -left-[9999px] -top-[9999px] h-[200px] w-[320px] opacity-0"
          }
          aria-hidden={!isStageVisible}
        >
          <div className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#F3EFE8]/[0.07]">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-[#F3EFE8] truncate">
                  {activeStream?.title || "Active Stream Stage"}
                </div>
                <div className="text-xs text-[#9A9286] truncate">
                  {activeStream?.subtitle || "Ready to stream"}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isDspStream && (
                  <>
                    <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-[#F0AE52]">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Analog EQ &amp; VU</span>
                    </div>
                    <AnalogVuMeters active={isLocalPlaying} />
                    {onOpenAnalogDeck && (
                      <button
                        type="button"
                        onClick={onOpenAnalogDeck}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] px-3 text-xs font-medium text-[#F3EFE8] hover:border-[#E59A3C]/50 whitespace-nowrap cursor-pointer"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
                        <span>Shape EQ</span>
                      </button>
                    )}
                  </>
                )}

                {canHostControlPlay && (
                  <button
                    type="button"
                    onClick={() => (isLocalPlaying ? pauseCurrent() : resumeCurrent())}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#E59A3C] px-3.5 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] whitespace-nowrap cursor-pointer"
                  >
                    {isLocalPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Play</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3">
              {/* Native HTML5 Video Player (always mounted so audio & Web Audio binding stay unbroken across tabs) */}
              <div
                ref={videoFrameRef}
                className={isNativeVideo ? "overflow-hidden rounded-lg border border-[#F3EFE8]/[0.08] bg-[#0B0A09]" : "hidden"}
              >
                <div
                  className="relative aspect-video max-h-[460px] w-full bg-[#0B0A09] cursor-pointer"
                  onClick={() => (isLocalPlaying ? pauseCurrent() : resumeCurrent())}
                >
                  <video
                    ref={htmlVideoRef}
                    playsInline
                    crossOrigin="anonymous"
                    poster={activeStream?.source === "video" ? activeStream.artworkUrl || undefined : undefined}
                    onPlaying={() => {
                      if (activeStreamRef.current?.source === "video") updatePlayingState(true);
                    }}
                    onPause={() => {
                      if (activeStreamRef.current?.source === "video") updatePlayingState(false);
                    }}
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) {
                        setVideoDurationSec(d);
                        callbacksRef.current.onProgress(e.currentTarget.currentTime || 0, d);
                      }
                    }}
                    onTimeUpdate={(e) => {
                      if (activeStreamRef.current?.source !== "video") return;
                      const cur = e.currentTarget.currentTime || 0;
                      const dur = Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0;
                      const { a, b } = videoABRef.current;
                      if (a !== null && b !== null && b > a + 0.3 && cur >= b) {
                        e.currentTarget.currentTime = a;
                        setVideoCurrentSec(a);
                        callbacksRef.current.onProgress(a, dur);
                        return;
                      }
                      setVideoCurrentSec(cur);
                      if (dur > 0) setVideoDurationSec(dur);
                      callbacksRef.current.onProgress(cur, dur);
                    }}
                    onEnded={() => {
                      if (activeStreamRef.current?.source !== "video") return;
                      if (!videoLoopRef.current) {
                        updatePlayingState(false);
                        callbacksRef.current.onStreamEnded();
                      }
                    }}
                    className="h-full w-full object-contain"
                  />
                </div>

                {/* Docked Studio HTML5 Video Transport Controls */}
                <div className="border-t border-[#F3EFE8]/[0.08] bg-[#141311] px-3 py-2.5 sm:px-4 space-y-2">
                  {/* Scrub Bar with A-B Loop Highlight */}
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Video playback position"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(videoDurationSec || 100)}
                    aria-valuenow={Math.round(videoCurrentSec)}
                    onClick={(e) => {
                      if (!htmlVideoRef.current || !videoDurationSec) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      htmlVideoRef.current.currentTime = frac * videoDurationSec;
                      setVideoCurrentSec(frac * videoDurationSec);
                    }}
                    className="relative h-2 w-full rounded-full bg-[#262420] cursor-pointer overflow-hidden"
                  >
                    {videoDurationSec > 0 && videoPointA !== null && videoPointB !== null && videoPointB > videoPointA && (
                      <div
                        className="absolute inset-y-0 bg-[#E59A3C]/35"
                        style={{
                          left: `${(videoPointA / videoDurationSec) * 100}%`,
                          width: `${((videoPointB - videoPointA) / videoDurationSec) * 100}%`,
                        }}
                      />
                    )}
                    <div
                      className="relative h-full bg-[#E59A3C] transition-[width] duration-100"
                      style={{ width: `${videoPct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => (isLocalPlaying ? pauseCurrent() : resumeCurrent())}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#E59A3C] px-3.5 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] cursor-pointer"
                      >
                        {isLocalPlaying ? (
                          <>
                            <Pause className="h-4 w-4" aria-hidden="true" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-4 w-4" aria-hidden="true" />
                            <span>Play</span>
                          </>
                        )}
                      </button>

                      {onToggleMute && (
                        <button
                          type="button"
                          onClick={onToggleMute}
                          aria-label={isMuted ? "Unmute video" : "Mute video"}
                          className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#F3EFE8]/[0.1] bg-[#1D1B19] text-[#F3EFE8] hover:border-[#E59A3C]/50 cursor-pointer"
                        >
                          {isMuted ? (
                            <VolumeX className="h-4 w-4 text-[#9A9286]" aria-hidden="true" />
                          ) : (
                            <Volume2 className="h-4 w-4 text-[#E59A3C]" aria-hidden="true" />
                          )}
                        </button>
                      )}

                      <span className="font-mono text-xs text-[#9A9286] tabular-nums whitespace-nowrap">
                        {formatTimecode(videoCurrentSec)} / {formatTimecode(videoDurationSec)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const t = htmlVideoRef.current?.currentTime ?? videoCurrentSec;
                          setVideoPointA(t);
                          if (videoPointB !== null && videoPointB <= t + 0.3) {
                            setVideoPointB(null);
                          }
                        }}
                        title="Set video loop point A"
                        className={`h-9 rounded-lg border px-2 font-mono text-[11px] tabular-nums whitespace-nowrap cursor-pointer ${
                          videoPointA !== null
                            ? "border-[#E59A3C]/65 bg-[#E59A3C]/18 text-[#F0AE52]"
                            : "border-[#F3EFE8]/[0.1] bg-[#1D1B19] text-[#9A9286] hover:text-[#F3EFE8]"
                        }`}
                      >
                        {videoPointA !== null ? `A ${formatTimecode(videoPointA)}` : "Set A"}
                      </button>

                      <button
                        type="button"
                        disabled={videoPointA === null}
                        onClick={() => {
                          const t = htmlVideoRef.current?.currentTime ?? videoCurrentSec;
                          if (videoPointA !== null && t > videoPointA + 0.3) {
                            setVideoPointB(t);
                          }
                        }}
                        title="Set video loop point B"
                        className={`h-9 rounded-lg border px-2 font-mono text-[11px] tabular-nums whitespace-nowrap disabled:opacity-40 cursor-pointer ${
                          videoPointB !== null
                            ? "border-[#E59A3C]/65 bg-[#E59A3C]/18 text-[#F0AE52]"
                            : "border-[#F3EFE8]/[0.1] bg-[#1D1B19] text-[#9A9286] hover:text-[#F3EFE8]"
                        }`}
                      >
                        {videoPointB !== null ? `B ${formatTimecode(videoPointB)}` : "Set B"}
                      </button>

                      {(videoPointA !== null || videoPointB !== null) && (
                        <button
                          type="button"
                          onClick={() => {
                            setVideoPointA(null);
                            setVideoPointB(null);
                          }}
                          aria-label="Clear video A-B loop"
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#F3EFE8]/[0.1] bg-[#1D1B19] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setVideoLoop((v) => !v)}
                        title="Loop video seamlessly"
                        className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                          videoLoop
                            ? "border-[#E59A3C]/55 bg-[#E59A3C]/15 text-[#F0AE52]"
                            : "border-[#F3EFE8]/[0.1] bg-[#1D1B19] text-[#9A9286] hover:text-[#F3EFE8]"
                        }`}
                      >
                        <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{videoLoop ? "Loop On" : "Loop"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCycleSpeed}
                        title="Playback speed"
                        className="h-9 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#1D1B19] px-2.5 font-mono text-xs text-[#F3EFE8] hover:border-[#E59A3C]/50 tabular-nums cursor-pointer"
                      >
                        {videoSpeed}x
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleTogglePip()}
                        title="Picture-in-Picture"
                        aria-label="Picture-in-Picture"
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#F3EFE8]/[0.1] bg-[#1D1B19] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
                      >
                        <PictureInPicture2 className="h-4 w-4" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleVideoFullscreen}
                        title="Fullscreen video"
                        aria-label="Fullscreen video"
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#F3EFE8]/[0.1] bg-[#1D1B19] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
                      >
                        <Maximize2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* YouTube IFrame Player Container (always mounted to preserve live playback across tabs) */}
              <div
                className={
                  activeStream?.source === "youtube"
                    ? "aspect-video max-h-[380px] w-full overflow-hidden rounded-lg bg-[#0C0B0A]"
                    : "hidden"
                }
              >
                <div ref={ytContainerRef} className="h-full w-full" />
              </div>

              {/* Dailymotion Official Embed Player */}
              {dailymotionEmbedUrl && (
                <div className="aspect-video max-h-[420px] w-full overflow-hidden rounded-lg bg-[#0C0B0A]">
                  <iframe
                    key={dailymotionEmbedUrl}
                    title={`Dailymotion player — ${activeStream?.title || "Dailymotion"}`}
                    src={dailymotionEmbedUrl}
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full border-0"
                  />
                </div>
              )}

              {/* Vimeo Official Embed Player */}
              {vimeoEmbedUrl && (
                <div className="aspect-video max-h-[420px] w-full overflow-hidden rounded-lg bg-[#0C0B0A]">
                  <iframe
                    key={vimeoEmbedUrl}
                    title={`Vimeo player — ${activeStream?.title || "Vimeo"}`}
                    src={vimeoEmbedUrl}
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full border-0"
                  />
                </div>
              )}

              {/* PeerTube Federated Video Embed */}
              {peerTubeEmbedUrl && (
                <div className="aspect-video max-h-[420px] w-full overflow-hidden rounded-lg bg-[#0C0B0A]">
                  <iframe
                    key={peerTubeEmbedUrl}
                    title={`PeerTube player — ${activeStream?.title || "PeerTube"}`}
                    src={peerTubeEmbedUrl}
                    sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full border-0"
                  />
                </div>
              )}

              {/* SoundCloud Widget IFrame */}
              {activeStream?.source === "soundcloud" && scEmbedSrc && (
                <iframe
                  ref={scIframeRef}
                  title={`SoundCloud player — ${activeStream.title}`}
                  src={scEmbedSrc}
                  allow="autoplay"
                  className="h-[166px] w-full rounded-lg border-0 bg-[#121110]"
                />
              )}

              {/* Spotify Embed Fallback (when unauthenticated or non-Premium) */}
              {spotifyEmbedUrl && (
                <iframe
                  title={`Spotify player — ${activeStream?.title || "Spotify"}`}
                  src={spotifyEmbedUrl}
                  allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                  className="h-[152px] w-full rounded-lg border-0 bg-[#121110]"
                />
              )}

              {/* Spotify Premium SDK or Live Radio Visual Card */}
              {(activeStream?.source === "radio" ||
                (activeStream?.source === "spotify" && !spotifyEmbedUrl)) && (
                <div className="flex items-center gap-4 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] p-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-[#E59A3C]/35 bg-[#E59A3C]/12 text-[#F0AE52]">
                    {activeStream.artworkUrl ? (
                      <img
                        src={activeStream.artworkUrl}
                        alt={activeStream.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full rounded-lg object-cover"
                      />
                    ) : (
                      <Radio className="h-6 w-6" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#F3EFE8] truncate">{activeStream.title}</div>
                    <div className="mt-0.5 text-xs text-[#9A9286]">
                      {activeStream.source === "radio"
                        ? "Live HTTPS broadcast active on AmberReel's analog console. Adjust 3-band EQ, tape warmth, reverb, or foley anytime."
                        : "Streaming natively through AmberReel Studio Spotify Connect device."}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </>
    );
  }
);
