import { useEffect, useRef } from "react";
import { studioAudio } from "../lib/audioEngine";
import type { VisualizerMode } from "../types/studio";

interface AudioReactiveCanvasProps {
  mode: VisualizerMode;
  isActive: boolean;
}

export function AudioReactiveCanvas({ mode, isActive }: AudioReactiveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (mode === "off") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const freqData = new Uint8Array(new ArrayBuffer(256));
    const waveData = new Uint8Array(new ArrayBuffer(512));
    let rafId = 0;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const draw = (timeMs: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const hasFreq = studioAudio.getFrequencyData(freqData);
      const hasWave = studioAudio.getWaveformData(waveData);
      const t = timeMs * 0.001;

      // Measure real audio energy; if silent/cross-origin iframe, fall back to gentle breathing ambient motion
      let energy = 0;
      if (hasFreq) {
        for (let i = 0; i < 64; i++) energy += freqData[i];
        energy = energy / (64 * 255);
      }
      const useFallback = !hasFreq || (isActive && energy < 0.008);

      if (mode === "bars") {
        const barCount = Math.min(64, Math.max(28, Math.floor(w / 22)));
        const gap = 4;
        const totalW = Math.min(w * 0.86, barCount * 16);
        const barW = Math.max(3, (totalW - gap * (barCount - 1)) / barCount);
        const startX = (w - totalW) / 2;
        const baseY = h - 135;

        for (let i = 0; i < barCount; i++) {
          let norm = 0.08;
          if (!useFallback && hasFreq) {
            const bin = Math.min(180, Math.floor((i / barCount) * 140));
            norm = Math.max(0.05, freqData[bin] / 255);
          } else {
            const wave = Math.sin(t * 1.9 + i * 0.28) * 0.5 + 0.5;
            const wave2 = Math.cos(t * 0.85 - i * 0.14) * 0.5 + 0.5;
            norm = (isActive ? 0.16 : 0.05) + wave * wave2 * (isActive ? 0.34 : 0.07);
          }

          const barH = norm * Math.min(155, h * 0.22);
          const x = startX + i * (barW + gap);
          const grad = ctx.createLinearGradient(0, baseY - barH, 0, baseY);
          grad.addColorStop(0, "rgba(240, 174, 82, 0.72)");
          grad.addColorStop(1, "rgba(229, 154, 60, 0.12)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, baseY - barH, barW, barH, 3);
          ctx.fill();
        }
      } else if (mode === "scope") {
        ctx.lineWidth = 2;
        ctx.strokeStyle = "rgba(240, 174, 82, 0.55)";
        ctx.beginPath();
        const midY = h * 0.5;
        const points = 180;
        for (let i = 0; i < points; i++) {
          const x = (i / (points - 1)) * w;
          let sample = 0;
          if (!useFallback && hasWave) {
            const idx = Math.floor((i / points) * waveData.length);
            sample = (waveData[idx] - 128) / 128;
          } else {
            const amp = isActive ? 0.22 : 0.05;
            sample =
              (Math.sin(t * 2.4 + i * 0.09) * 0.6 + Math.sin(t * 1.1 + i * 0.04) * 0.4) * amp;
          }
          const y = midY + sample * Math.min(140, h * 0.2);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (mode === "halo") {
        const cx = w * 0.5;
        const cy = h * 0.46;
        const pulse = useFallback
          ? (isActive ? 0.14 : 0.04) * (Math.sin(t * 1.6) * 0.5 + 0.5)
          : energy * 0.55;
        const baseR = Math.min(w, h) * 0.22;

        for (let ring = 0; ring < 3; ring++) {
          const r = baseR + ring * 44 + pulse * (75 + ring * 25);
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(229, 154, 60, ${(0.22 - ring * 0.055 + pulse * 0.22).toFixed(3)})`;
          ctx.lineWidth = ring === 0 ? 2 : 1.25;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [mode, isActive]);

  if (mode === "off") return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
