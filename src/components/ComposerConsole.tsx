import { useRef, useState } from "react";
import { FolderOpen, ImagePlus, Loader2, Minus, Plus, RefreshCw, Shuffle, Sparkles, X } from "lucide-react";
import { CURATED_SCENES, INSTRUMENT_OPTIONS, MOOD_PRESETS } from "../data/studioPresets";
import type { CuratedScene, SceneImageAttachment, TrackLengthMode } from "../types/studio";

interface ComposerConsoleProps {
  moodId: string;
  bpm: number;
  instruments: string[];
  lengthMode: TrackLengthMode;
  variationCount: 1 | 2 | 3;
  autoGenerateCover: boolean;
  customPrompt: string;
  titleHint: string;
  instrumentalOnly: boolean;
  sceneAttachment: SceneImageAttachment | null;
  isAnalyzingScene: boolean;
  isPickingDriveScene: boolean;
  isGenerating: boolean;
  generationProgressLabel: string;
  generationElapsedSec: number;
  sceneSectionRef: React.RefObject<HTMLDivElement | null>;
  onSelectMood: (moodId: string) => void;
  onChangeBpm: (bpm: number) => void;
  onToggleInstrument: (instrumentId: string) => void;
  onChangeLengthMode: (mode: TrackLengthMode) => void;
  onChangeVariationCount: (count: 1 | 2 | 3) => void;
  onToggleAutoCover: () => void;
  onChangeCustomPrompt: (value: string) => void;
  onChangeTitleHint: (value: string) => void;
  onToggleInstrumentalOnly: () => void;
  onUploadSceneFile: (file: File) => void;
  onPickDriveScene: () => void;
  onSelectCuratedScene: (scene: CuratedScene) => void;
  onRemoveScene: () => void;
  onReanalyzeScene: () => void;
  onSurpriseRecipe: () => void;
  onGenerate: () => void;
}

function getTempoFeel(bpm: number): string {
  if (bpm <= 70) return "Slow Drift";
  if (bpm <= 82) return "Deep Study";
  if (bpm <= 96) return "Head-Nodding";
  return "Upbeat Groove";
}

