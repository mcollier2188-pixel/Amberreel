import type {
  CuratedScene,
  EqPresetId,
  FoleyLevels,
  InstrumentOption,
  MasteringFxState,
  MoodPreset,
  ReverbSpaceId,
} from "../types/studio";

export const DEFAULT_MASTERING_FX: MasteringFxState = {
  eqLowDb: 0,
  eqMidDb: 0,
  eqHighDb: 0,
  tapeWarmth: 22,
  reverbMix: 14,
  tapeFlutter: 14,
  busComp: 24,
  stereoWidth: 100,
  reverbSpace: "room",
  eqPreset: "warm-tape",
};

export const REVERB_SPACES: Array<{ id: ReverbSpaceId; label: string; seconds: number; decay: number; damping: number }> = [
  { id: "room", label: "Wood Room", seconds: 1.9, decay: 2.7, damping: 0.72 },
  { id: "plate", label: "Gold Plate", seconds: 2.6, decay: 2.1, damping: 0.45 },
  { id: "hall", label: "Midnight Hall", seconds: 3.8, decay: 1.85, damping: 0.62 },
];

export const EQ_PRESETS: Array<{
  id: Exclude<EqPresetId, "custom">;
  label: string;
  fx: Omit<MasteringFxState, "eqPreset">;
}> = [
  {
    id: "flat",
    label: "Flat Studio",
    fx: {
      eqLowDb: 0,
      eqMidDb: 0,
      eqHighDb: 0,
      tapeWarmth: 0,
      reverbMix: 0,
      tapeFlutter: 0,
      busComp: 0,
      stereoWidth: 100,
      reverbSpace: "room",
    },
  },
  {
    id: "warm-tape",
    label: "Warm Cassette",
    fx: {
      eqLowDb: 2.5,
      eqMidDb: -1,
      eqHighDb: -2.5,
      tapeWarmth: 36,
      reverbMix: 18,
      tapeFlutter: 24,
      busComp: 32,
      stereoWidth: 94,
      reverbSpace: "room",
    },
  },
  {
    id: "sp404-vinyl",
    label: "SP-404 Lo-Fi",
    fx: {
      eqLowDb: 3.5,
      eqMidDb: 1.5,
      eqHighDb: -5.5,
      tapeWarmth: 58,
      reverbMix: 16,
      tapeFlutter: 42,
      busComp: 64,
      stereoWidth: 78,
      reverbSpace: "room",
    },
  },
  {
    id: "mellow-study",
    label: "Mellow Study",
    fx: {
      eqLowDb: 1.5,
      eqMidDb: -2,
      eqHighDb: -5,
      tapeWarmth: 28,
      reverbMix: 26,
      tapeFlutter: 16,
      busComp: 26,
      stereoWidth: 106,
      reverbSpace: "plate",
    },
  },
  {
    id: "deep-sub",
    label: "Deep Sub",
    fx: {
      eqLowDb: 5.5,
      eqMidDb: -1.5,
      eqHighDb: -1,
      tapeWarmth: 24,
      reverbMix: 14,
      tapeFlutter: 10,
      busComp: 46,
      stereoWidth: 92,
      reverbSpace: "room",
    },
  },
  {
    id: "late-radio",
    label: "Late-Night Radio",
    fx: {
      eqLowDb: -2.5,
      eqMidDb: 2.5,
      eqHighDb: -6.5,
      tapeWarmth: 48,
      reverbMix: 22,
      tapeFlutter: 32,
      busComp: 55,
      stereoWidth: 55,
      reverbSpace: "plate",
    },
  },
  {
    id: "wide-ambient",
    label: "Wide Ambient",
    fx: {
      eqLowDb: 1,
      eqMidDb: -1.5,
      eqHighDb: -1.5,
      tapeWarmth: 18,
      reverbMix: 46,
      tapeFlutter: 26,
      busComp: 18,
      stereoWidth: 140,
      reverbSpace: "hall",
    },
  },
  {
    id: "crisp-jazz",
    label: "Crisp Jazz Club",
    fx: {
      eqLowDb: 1.5,
      eqMidDb: 0.5,
      eqHighDb: 2,
      tapeWarmth: 14,
      reverbMix: 24,
      tapeFlutter: 6,
      busComp: 28,
      stereoWidth: 114,
      reverbSpace: "room",
    },
  },
];

