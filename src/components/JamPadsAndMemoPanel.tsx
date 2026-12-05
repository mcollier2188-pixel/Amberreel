import { useCallback, useEffect, useRef, useState } from "react";
import { Disc3, Keyboard, Mic, Square, Volume2 } from "lucide-react";
import { formatTimecode } from "../lib/api";
import { studioAudio } from "../lib/audioEngine";
import type { JamPadId } from "../types/studio";

interface JamPadsAndMemoPanelProps {
  onSaveMicMemo: (blob: Blob, title: string, durationSec: number) => Promise<void>;
  onError: (message: string) => void;
}

interface PadSpec {
  id: JamPadId;
  label: string;
  sublabel: string;
  keyCode: string;
  keyLabel: string;
  bank: "chord" | "drum";
}

const PAD_SPECS: PadSpec[] = [
  { id: "chord-1", label: "Dm9", sublabel: "Rhodes", keyCode: "KeyQ", keyLabel: "Q", bank: "chord" },
  { id: "chord-2", label: "G13", sublabel: "Rhodes", keyCode: "KeyW", keyLabel: "W", bank: "chord" },
  { id: "chord-3", label: "Cmaj9", sublabel: "Rhodes", keyCode: "KeyE", keyLabel: "E", bank: "chord" },
  { id: "chord-4", label: "Am9", sublabel: "Rhodes", keyCode: "KeyR", keyLabel: "R", bank: "chord" },
  { id: "kick", label: "Sub Kick", sublabel: "Drum", keyCode: "KeyA", keyLabel: "A", bank: "drum" },
  { id: "snare", label: "Dust Snare", sublabel: "Drum", keyCode: "KeyS", keyLabel: "S", bank: "drum" },
  { id: "hat", label: "Vinyl Hat", sublabel: "Drum", keyCode: "KeyD", keyLabel: "D", bank: "drum" },
  { id: "rim", label: "Wood Rim", sublabel: "Drum", keyCode: "KeyF", keyLabel: "F", bank: "drum" },
];