export function ComposerConsole({
  moodId,
  bpm,
  instruments,
  lengthMode,
  variationCount,
  autoGenerateCover,
  customPrompt,
  titleHint,
  instrumentalOnly,
  sceneAttachment,
  isAnalyzingScene,
  isPickingDriveScene,
  isGenerating,
  generationProgressLabel,
  generationElapsedSec,
  sceneSectionRef,
  onSelectMood,
  onChangeBpm,
  onToggleInstrument,
  onChangeLengthMode,
  onChangeVariationCount,
  onToggleAutoCover,
  onChangeCustomPrompt,
  onChangeTitleHint,
  onToggleInstrumentalOnly,
  onUploadSceneFile,
  onPickDriveScene,
  onSelectCuratedScene,
  onRemoveScene,
  onReanalyzeScene,
  onSurpriseRecipe,
  onGenerate,
}: ComposerConsoleProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tapTimestampsRef = useRef<number[]>([]);
  const [tapPulse, setTapPulse] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimestampsRef.current;
    if (recent.length > 0 && now - recent[recent.length - 1] > 2000) {
      tapTimestampsRef.current = [now];
    } else {
      tapTimestampsRef.current = [...recent.slice(-4), now];
    }

    setTapPulse(true);
    window.setTimeout(() => setTapPulse(false), 140);

    const taps = tapTimestampsRef.current;
    if (taps.length >= 2) {
      let intervalSum = 0;
      for (let i = 1; i < taps.length; i++) {
        intervalSum += taps[i] - taps[i - 1];
      }
      const avgMs = intervalSum / (taps.length - 1);
      if (avgMs > 0) {
        const computedBpm = Math.round(60000 / avgMs);
        onChangeBpm(Math.max(60, Math.min(120, computedBpm)));
      }
    }
  };

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    onUploadSceneFile(file);
  };

  return (
    <aside
      aria-label="Soundtrack Composer Console"
      className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5"
    >
      {/* Header + Format Segmented Control */}
      <div className="pb-4 border-b border-[#F3EFE8]/[0.07]">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-xl font-semibold text-[#F3EFE8]">Compose Tape</h1>
          <button
            type="button"
            onClick={onSurpriseRecipe}
            title="Randomize mood, tempo, instruments & ambient foley"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] px-2.5 text-xs font-medium text-[#F0AE52] transition-colors hover:border-[#E59A3C]/50 hover:bg-[#23211E] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C]"
          >
            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Surprise</span>
          </button>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#9A9286]">
          Dial in mood, tempo, instruments, and A/B/C takes—or drop a scene photo—to generate royalty-free masters.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] p-1">
          <button
            type="button"
            onClick={() => onChangeLengthMode("clip")}
            className={`rounded-md px-3 py-2 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C] ${
              lengthMode === "clip"
                ? "bg-[#23211E] text-[#F3EFE8]"
                : "text-[#9A9286] hover:text-[#F3EFE8]"
            }`}
          >
            <div className="text-xs font-semibold whitespace-nowrap">30s Seamless Loop</div>
            <div className="mt-0.5 text-[11px] text-[#9A9286] whitespace-nowrap">Fast loop · Lyria Clip</div>
          </button>

          <button
            type="button"
            onClick={() => onChangeLengthMode("pro")}
            className={`rounded-md px-3 py-2 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C] ${
              lengthMode === "pro"
                ? "bg-[#23211E] text-[#F3EFE8]"
                : "text-[#9A9286] hover:text-[#F3EFE8]"
            }`}
          >
            <div className="text-xs font-semibold whitespace-nowrap">Full-Length Track</div>
            <div className="mt-0.5 text-[11px] text-[#9A9286] whitespace-nowrap">Complete arc · Lyria Pro</div>
          </button>
        </div>

        {/* Take Variations Selector */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#9A9286]">Takes to record</span>
          <div className="flex items-center gap-1 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#121110] p-0.5">
            {([1, 2, 3] as const).map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => onChangeVariationCount(count)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  variationCount === count
                    ? "bg-[#23211E] text-[#F0AE52]"
                    : "text-[#9A9286] hover:text-[#F3EFE8]"
                }`}
              >
                {count === 1 ? "1 Take" : `${count} Takes (${count === 2 ? "A/B" : "A/B/C"})`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mood Picker */}
      <div className="py-4 border-b border-[#F3EFE8]/[0.07]">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#F3EFE8]">Mood &amp; Texture</span>
          <span className="text-xs text-[#9A9286]">
            {MOOD_PRESETS.find((m) => m.id === moodId)?.label ?? "Custom"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {MOOD_PRESETS.map((mood) => {
            const active = mood.id === moodId;
            return (
              <button
                key={mood.id}
                type="button"
                onClick={() => onSelectMood(mood.id)}
                className={`rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C] ${
                  active
                    ? "border-[#E59A3C]/70 bg-[#E59A3C]/[0.12] text-[#F3EFE8]"
                    : "border-[#F3EFE8]/[0.07] bg-[#121110] text-[#9A9286] hover:border-[#F3EFE8]/[0.18] hover:text-[#F3EFE8]"
                }`}
              >
                <div className="text-xs font-semibold truncate text-[#F3EFE8]">{mood.label}</div>
                <div className="mt-0.5 text-[11px] truncate text-[#9A9286]">{mood.subtitle}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tempo BPM Control */}
      <div className="py-4 border-b border-[#F3EFE8]/[0.07]">
        <div className="mb-2.5 flex items-center justify-between">
          <label htmlFor="studio-bpm-slider" className="text-xs font-semibold text-[#F3EFE8]">
            Tempo
          </label>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#9A9286]">{getTempoFeel(bpm)}</span>
            <span aria-hidden="true" className="text-[#9A9286]/50">
              ·
            </span>
            <span className="font-mono font-semibold text-[#F0AE52] tabular-nums">{bpm} BPM</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Decrease tempo by 2 BPM"
            onClick={() => onChangeBpm(Math.max(60, bpm - 2))}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#F3EFE8]/[0.1] bg-[#121110] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <input
            id="studio-bpm-slider"
            type="range"
            min={60}
            max={120}
            step={1}
            value={bpm}
            onChange={(e) => onChangeBpm(Number(e.target.value))}
            className="studio-fader w-full"
          />

          <button
            type="button"
            aria-label="Increase tempo by 2 BPM"
            onClick={() => onChangeBpm(Math.min(120, bpm + 2))}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#F3EFE8]/[0.1] bg-[#121110] text-[#9A9286] hover:text-[#F3EFE8] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleTapTempo}
            title="Tap rhythmically to set BPM (60–120)"
            className={`h-8 shrink-0 rounded-md border px-2.5 font-mono text-[11px] font-semibold tracking-wider uppercase transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C] ${
              tapPulse
                ? "border-[#E59A3C] bg-[#E59A3C]/25 text-[#F0AE52]"
                : "border-[#F3EFE8]/[0.1] bg-[#121110] text-[#9A9286] hover:border-[#E59A3C]/50 hover:text-[#F3EFE8]"
            }`}
          >
            Tap
          </button>
        </div>
      </div>

      {/* Instrumentation Matrix */}
      <div className="py-4 border-b border-[#F3EFE8]/[0.07]">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#F3EFE8]">Instrumentation</span>
          <span className="font-mono text-xs text-[#9A9286] tabular-nums">{instruments.length} selected</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {INSTRUMENT_OPTIONS.map((inst) => {
            const selected = instruments.includes(inst.id);
            return (
              <button
                key={inst.id}
                type="button"
                onClick={() => onToggleInstrument(inst.id)}
                className={`h-9 rounded-lg border px-2.5 text-left text-xs font-medium transition-colors truncate cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C] ${
                  selected
                    ? "border-[#E59A3C]/65 bg-[#E59A3C]/[0.12] text-[#F3EFE8]"
                    : "border-[#F3EFE8]/[0.07] bg-[#121110] text-[#9A9286] hover:border-[#F3EFE8]/[0.18] hover:text-[#F3EFE8]"
                }`}
              >
                {inst.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scene Photo Upload & Curated Starter Scenes */}
      <div ref={sceneSectionRef} className="py-4 border-b border-[#F3EFE8]/[0.07]">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#F3EFE8]">Scene Photo Inspiration</span>
          <span className="text-xs text-[#9A9286]">Optional · Multimodal</span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />

        {sceneAttachment ? (
          <div className="relative overflow-hidden rounded-lg border border-[#F3EFE8]/[0.12] bg-[#0C0B0A]">
            <img
              src={sceneAttachment.dataUrl}
              alt={sceneAttachment.name}
              referrerPolicy="no-referrer"
              className="h-32 w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

            <div className="absolute top-2 right-2 flex items-center gap-1.5">
              <button
                type="button"
                onClick={onReanalyzeScene}
                disabled={isAnalyzingScene}
                title="Re-analyze scene photo for mood and BPM"
                className="inline-flex h-7 items-center gap-1 rounded-md bg-black/70 px-2 text-[11px] font-medium text-[#F3EFE8] backdrop-blur-sm hover:bg-black/90 cursor-pointer disabled:opacity-60"
              >
                {isAnalyzingScene ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{isAnalyzingScene ? "Reading..." : "Match"}</span>
              </button>

              <button
                type="button"
                aria-label="Remove scene photo"
                onClick={onRemoveScene}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-black/70 text-[#F3EFE8] backdrop-blur-sm hover:bg-black/90 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="absolute inset-x-3 bottom-2.5">
              <div className="text-xs font-semibold text-[#F3EFE8] truncate">{sceneAttachment.name}</div>
              {sceneAttachment.caption && (
                <p className="mt-0.5 text-[11px] text-[#F3EFE8]/80 line-clamp-1">{sceneAttachment.caption}</p>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFiles(e.dataTransfer.files);
            }}
            className={`flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 py-5 text-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C] ${
              isDragging
                ? "border-[#E59A3C] bg-[#E59A3C]/10"
                : "border-[#F3EFE8]/[0.16] bg-[#121110] hover:border-[#F3EFE8]/30"
            }`}
          >
            <ImagePlus className="h-5 w-5 text-[#E59A3C]" aria-hidden="true" />
            <span className="text-xs font-medium text-[#F3EFE8]">Upload a scene photo</span>
            <span className="text-[11px] text-[#9A9286]">
              Auto-reads mood &amp; BPM, and guides Lyria scoring
            </span>
          </button>
        )}

        <button
          type="button"
          disabled={isPickingDriveScene || isAnalyzingScene}
          onClick={onPickDriveScene}
          className="mt-2.5 flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#E59A3C]/40 bg-[#E59A3C]/10 px-3 text-xs font-medium text-[#F0AE52] transition-colors hover:bg-[#E59A3C]/20 disabled:opacity-60 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C]"
        >
          {isPickingDriveScene ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{isPickingDriveScene ? "Loading photo from Drive..." : "Pick Scene from Google Drive"}</span>
        </button>

        <div className="mt-3">
          <div className="mb-2 text-[11px] text-[#9A9286]">Or load a starter studio scene</div>
          <div className="grid grid-cols-2 gap-2">
            {CURATED_SCENES.map((scene) => (
              <button
                key={scene.id}
                type="button"
                onClick={() => onSelectCuratedScene(scene)}
                className="group relative overflow-hidden rounded-lg border border-[#F3EFE8]/[0.08] bg-[#0C0B0A] text-left transition-colors hover:border-[#E59A3C]/60 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C]"
              >
                {brokenThumbs[scene.id] ? (
                  <div className="flex h-16 w-full items-center justify-center bg-gradient-to-br from-[#23211E] to-[#121110] px-2 text-center text-[11px] text-[#9A9286]">
                    {scene.title}
                  </div>
                ) : (
                  <img
                    src={scene.imageUrl}
                    alt={scene.title}
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenThumbs((prev) => ({ ...prev, [scene.id]: true }))}
                    className="h-16 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                <div className="absolute inset-x-2 bottom-1.5">
                  <div className="text-[11px] font-semibold text-[#F3EFE8] truncate">{scene.title}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Track Title & Custom Direction */}
      <div className="py-4 space-y-3">
        <div>
          <label htmlFor="studio-track-title" className="block text-xs font-semibold text-[#F3EFE8]">
            Track Title
          </label>
          <input
            id="studio-track-title"
            type="text"
            maxLength={100}
            value={titleHint}
            onChange={(e) => onChangeTitleHint(e.target.value)}
            placeholder="e.g. Rain on Cedar Desk"
            className="mt-1.5 h-9 w-full rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] px-3 text-xs text-[#F3EFE8] placeholder:text-[#9A9286]/65 focus:border-[#E59A3C] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="studio-custom-notes" className="block text-xs font-semibold text-[#F3EFE8]">
            Additional Direction
          </label>
          <textarea
            id="studio-custom-notes"
            rows={2}
            maxLength={500}
            value={customPrompt}
            onChange={(e) => onChangeCustomPrompt(e.target.value)}
            placeholder="Optional notes: warm chord turnaround, sleepy late-night groove..."
            className="mt-1.5 w-full resize-none rounded-lg border border-[#F3EFE8]/[0.1] bg-[#121110] px-3 py-2 text-xs leading-relaxed text-[#F3EFE8] placeholder:text-[#9A9286]/65 focus:border-[#E59A3C] focus:outline-none"
          />
        </div>

        <label className="flex items-center justify-between gap-2 pt-0.5 text-xs text-[#9A9286] cursor-pointer">
          <span>Instrumental only (no vocals)</span>
          <input
            type="checkbox"
            checked={instrumentalOnly}
            onChange={onToggleInstrumentalOnly}
            className="h-4 w-4 accent-[#E59A3C] cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between gap-2 text-xs text-[#9A9286] cursor-pointer">
          <span>Auto-generate 1:1 AI album cover art</span>
          <input
            type="checkbox"
            checked={autoGenerateCover}
            onChange={onToggleAutoCover}
            className="h-4 w-4 accent-[#E59A3C] cursor-pointer"
          />
        </label>
      </div>

      {/* Primary Generate Button */}
      <button
        type="button"
        disabled={isGenerating}
        onClick={onGenerate}
        className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#E59A3C] px-4 text-sm font-semibold text-[#121110] transition-colors hover:bg-[#F0AE52] disabled:cursor-not-allowed disabled:opacity-70 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E59A3C]"
      >
        {isGenerating ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              {generationProgressLabel} · {generationElapsedSec}s
            </span>
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>
              {variationCount > 1
                ? `Generate ${variationCount} ${lengthMode === "clip" ? "Loop Takes" : "Track Takes"}`
                : lengthMode === "clip"
                  ? "Generate 30s Loop"
                  : "Generate Full Track"}
            </span>
          </>
        )}
      </button>
    </aside>
  );
}
