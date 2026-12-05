import {
  CloudRain,
  Coffee,
  Disc3,
  Flame,
  Headphones,
  Keyboard,
  Pause,
  Play,
  Radio,
  Volume2,
  Waves,
  Wind,
} from "lucide-react";
import { FOLEY_PRESETS } from "../data/studioPresets";
import type { BinauralPresetId, BinauralSettings, MixerSettings } from "../types/studio";

interface FoleyMixerProps {
  settings: MixerSettings;
  foleyEnabled: boolean;
  onToggleFoley: () => void;
  onChange: (patch: Partial<MixerSettings>) => void;
  isMediaPlaying?: boolean;
  hasPlayableMedia?: boolean;
  mediaLabel?: string;
  onToggleMediaPlay?: () => void;
}

const DEFAULT_BINAURAL: BinauralSettings = {
  enabled: false,
  preset: "alpha",
  carrierHz: 216,
  beatHz: 10,
  level: 34,
};

const BINAURAL_PRESETS: Array<{ id: BinauralPresetId; label: string; beatHz: number; carrierHz: number; hint: string }> = [
  { id: "delta", label: "Delta · 2 Hz", beatHz: 2, carrierHz: 164, hint: "Deep Sleep" },
  { id: "theta", label: "Theta · 6 Hz", beatHz: 6, carrierHz: 192, hint: "Meditation" },
  { id: "alpha", label: "Alpha · 10 Hz", beatHz: 10, carrierHz: 216, hint: "Calm Focus" },
  { id: "beta", label: "Beta · 18 Hz", beatHz: 18, carrierHz: 256, hint: "Active Study" },
  { id: "gamma", label: "Gamma · 40 Hz", beatHz: 40, carrierHz: 320, hint: "Peak Clarity" },
];

