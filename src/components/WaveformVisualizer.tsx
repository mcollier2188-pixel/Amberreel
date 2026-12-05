import { useEffect, useRef } from "react";
import { studioAudio } from "../lib/audioEngine";

interface WaveformVisualizerProps {
  peaks: number[];
  progress: number; // 0 to 1
  trimStartFraction?: number; // 0 to 1
  trimEndFraction?: number; // 0 to 1
  isPlaying: boolean;
  isFoleyPlaying: boolean;
  hasTrack: boolean;
  onSeek: (fraction: number) => void;
}

export function WaveformVisualizer({
  peaks,
  progress,
  trimStartFraction = 0,
  trimEndFraction = 1,
  isPlaying,
  isFoleyPlaying,
  hasTrack,
  onSeek,
}: WaveformVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressRef = useRef(progress);
  const trimStartRef = useRef(trimStartFraction);
  const trimEndRef = useRef(trimEndFraction);
  const peaksRef = useRef(peaks);
  const activeRef = useRef(isPlaying || isFoleyPlaying);
  const hasTrackRef = useRef(hasTrack);

  progressRef.current = progress;
  trimStartRef.current = trimStartFraction;
  trimEndRef.current = trimEndFraction;
  peaksRef.current = peaks;
  activeRef.current = isPlaying || isFoleyPlaying;
  hasTrackRef.current = hasTrack;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let animId = 0;
    let freqData: Uint8Array<ArrayBuffer> | null = null;
    let timeData: Uint8Array<ArrayBuffer> | null = null;

    const renderFrame = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width > 0 && height > 0) {
        if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
          canvas.width = Math.floor(width * dpr);
          canvas.height = Math.floor(height * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const tStart = Math.max(0, Math.min(0.98, trimStartRef.current));
        const tEnd = Math.max(tStart + 0.02, Math.min(1, trimEndRef.current));
        const isTrimmed = hasTrackRef.current && (tStart > 0.005 || tEnd < 0.995);

        // Highlight active trimmed loop region
        if (isTrimmed) {
          const sx = tStart * width;
          const ex = tEnd * width;
          ctx.fillStyle = "rgba(229, 154, 60, 0.08)";
          ctx.fillRect(sx, 2, ex - sx, height - 4);
        }

        // Subtle center grid line
        ctx.strokeStyle = "rgba(243, 239, 232, 0.05)";
        ctx.lineWidth = 1;
        const midY = height / 2;
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(width, midY);
        ctx.stroke();

        const analyser = studioAudio.getAnalyser();
        if (analyser && activeRef.current && !prefersReducedMotion) {
          if (!freqData || freqData.length !== analyser.frequencyBinCount) {
            freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
            timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
          }
          analyser.getByteFrequencyData(freqData);
          if (timeData) {
            analyser.getByteTimeDomainData(timeData);
          }
        }

        const bars = peaksRef.current.length > 0 ? peaksRef.current : Array.from({ length: 84 }, () => 0.14);
        const barCount = bars.length;
        const gap = 2.5;
        const barW = Math.max(2, (width - gap * (barCount - 1)) / barCount);
        const curProgress = Math.max(0, Math.min(1, progressRef.current));

        for (let i = 0; i < barCount; i++) {
          const x = i * (barW + gap);
          const ratio = i / barCount;
          let amp = bars[i];

          if (freqData && activeRef.current && !prefersReducedMotion) {
            const binIdx = Math.min(freqData.length - 1, Math.floor(ratio * (freqData.length * 0.72)));
            const liveVal = freqData[binIdx] / 255;
            amp = hasTrackRef.current
              ? Math.min(1, bars[i] * 0.65 + liveVal * 0.55)
              : Math.max(0.08, liveVal * 0.85);
          }

          const barHeight = Math.max(4, amp * (height - 20));
          const y = midY - barHeight / 2;
          const outsideTrim = isTrimmed && (ratio < tStart || ratio > tEnd);

          if (outsideTrim) {
            ctx.fillStyle = "rgba(243, 239, 232, 0.07)";
          } else if (hasTrackRef.current && ratio <= curProgress && ratio >= tStart) {
            ctx.fillStyle = "#E59A3C";
          } else if (!hasTrackRef.current && activeRef.current) {
            ctx.fillStyle = "rgba(229, 154, 60, 0.58)";
          } else {
            ctx.fillStyle = "rgba(243, 239, 232, 0.21)";
          }

          ctx.beginPath();
          ctx.roundRect(x, y, barW, barHeight, 1.5);
          ctx.fill();
        }

        // Live oscilloscope trace overlay
        if (timeData && activeRef.current && !prefersReducedMotion) {
          ctx.strokeStyle = "rgba(240, 174, 82, 0.4)";
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          const sliceWidth = width / timeData.length;
          for (let i = 0; i < timeData.length; i++) {
            const v = (timeData[i] - 128) / 128;
            const y = midY + v * (height * 0.34);
            if (i === 0) ctx.moveTo(0, y);
            else ctx.lineTo(i * sliceWidth, y);
          }
          ctx.stroke();
        }

        // Trim In / Out vertical markers
        if (isTrimmed) {
          const sx = Math.max(1, tStart * width);
          const ex = Math.min(width - 2, tEnd * width);
          ctx.fillStyle = "#F0AE52";
          ctx.fillRect(sx, 2, 2, height - 4);
          ctx.fillRect(ex, 2, 2, height - 4);
          ctx.fillRect(sx, 2, 8, 3);
          ctx.fillRect(ex - 6, 2, 8, 3);
        }

        // Playhead hairline
        if (hasTrackRef.current) {
          const headX = Math.max(1, Math.min(width - 1, curProgress * width));
          ctx.fillStyle = "#F3EFE8";
          ctx.fillRect(headX - 1, 6, 2, height - 12);
        }
      }

      animId = window.requestAnimationFrame(renderFrame);
    };

    animId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(animId);
  }, []);

  const isScrubbingRef = useRef(false);

  const handlePointer = (clientX: number, target: HTMLCanvasElement) => {
    if (!hasTrack) return;
    const rect = target.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(fraction);
  };

  return (
    <div className="relative h-28 w-full select-none">
      <canvas
        ref={canvasRef}
        role="slider"
        aria-label="Track playback waveform"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        tabIndex={hasTrack ? 0 : -1}
        onPointerDown={(e) => {
          if (!hasTrack) return;
          isScrubbingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          handlePointer(e.clientX, e.currentTarget);
        }}
        onPointerMove={(e) => {
          if (!hasTrack || !isScrubbingRef.current) return;
          handlePointer(e.clientX, e.currentTarget);
        }}
        onPointerUp={(e) => {
          if (isScrubbingRef.current) {
            isScrubbingRef.current = false;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }
        }}
        onPointerCancel={() => {
          isScrubbingRef.current = false;
        }}
        onKeyDown={(e) => {
          if (!hasTrack) return;
          if (e.key === "ArrowRight") onSeek(Math.min(1, progress + 0.05));
          if (e.key === "ArrowLeft") onSeek(Math.max(0, progress - 0.05));
        }}
        className={`h-full w-full touch-none rounded-md ${hasTrack ? "cursor-ew-resize" : "cursor-default"} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E59A3C]`}
      />
    </div>
  );
}
