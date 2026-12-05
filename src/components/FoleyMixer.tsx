import { CloudRain, Coffee, Disc3, Flame, Keyboard, Pause, Play, Volume2, Wind } from "lucide-react";
import { FOLEY_PRESETS } from "../data/studioPresets";
import type { MixerSettings } from "../types/studio";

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
  const anyFaderUp =
    settings.rainLevel > 0 ||
    settings.vinylLevel > 0 ||
    settings.cafeLevel > 0 ||
    settings.fireplaceLevel > 0 ||
    settings.nightWindLevel > 0 ||
    settings.softKeysLevel > 0;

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

  const isPresetActive = (preset: (typeof FOLEY_PRESETS)[number]) =>
    settings.rainLevel === preset.rain &&
    settings.vinylLevel === preset.vinyl &&
    settings.cafeLevel === preset.cafe &&
    settings.fireplaceLevel === preset.fireplace &&
    settings.nightWindLevel === preset.nightWind &&
    settings.softKeysLevel === preset.softKeys;

  return (
    <section
      aria-label="6-Channel Ambient Foley Mixer"
      className="rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#F3EFE8]/[0.07]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3EFE8]">Ambient Foley Mixer</h2>
          <p className="mt-0.5 text-xs text-[#9A9286]">
            6 real-time procedural studio channels mixed live over tapes, streams, and videos.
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
    </section>
  );
}