export const FOLEY_PRESETS: Array<{ label: string } & FoleyLevels> = [
  { label: "Dry Tape", rain: 0, vinyl: 12, cafe: 0, fireplace: 0, nightWind: 0, softKeys: 0 },
  { label: "Rainy Desk", rain: 50, vinyl: 32, cafe: 0, fireplace: 0, nightWind: 16, softKeys: 18 },
  { label: "Hearth & Vinyl", rain: 15, vinyl: 42, cafe: 0, fireplace: 54, nightWind: 12, softKeys: 0 },
  { label: "Late Café", rain: 24, vinyl: 24, cafe: 48, fireplace: 0, nightWind: 0, softKeys: 14 },
  { label: "Storm Cabin", rain: 68, vinyl: 18, cafe: 0, fireplace: 46, nightWind: 42, softKeys: 0 },
  { label: "Midnight Coding", rain: 28, vinyl: 22, cafe: 0, fireplace: 0, nightWind: 10, softKeys: 44 },
  { label: "Quiet Porch", rain: 18, vinyl: 28, cafe: 0, fireplace: 0, nightWind: 52, softKeys: 0 },
];

export const MOOD_PRESETS: MoodPreset[] = [
  {
    id: "midnight-study",
    label: "Midnight Study",
    subtitle: "Warm chords & hush",
    defaultBpm: 76,
    defaultInstruments: ["rhodes", "dusty-drums", "upright-bass"],
    promptCue:
      "intimate late-night study chillhop, lush minor-seventh Rhodes chords, dusty soft-clipped drum pocket, gentle tape flutter",
    suggestedFoley: { rain: 30, vinyl: 40, cafe: 0, fireplace: 0, nightWind: 15, softKeys: 0 },
  },
  {
    id: "rainy-cafe",
    label: "Rainy Café",
    subtitle: "Jazzhop & warm espresso",
    defaultBpm: 82,
    defaultInstruments: ["felt-piano", "dusty-drums", "muted-trumpet", "upright-bass"],
    promptCue:
      "cozy rainy coffeehouse jazzhop, brushed snare shuffle, expressive muted trumpet melody, warm acoustic upright bass",
    suggestedFoley: { rain: 45, vinyl: 25, cafe: 38, fireplace: 0, nightWind: 0, softKeys: 12 },
  },
  {
    id: "golden-cassette",
    label: "Golden Cassette",
    subtitle: "Sunlit nostalgia",
    defaultBpm: 88,
    defaultInstruments: ["nylon-guitar", "rhodes", "dusty-drums"],
    promptCue:
      "sun-drenched nostalgic cassette beat, fingerpicked nylon guitar arpeggios, warm analog compression, relaxed head-nodding groove",
    suggestedFoley: { rain: 0, vinyl: 45, cafe: 12, fireplace: 0, nightWind: 0, softKeys: 0 },
  },
  {
    id: "warm-jazzhop",
    label: "Warm Jazzhop",
    subtitle: "Vinyl lounge swing",
    defaultBpm: 84,
    defaultInstruments: ["rhodes", "muted-trumpet", "upright-bass", "dusty-drums"],
    promptCue:
      "classic Tokyo vinyl-bar jazzhop, swung MPC boom-bap groove, soulful Rhodes voicings, smoky brass accents",
    suggestedFoley: { rain: 15, vinyl: 50, cafe: 20, fireplace: 18, nightWind: 0, softKeys: 0 },
  },
  {
    id: "kyoto-rain",
    label: "Kyoto Rain",
    subtitle: "Zen plucks & mist",
    defaultBpm: 74,
    defaultInstruments: ["kalimba", "felt-piano", "flute", "dusty-drums"],
    promptCue:
      "serene Kyoto rainy garden lo-fi, pentatonic wooden plucks and delicate felt piano, airy bamboo flute motif, soft rimshot groove",
    suggestedFoley: { rain: 54, vinyl: 24, cafe: 0, fireplace: 0, nightWind: 26, softKeys: 0 },
  },
  {
    id: "bossa-study",
    label: "Bossa Study",
    subtitle: "Nylon chords & breeze",
    defaultBpm: 86,
    defaultInstruments: ["nylon-guitar", "vibraphone", "upright-bass", "dusty-drums"],
    promptCue:
      "warm vintage Rio-meets-Tokyo lo-fi bossa nova, syncopated nylon guitar comping, mellow vibraphone harmonies, soft brushed percussion",
    suggestedFoley: { rain: 14, vinyl: 36, cafe: 26, fireplace: 0, nightWind: 12, softKeys: 0 },
  },
  {
    id: "neo-soul-groove",
    label: "Neo-Soul Pocket",
    subtitle: "Swung keys & deep bass",
    defaultBpm: 80,
    defaultInstruments: ["rhodes", "vinyl-sax", "upright-bass", "dusty-drums"],
    promptCue:
      "unquantized J Dilla-inspired neo-soul study beat, creamy ninth Rhodes chord progressions, deep pocket bassline, smoky sax phrases",
    suggestedFoley: { rain: 0, vinyl: 48, cafe: 16, fireplace: 0, nightWind: 0, softKeys: 0 },
  },
  {
    id: "night-drive",
    label: "Midnight Express",
    subtitle: "Analog pads & pulse",
    defaultBpm: 92,
    defaultInstruments: ["analog-synth", "rhodes", "dusty-drums"],
    promptCue:
      "nocturnal warm chillwave lo-fi beat, lush detuned Juno analog pads, steady muted kick pulse, glowing highway city-rain mood",
    suggestedFoley: { rain: 34, vinyl: 22, cafe: 0, fireplace: 0, nightWind: 28, softKeys: 0 },
  },
  {
    id: "deep-drift",
    label: "Deep Drift",
    subtitle: "Beatless ambient focus",
    defaultBpm: 66,
    defaultInstruments: ["analog-synth", "felt-piano", "cello"],
    promptCue:
      "beatless atmospheric ambient study soundtrack, evolving warm analog synthesizer pads, delicate felt piano intervals, expressive warm cello swell",
    suggestedFoley: { rain: 35, vinyl: 18, cafe: 0, fireplace: 24, nightWind: 30, softKeys: 0 },
  },
  {
    id: "nostalgic-tape",
    label: "Nostalgic Tape",
    subtitle: "Slowed reel warmth",
    defaultBpm: 72,
    defaultInstruments: ["felt-piano", "nylon-guitar", "cello"],
    promptCue:
      "melancholic warm reel-to-reel tape study loop, slightly detuned felt piano, soft acoustic guitar harmonics, gentle wow and flutter",
    suggestedFoley: { rain: 20, vinyl: 55, cafe: 0, fireplace: 30, nightWind: 10, softKeys: 0 },
  },
];