export function FoleyMixer({
  settings,
  foleyEnabled,
  onToggleFoley,
  onChange,
  isMediaPlaying = false,
  hasPlayableMedia = false,
  mediaLabel = "Audio",
  onToggleMediaPlay,
}: FoleyMixerProps) {
  const binaural = settings.binaural ?? DEFAULT_BINAURAL;
  const pinkLevel = settings.pinkNoiseLevel ?? 0;
  const brownLevel = settings.brownNoiseLevel ?? 0;
  const whiteLevel = settings.whiteNoiseLevel ?? 0;

  const anyFaderUp =
    settings.rainLevel > 0 ||
    settings.vinylLevel > 0 ||
    settings.cafeLevel > 0 ||
    settings.fireplaceLevel > 0 ||
    settings.nightWindLevel > 0 ||
    settings.softKeysLevel > 0 ||
    pinkLevel > 0 ||
    brownLevel > 0 ||
    whiteLevel > 0;

  const handlePlayPauseAmbience = () => {
    if (!foleyEnabled && !anyFaderUp) {
      onChange({ rainLevel: 28, vinylLevel: 32 });
    }
    onToggleFoley();
  };

  const applyPreset = (preset: (typeof FOLEY_PRESETS)[number]) => {
    onChange({
      rainLevel: preset.rain,
      vinylLevel: preset.vinyl,
      cafeLevel: preset.cafe,
      fireplaceLevel: preset.fireplace,
      nightWindLevel: preset.nightWind,
      softKeysLevel: preset.softKeys,
    });
    const anyOn =
      preset.rain > 0 ||
      preset.vinyl > 0 ||
      preset.cafe > 0 ||
      preset.fireplace > 0 ||
      preset.nightWind > 0 ||
      preset.softKeys > 0;
    if (!foleyEnabled && anyOn) {
      onToggleFoley();
    }
  };

  const handleFoleyFader = (key: keyof MixerSettings, value: number) => {
    onChange({ [key]: value } as Partial<MixerSettings>);
    if (!foleyEnabled && value > 0) onToggleFoley();
  };

  const updateBinaural = (patch: Partial<BinauralSettings>) => {
    onChange({
      binaural: { ...binaural, ...patch },
    });
  };

  const isPresetActive = (preset: (typeof FOLEY_PRESETS)[number]) =>
    settings.rainLevel === preset.rain &&
    settings.vinylLevel === preset.vinyl &&
    settings.cafeLevel === preset.cafe &&
    settings.fireplaceLevel === preset.fireplace &&
    settings.nightWindLevel === preset.nightWind &&
    settings.softKeysLevel === preset.softKeys;

  return (
    <section
      aria-label="Ambient Foley, Focus Noise, and Binaural Beats Mixer"
      className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#F3EFE8]/[0.07]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3EFE8]">Ambient Foley &amp; Focus Soundscape</h2>
          <p className="mt-0.5 text-xs text-[#9A9286]">
            Procedural foley, Pink/Brown focus noise, and stereo binaural beats mixed live over tapes and streams.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePlayPauseAmbience}
            aria-pressed={foleyEnabled}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C] ${
              foleyEnabled
                ? "border-[#E59A3C] bg-[#E59A3C] text-[#121110] hover:bg-[#F0AE52]"
                : "border-[#E59A3C]/45 bg-[#E59A3C]/12 text-[#F0AE52] hover:bg-[#E59A3C]/22"
            }`}
          >
            {foleyEnabled ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause Ambience</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Play Ambience</span>
              </>
            )}
          </button>

          {hasPlayableMedia && onToggleMediaPlay && (
            <button
              type="button"
              onClick={onToggleMediaPlay}
              aria-pressed={isMediaPlaying}
              className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C] ${
                isMediaPlaying
                  ? "border-[#F3EFE8]/25 bg-[#23211E] text-[#F3EFE8] hover:border-[#E59A3C]/60"
                  : "border-[#F3EFE8]/[0.12] bg-[#121110] text-[#F3EFE8] hover:border-[#E59A3C]/60"
              }`}
            >
              {isMediaPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
                  <span>Pause {mediaLabel}</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
                  <span>Play {mediaLabel}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Soundscape Preset Strip */}
      <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
        {FOLEY_PRESETS.map((preset) => {
          const active = isPresetActive(preset);
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C] ${
                active
                  ? "border-[#E59A3C]/65 bg-[#E59A3C]/[0.14] text-[#F0AE52]"
                  : "border-[#F3EFE8]/[0.07] bg-[#121110] text-[#9A9286] hover:border-[#F3EFE8]/20 hover:text-[#F3EFE8]"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Master Track Level Strip */}
      <div className="mt-4 pb-4 border-b border-[#F3EFE8]/[0.06]">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#F3EFE8]">
            <Volume2 className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
            Track Master Level
          </span>
          <span className="font-mono text-[#F0AE52] tabular-nums">{settings.musicVolume}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={settings.musicVolume}
          aria-label="Track master volume"
          onChange={(e) => onChange({ musicVolume: Number(e.target.value) })}
          className="studio-fader w-full"
        />
      </div>

      {/* 6 Procedural Foley Channels (3x2 grid) */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#F3EFE8]">
              <CloudRain className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              Window Rain
            </span>
            <span className="font-mono text-[#9A9286] tabular-nums">{settings.rainLevel}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.rainLevel}
            aria-label="Window rain ambience level"
            onChange={(e) => handleFoleyFader("rainLevel", Number(e.target.value))}
            className="studio-fader w-full"
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#F3EFE8]">
              <Disc3 className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              Vinyl Crackle
            </span>
            <span className="font-mono text-[#9A9286] tabular-nums">{settings.vinylLevel}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.vinylLevel}
            aria-label="Vinyl crackle ambience level"
            onChange={(e) => handleFoleyFader("vinylLevel", Number(e.target.value))}
            className="studio-fader w-full"
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#F3EFE8]">
              <Coffee className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              Café Murmur
            </span>
            <span className="font-mono text-[#9A9286] tabular-nums">{settings.cafeLevel}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.cafeLevel}
            aria-label="Cafe ambience level"
            onChange={(e) => handleFoleyFader("cafeLevel", Number(e.target.value))}
            className="studio-fader w-full"
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#F3EFE8]">
              <Flame className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              Fireplace Crackle
            </span>
            <span className="font-mono text-[#9A9286] tabular-nums">{settings.fireplaceLevel}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.fireplaceLevel}
            aria-label="Fireplace crackle ambience level"
            onChange={(e) => handleFoleyFader("fireplaceLevel", Number(e.target.value))}
            className="studio-fader w-full"
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#F3EFE8]">
              <Wind className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              Night Wind
            </span>
            <span className="font-mono text-[#9A9286] tabular-nums">{settings.nightWindLevel}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.nightWindLevel}
            aria-label="Night wind ambience level"
            onChange={(e) => handleFoleyFader("nightWindLevel", Number(e.target.value))}
            className="studio-fader w-full"
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#F3EFE8]">
              <Keyboard className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
              Soft Mechanical Keys
            </span>
            <span className="font-mono text-[#9A9286] tabular-nums">{settings.softKeysLevel}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.softKeysLevel}
            aria-label="Soft keyboard keys ambience level"
            onChange={(e) => handleFoleyFader("softKeysLevel", Number(e.target.value))}
            className="studio-fader w-full"
          />
        </div>
      </div>

      {/* Colored Focus Noise Channels (Pink / Brown / Soft White) */}
      <div className="mt-5 border-t border-[#F3EFE8]/[0.07] pt-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F3EFE8]">
            <Waves className="h-3.5 w-3.5 text-[#E59A3C]" aria-hidden="true" />
            Focus Noise Masking
          </span>
          <span className="text-[11px] text-[#9A9286]">Pink (-3 dB/oct) · Brown (-6 dB/oct) · Soft White</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#F3EFE8]">Pink Noise</span>
              <span className="font-mono text-[#9A9286] tabular-nums">{pinkLevel}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={pinkLevel}
              aria-label="Pink focus noise level"
              onChange={(e) => handleFoleyFader("pinkNoiseLevel", Number(e.target.value))}
              className="studio-fader w-full"
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#F3EFE8]">Brown Noise</span>
              <span className="font-mono text-[#9A9286] tabular-nums">{brownLevel}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={brownLevel}
              aria-label="Brown focus noise level"
              onChange={(e) => handleFoleyFader("brownNoiseLevel", Number(e.target.value))}
              className="studio-fader w-full"
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#F3EFE8]">Soft White Noise</span>
              <span className="font-mono text-[#9A9286] tabular-nums">{whiteLevel}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={whiteLevel}
              aria-label="Soft white focus noise level"
              onChange={(e) => handleFoleyFader("whiteNoiseLevel", Number(e.target.value))}
              className="studio-fader w-full"
            />
          </div>
        </div>
      </div>

      {/* Stereo Binaural Beats Generator */}
      <div className="mt-5 rounded-lg border border-[#F3EFE8]/[0.08] bg-[#121110] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Headphones className="h-4 w-4 text-[#E59A3C]" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-[#F3EFE8]">Stereo Binaural Beats</h3>
              <span className="text-[11px] text-[#9A9286]">· Best with headphones</span>
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-[#9A9286] tabular-nums">
              L {binaural.carrierHz} Hz · R {binaural.carrierHz + binaural.beatHz} Hz · Beat {binaural.beatHz} Hz
            </p>
          </div>

          <button
            type="button"
            aria-pressed={binaural.enabled}
            onClick={() => updateBinaural({ enabled: !binaural.enabled })}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              binaural.enabled
                ? "border-[#E59A3C] bg-[#E59A3C] text-[#121110] hover:bg-[#F0AE52]"
                : "border-[#F3EFE8]/[0.12] bg-[#23211E] text-[#F3EFE8] hover:border-[#E59A3C]/50"
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{binaural.enabled ? "Binaural Active" : "Enable Binaural"}</span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {BINAURAL_PRESETS.map((preset) => {
            const active = binaural.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  updateBinaural({
                    enabled: true,
                    preset: preset.id,
                    beatHz: preset.beatHz,
                    carrierHz: preset.carrierHz,
                  })
                }
                className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active && binaural.enabled
                    ? "border-[#E59A3C]/70 bg-[#E59A3C]/18 text-[#F0AE52]"
                    : "border-[#F3EFE8]/[0.08] bg-[#1A1917] text-[#9A9286] hover:text-[#F3EFE8]"
                }`}
              >
                <span>{preset.label}</span>
                <span className="ml-1.5 text-[10px] opacity-75">{preset.hint}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9A9286]">Carrier Tone</span>
              <span className="font-mono text-[#F3EFE8] tabular-nums">{binaural.carrierHz} Hz</span>
            </div>
            <input
              type="range"
              min={140}
              max={432}
              step={2}
              value={binaural.carrierHz}
              aria-label="Binaural carrier frequency"
              onChange={(e) => updateBinaural({ carrierHz: Number(e.target.value) })}
              className="studio-fader w-full"
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9A9286]">Binaural Level</span>
              <span className="font-mono text-[#F0AE52] tabular-nums">{binaural.level}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={binaural.level}
              aria-label="Binaural beats volume level"
              onChange={(e) => updateBinaural({ level: Number(e.target.value), enabled: Number(e.target.value) > 0 })}
              className="studio-fader w-full"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
