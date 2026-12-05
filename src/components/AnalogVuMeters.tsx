import { useEffect, useRef } from "react";
import { studioAudio } from "../lib/audioEngine";

interface AnalogVuMetersProps {
  active: boolean;
}

function dbToNormalized(db: number): number {
  // Map -26 dB .. +3 dB into 0..1 VU arc range
  const clamped = Math.max(-26, Math.min(3, db));
  return (clamped + 26) / 29;
}

function drawSingleMeter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: "L" | "R",
  normLevel: number,
  isPeakHot: boolean
) {
  // Warm recessed backlit meter window
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 5);
  const bgGrad = ctx.createLinearGradient(x, y, x, y + h);
  bgGrad.addColorStop(0, "#1D1710");
  bgGrad.addColorStop(1, "#120F0C");
  ctx.fillStyle = bgGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(229, 154, 60, 0.22)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.clip();

  // Warm tungsten filament glow
  const cx = x + w * 0.5;
  const pivotY = y + h * 1.18;
  const radius = Math.min(w * 0.52, h * 0.94);

  const glow = ctx.createRadialGradient(cx, y + h * 0.25, 2, cx, y + h * 0.45, w * 0.6);
  glow.addColorStop(0, "rgba(229, 154, 60, 0.16)");
  glow.addColorStop(1, "rgba(229, 154, 60, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);

  const minAngle = -Math.PI * 0.77; // -48 deg from vertical
  const maxAngle = -Math.PI * 0.23; // +48 deg from vertical
  const zeroNorm = (0 + 26) / 29; // ~0.896 (0 dB redline)
  const zeroAngle = minAngle + zeroNorm * (maxAngle - minAngle);

  // Calibrated VU scale arc (amber below 0dB, crimson above 0dB)
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, pivotY, radius, minAngle, zeroAngle);
  ctx.strokeStyle = "rgba(240, 174, 82, 0.65)";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, pivotY, radius, zeroAngle, maxAngle);
  ctx.strokeStyle = "#D65A5A";
  ctx.stroke();

  // Tick marks (-20, -10, -5, 0, +3)
  const ticks = [-20, -10, -5, 0, 3];
  ticks.forEach((db) => {
    const n = dbToNormalized(db);
    const ang = minAngle + n * (maxAngle - minAngle);
    const inner = radius - 5;
    const outer = radius + 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * inner, pivotY + Math.sin(ang) * inner);
    ctx.lineTo(cx + Math.cos(ang) * outer, pivotY + Math.sin(ang) * outer);
    ctx.strokeStyle = db >= 0 ? "#D65A5A" : "rgba(243, 239, 232, 0.45)";
    ctx.lineWidth = db === 0 ? 1.4 : 1;
    ctx.stroke();
  });

  // Channel label + VU stamp
  ctx.fillStyle = "rgba(243, 239, 232, 0.52)";
  ctx.font = "600 9px 'JetBrains Mono', monospace";
  ctx.textAlign = "left";
  ctx.fillText(label, x + 7, y + 12);

  ctx.textAlign = "right";
  ctx.fillStyle = isPeakHot ? "#D65A5A" : "rgba(240, 174, 82, 0.55)";
  ctx.fillText(isPeakHot ? "PEAK" : "VU", x + w - 7, y + 12);

  // Ballistic VU needle
  const clamped = Math.max(0, Math.min(1, normLevel));
  const needleAngle = minAngle + clamped * (maxAngle - minAngle);
  const needleLen = radius + 3;

  ctx.beginPath();
  ctx.moveTo(cx, pivotY);
  ctx.lineTo(cx + Math.cos(needleAngle) * needleLen, pivotY + Math.sin(needleAngle) * needleLen);
  ctx.strokeStyle = isPeakHot ? "#F08A8A" : "#F3EFE8";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Pivot cap
  ctx.beginPath();
  ctx.arc(cx, pivotY - 2, 4, 0, Math.PI * 2);
  ctx.fillStyle = "#2A2724";
  ctx.fill();

  ctx.restore();
}

export function AnalogVuMeters({ active }: AnalogVuMetersProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let animId = 0;
    let smoothL = 0;
    let smoothR = 0;
    let peakHoldL = 0;
    let peakHoldR = 0;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w > 0 && h > 0) {
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        let targetL = 0;
        let targetR = 0;
        let hotL = false;
        let hotR = false;

        if (activeRef.current && !prefersReducedMotion) {
          const levels = studioAudio.getStereoLevels();
          targetL = dbToNormalized(levels.leftDb);
          targetR = dbToNormalized(levels.rightDb);
          if (levels.leftPeak >= 0.92) peakHoldL = 18;
          if (levels.rightPeak >= 0.92) peakHoldR = 18;
        }

        // Authentic VU ballistics: crisp attack, smooth analog falloff
        smoothL += (targetL - smoothL) * (targetL > smoothL ? 0.34 : 0.14);
        smoothR += (targetR - smoothR) * (targetR > smoothR ? 0.34 : 0.14);
        if (peakHoldL > 0) {
          hotL = true;
          peakHoldL--;
        }
        if (peakHoldR > 0) {
          hotR = true;
          peakHoldR--;
        }

        const gap = 8;
        const meterW = (w - gap) / 2;
        drawSingleMeter(ctx, 0, 0, meterW, h, "L", smoothL, hotL);
        drawSingleMeter(ctx, meterW + gap, 0, meterW, h, "R", smoothR, hotR);
      }
      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(animId);
  }, []);

  return (
    <div className="h-12 w-full sm:w-56 shrink-0" aria-label="Stereo analog VU output meters">
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
}