export const INSTRUMENT_OPTIONS: InstrumentOption[] = [
  {
    id: "rhodes",
    label: "Rhodes Electric Piano",
    shortLabel: "Rhodes EP",
    promptPhrase: "warm vintage Fender Rhodes electric piano chords",
  },
  {
    id: "dusty-drums",
    label: "Dusty Boom-Bap Drums",
    shortLabel: "Dusty Drums",
    promptPhrase: "softly compressed dusty lo-fi boom-bap drum kit with muted snare",
  },
  {
    id: "upright-bass",
    label: "Warm Upright Bass",
    shortLabel: "Upright Bass",
    promptPhrase: "round, warm plucked acoustic upright bassline",
  },
  {
    id: "felt-piano",
    label: "Intimate Felt Piano",
    shortLabel: "Felt Piano",
    promptPhrase: "close-mic intimate damped felt upright piano",
  },
  {
    id: "nylon-guitar",
    label: "Nylon Acoustic Guitar",
    shortLabel: "Nylon Guitar",
    promptPhrase: "fingerpicked mellow nylon-string acoustic guitar",
  },
  {
    id: "muted-trumpet",
    label: "Muted Jazz Trumpet",
    shortLabel: "Muted Trumpet",
    promptPhrase: "soft smoky Harmon-muted jazz trumpet phrasing",
  },
  {
    id: "analog-synth",
    label: "Analog Tape Synth",
    shortLabel: "Analog Synth",
    promptPhrase: "lush warm vintage analog synthesizer pads with gentle filter drift",
  },
  {
    id: "kalimba",
    label: "Kalimba & Plucks",
    shortLabel: "Kalimba",
    promptPhrase: "delicate wooden kalimba and mellow acoustic plucks",
  },
  {
    id: "vibraphone",
    label: "Mellow Jazz Vibraphone",
    shortLabel: "Vibraphone",
    promptPhrase: "warm mallet jazz vibraphone chords with soft motor tremolo",
  },
  {
    id: "vinyl-sax",
    label: "Smoky Tenor Sax",
    shortLabel: "Tenor Sax",
    promptPhrase: "breathy late-night smoky tenor saxophone phrases recorded warm",
  },
  {
    id: "cello",
    label: "Warm Solo Cello",
    shortLabel: "Warm Cello",
    promptPhrase: "intimate bowed warm chamber cello sustained harmonies",
  },
  {
    id: "flute",
    label: "Breathy Wooden Flute",
    shortLabel: "Wooden Flute",
    promptPhrase: "airy mellow wooden flute melodies with subtle tape room echo",
  },
];