export function JamPadsAndMemoPanel({ onSaveMicMemo, onError }: JamPadsAndMemoPanelProps) {
  const [padVolume, setPadVolume] = useState<number>(82);
  const [keyboardArmed, setKeyboardArmed] = useState<boolean>(false);
  const [activePads, setActivePads] = useState<Record<string, boolean>>({});

  // Mic Memo Recorder state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isSavingMemo, setIsSavingMemo] = useState<boolean>(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState<number>(0);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [memoTitle, setMemoTitle] = useState<string>("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const padTimersRef = useRef<Record<string, number>>({});

  const firePad = useCallback(
    (padId: JamPadId) => {
      studioAudio.triggerJamPad(padId, padVolume);
      setActivePads((prev) => ({ ...prev, [padId]: true }));
      if (padTimersRef.current[padId]) {
        window.clearTimeout(padTimersRef.current[padId]);
      }
      padTimersRef.current[padId] = window.setTimeout(() => {
        setActivePads((prev) => ({ ...prev, [padId]: false }));
      }, 150);
    },
    [padVolume]
  );

  // Optional keyboard pad performance (Q/W/E/R + A/S/D/F) when armed
  useEffect(() => {
    if (!keyboardArmed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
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
      const match = PAD_SPECS.find((p) => p.keyCode === e.code);
      if (match) {
        e.preventDefault();
        firePad(match.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [keyboardArmed, firePad]);

  const cleanupMicResources = useCallback(() => {
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterCtxRef.current) {
      void meterCtxRef.current.close().catch(() => {});
      meterCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupMicResources();
      Object.values(padTimersRef.current).forEach((id) => window.clearTimeout(id));
    };
  }, [cleanupMicResources]);

  const startRecording = async () => {
    if (isRecording || isSavingMemo) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onError("Microphone recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      chunksRef.current = [];

      // Isolated AudioContext analyser for smooth live input metering
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const mCtx = new AudioCtx();
      meterCtxRef.current = mCtx;
      const src = mCtx.createMediaStreamSource(stream);
      const analyser = mCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);

      const pumpMeter = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const norm = (buf[i] - 128) / 128;
          sum += norm * norm;
        }
        const rms = Math.sqrt(sum / buf.length);
        setMicLevel(Math.min(100, Math.round(rms * 260)));
        meterRafRef.current = requestAnimationFrame(pumpMeter);
      };
      meterRafRef.current = requestAnimationFrame(pumpMeter);

      const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
      const supportedMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const recorder = supportedMime ? new MediaRecorder(stream, { mimeType: supportedMime }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const elapsed = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const mimeType = recorder.mimeType || supportedMime || "audio/webm";
        const recordedBlob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        cleanupMicResources();
        setIsRecording(false);
        setRecordElapsedSec(0);

        if (recordedBlob.size > 0) {
          setIsSavingMemo(true);
          const cleanTitle = memoTitle.trim() || `Voice Memo ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
          void onSaveMicMemo(recordedBlob, cleanTitle, elapsed)
            .then(() => {
              setMemoTitle("");
            })
            .finally(() => {
              setIsSavingMemo(false);
            });
        }
      };

      recordStartRef.current = Date.now();
      setRecordElapsedSec(0);
      setIsRecording(true);
      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        setRecordElapsedSec(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 250);
    } catch {
      cleanupMicResources();
      setIsRecording(false);
      onError("Microphone permission was denied or no microphone was detected.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      cleanupMicResources();
      setIsRecording(false);
    }
  };

  return (
    <section
      aria-label="Lo-Fi Jam Pads and Mic Memo Recorder"
      className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#F3EFE8]/[0.07]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3EFE8]">Lo-Fi Jam Pads &amp; Mic Memo</h2>
          <p className="mt-0.5 text-xs text-[#9A9286]">
            Tap warm Rhodes chords and dusty drums live through analog EQ &amp; reverb, or record a quick voice memo straight to the deck.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={keyboardArmed}
            onClick={() => setKeyboardArmed((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              keyboardArmed
                ? "border-[#E59A3C]/65 bg-[#E59A3C]/18 text-[#F0AE52]"
                : "border-[#F3EFE8]/[0.1] bg-[#23211E] text-[#9A9286] hover:text-[#F3EFE8]"
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{keyboardArmed ? "Keys Q–R / A–F Armed" : "Arm Keyboard"}</span>
          </button>
        </div>
      </div>

      {/* 8-Pad Lo-Fi Sampler Grid */}
      <div className="mt-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A9286]">
            <Disc3 className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
            <span>Top Row: Rhodes Chords · Bottom Row: Lo-Fi Drums</span>
          </span>

          <div className="flex items-center gap-2 w-36 sm:w-44">
            <Volume2 className="h-3.5 w-3.5 text-[#9A9286] shrink-0" aria-hidden="true" />
            <input
              type="range"
              min={15}
              max={100}
              value={padVolume}
              aria-label="Jam pad volume"
              onChange={(e) => setPadVolume(Number(e.target.value))}
              className="studio-fader w-full"
            />
            <span className="font-mono text-[11px] text-[#9A9286] tabular-nums w-8 text-right">{padVolume}%</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {PAD_SPECS.map((pad) => {
            const hit = Boolean(activePads[pad.id]);
            const isChord = pad.bank === "chord";
            return (
              <button
                key={pad.id}
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  firePad(pad.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    firePad(pad.id);
                  }
                }}
                style={{ touchAction: "manipulation" }}
                className={`relative flex min-h-[72px] flex-col items-start justify-between rounded-lg border p-3 text-left transition-all select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C] ${
                  hit
                    ? "scale-[0.97] border-[#E59A3C] bg-[#E59A3C]/24 text-[#F3EFE8]"
                    : isChord
                      ? "border-[#E59A3C]/25 bg-[#121110] text-[#F3EFE8] hover:border-[#E59A3C]/55 hover:bg-[#23211E]"
                      : "border-[#F3EFE8]/[0.1] bg-[#121110] text-[#F3EFE8] hover:border-[#F3EFE8]/30 hover:bg-[#23211E]"
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-[#9A9286]">{pad.sublabel}</span>
                  <span className="font-mono text-[10px] text-[#9A9286]/80">{pad.keyLabel}</span>
                </div>
                <span className="font-display text-sm font-semibold text-[#F3EFE8]">{pad.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Microphone Voice Memo Recorder Strip */}
      <div className="mt-5 rounded-lg border border-[#F3EFE8]/[0.08] bg-[#121110] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${isRecording ? "bg-[#D65A5A] animate-pulse" : "bg-[#9A9286]/40"}`}
                aria-hidden="true"
              />
              <span className="text-xs font-semibold text-[#F3EFE8]">
                {isRecording ? `Recording Mic Memo · ${formatTimecode(recordElapsedSec)}` : "Microphone Memo Recorder"}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                maxLength={80}
                value={memoTitle}
                disabled={isRecording || isSavingMemo}
                onChange={(e) => setMemoTitle(e.target.value)}
                placeholder="Optional take title (e.g. Guitar Idea, Vocal Hook)"
                className="h-9 flex-1 min-w-[200px] rounded-lg border border-[#F3EFE8]/[0.1] bg-[#1A1917] px-3 text-xs text-[#F3EFE8] placeholder:text-[#9A9286]/65 focus:border-[#E59A3C] focus:outline-none disabled:opacity-60"
              />

              {isRecording ? (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D65A5A] px-4 text-xs font-semibold text-white hover:bg-[#E06D6D] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Stop &amp; Save to Deck</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSavingMemo}
                  onClick={() => void startRecording()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E59A3C] px-4 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isSavingMemo ? "Saving Memo..." : "Record Mic Memo"}</span>
                </button>
              )}
            </div>

            {/* Live Input Level Bar */}
            {isRecording && (
              <div className="mt-2.5 flex items-center gap-2.5">
                <span className="text-[11px] font-mono text-[#9A9286]">IN</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#23211E]">
                  <div
                    className="h-full bg-[#E59A3C] transition-[width] duration-75"
                    style={{ width: `${Math.max(4, micLevel)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
