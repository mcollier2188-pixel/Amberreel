import { useEffect, useRef } from "react";

interface MediaSessionSyncOptions {
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  onPlay: () => void;
  onPause: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSeekTo?: (seconds: number) => void;
}

export function useMediaSession({
  title,
  artist,
  album,
  artworkUrl,
  isPlaying,
  currentTime,
  duration,
  playbackRate,
  onPlay,
  onPause,
  onPrev,
  onNext,
  onSeekTo,
}: MediaSessionSyncOptions) {
  const handlersRef = useRef({ onPlay, onPause, onPrev, onNext, onSeekTo, currentTime, duration });
  handlersRef.current = { onPlay, onPause, onPrev, onNext, onSeekTo, currentTime, duration };

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      const artwork: MediaImage[] = artworkUrl
        ? [
            { src: artworkUrl, sizes: "512x512" },
            { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png" },
          ]
        : [
            { src: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
            { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png" },
          ];
      ms.metadata = new MediaMetadata({
        title: title || "AmberReel Studio",
        artist: artist || "AmberReel",
        album: album || "AmberReel Private Studio",
        artwork,
      });
    } catch {
      // Ignore browsers with partial MediaMetadata support
    }
  }, [title, artist, album, artworkUrl]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    } catch {
      // Ignore
    }
  }, [isPlaying]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    if (typeof ms.setPositionState === "function" && Number.isFinite(duration) && duration > 0) {
      try {
        ms.setPositionState({
          duration,
          playbackRate: Math.max(0.5, Math.min(2, playbackRate || 1)),
          position: Math.max(0, Math.min(duration, currentTime || 0)),
        });
      } catch {
        // Ignore invalid transient position state
      }
    }
  }, [currentTime, duration, playbackRate]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const safeBind = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported action on this browser
      }
    };

    safeBind("play", () => handlersRef.current.onPlay());
    safeBind("pause", () => handlersRef.current.onPause());
    safeBind("previoustrack", () => handlersRef.current.onPrev?.());
    safeBind("nexttrack", () => handlersRef.current.onNext?.());
    safeBind("seekbackward", (details) => {
      const offset = details.seekOffset || 10;
      const next = Math.max(0, handlersRef.current.currentTime - offset);
      handlersRef.current.onSeekTo?.(next);
    });
    safeBind("seekforward", (details) => {
      const offset = details.seekOffset || 10;
      const dur = handlersRef.current.duration;
      const next = dur > 0 ? Math.min(dur, handlersRef.current.currentTime + offset) : handlersRef.current.currentTime + offset;
      handlersRef.current.onSeekTo?.(next);
    });
    safeBind("seekto", (details) => {
      if (typeof details.seekTime === "number") {
        handlersRef.current.onSeekTo?.(details.seekTime);
      }
    });

    return () => {
      safeBind("play", null);
      safeBind("pause", null);
      safeBind("previoustrack", null);
      safeBind("nexttrack", null);
      safeBind("seekbackward", null);
      safeBind("seekforward", null);
      safeBind("seekto", null);
    };
  }, []);
}