export const CURATED_SCENES: CuratedScene[] = [
  {
    id: "rainy-desk",
    title: "Rainy Midnight Desk",
    subtitle: "Tungsten lamp & window rain",
    imageUrl: "/src/assets/images/scene_rainy_desk_1796447186264.jpg",
    moodId: "midnight-study",
    bpm: 74,
    instruments: ["rhodes", "dusty-drums", "upright-bass"],
    caption: "Warm tungsten desk lamp glowing beside a rain-streaked midnight window and cassette deck.",
    foley: { rain: 42, vinyl: 36, cafe: 0, fireplace: 0, nightWind: 18, softKeys: 16 },
  },
  {
    id: "tokyo-cafe",
    title: "Tokyo Vinyl Café",
    subtitle: "Tube amp & jazz records",
    imageUrl: "/src/assets/images/scene_tokyo_cafe_1796447188545.jpg",
    moodId: "warm-jazzhop",
    bpm: 83,
    instruments: ["rhodes", "muted-trumpet", "upright-bass", "dusty-drums"],
    caption: "Quiet rainy vinyl listening bar in Tokyo with glowing vacuum tubes and mellow jazz crates.",
    foley: { rain: 28, vinyl: 48, cafe: 32, fireplace: 0, nightWind: 0, softKeys: 0 },
  },
  {
    id: "autumn-library",
    title: "Twilight Library",
    subtitle: "Brass lamp & quiet study",
    imageUrl: "/src/assets/images/scene_autumn_library_1796447188478.jpg",
    moodId: "deep-drift",
    bpm: 68,
    instruments: ["felt-piano", "nylon-guitar", "cello"],
    caption: "Silent dusk reading desk lit by a warm brass lamp with notebooks and studio headphones.",
    foley: { rain: 15, vinyl: 22, cafe: 10, fireplace: 28, nightWind: 15, softKeys: 20 },
  },
  {
    id: "analog-reels",
    title: "Analog Tape Reels",
    subtitle: "Brushed charcoal master deck",
    imageUrl: "/src/assets/images/scene_analog_reels_1796447188431.jpg",
    moodId: "nostalgic-tape",
    bpm: 78,
    instruments: ["rhodes", "felt-piano", "dusty-drums"],
    caption: "Classic magnetic reel-to-reel studio recorder with glowing amber VU meters and rich tape warmth.",
    foley: { rain: 0, vinyl: 58, cafe: 0, fireplace: 15, nightWind: 0, softKeys: 0 },
  },
];
