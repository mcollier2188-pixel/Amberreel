export type TrackLengthMode = "clip" | "pro";

export type StudioView = "studio" | "library" | "radio" | "stream" | "focus";

export type StreamSourceType =
  | "youtube"
  | "spotify"
  | "soundcloud"
  | "radio"
  | "video"
  | "dailymotion"
  | "vimeo"
  | "peertube";

export type StreamItemKind = "track" | "playlist" | "station" | "video";

export interface StreamItem {
  id: string;
  source: StreamSourceType;
  kind: StreamItemKind;
  title: string;
  subtitle: string;
  url: string;
  externalId: string;
  artworkUrl: string;
  durationSeconds: number;
  isFavorite: boolean;
  isLocalFile?: boolean;
  syncedToCloud?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface DailymotionSearchResult {
  id: string;
  externalId: string;
  title: string;
  channelTitle: string;
  durationSeconds: number;
  artworkUrl: string;
  url: string;
  embedUrl: string;
}

export interface QueueEntry {
  id: string;
  source: "amberreel" | StreamSourceType;
  kind: StreamItemKind;
  title: string;
  subtitle: string;
  artworkUrl?: string;
  trackId?: string;
  streamItem?: StreamItem;
  durationSeconds?: number;
}

export interface SpotifyConnectionStatus {
  configured: boolean;
  connected: boolean;
  displayName?: string;
  product?: string;
  email?: string;
  callbackUrlDev?: string;
  callbackUrlShared?: string;
}

export interface SpotifyPlaylistSummary {
  id: string;
  name: string;
  description: string;
  ownerName: string;
  trackCount: number;
  artworkUrl: string;
  externalUrl: string;
  uri: string;
}

export interface SpotifyTrackItem {
  id: string;
  uri: string;
  title: string;
  artist: string;
  album: string;
  durationSeconds: number;
  artworkUrl: string;
  externalUrl: string;
  previewUrl?: string | null;
}

export interface YouTubeSearchResult {
  id: string;
  kind: "track" | "playlist";
  externalId: string;
  title: string;
  channelTitle: string;
  artworkUrl: string;
  url: string;
}

export type PomodoroPhase = "focus" | "shortBreak" | "longBreak";

export type ReverbSpaceId = "room" | "plate" | "hall";

export type EqPresetId =
  | "flat"
  | "warm-tape"
  | "mellow-study"
  | "deep-sub"
  | "sp404-vinyl"
  | "late-radio"
  | "wide-ambient"
  | "crisp-jazz"
  | "custom";

export interface MasteringFxState {
  eqLowDb: number; // -12 to +12
  eqMidDb: number; // -12 to +12
  eqHighDb: number; // -12 to +12
  tapeWarmth: number; // 0 to 100
  reverbMix: number; // 0 to 100
  tapeFlutter?: number; // 0 to 100 (analog wow & flutter pitch drift)
  busComp?: number; // 0 to 100 (master bus glue compression)
  stereoWidth?: number; // 0 (mono) to 150 (wide stereo)
  reverbSpace?: ReverbSpaceId;
  eqPreset: EqPresetId;
}

export interface FoleyLevels {
  rain: number;
  vinyl: number;
  cafe: number;
  fireplace: number;
  nightWind: number;
  softKeys: number;
}

export interface MoodPreset {
  id: string;
  label: string;
  subtitle: string;
  defaultBpm: number;
  defaultInstruments: string[];
  promptCue: string;
  suggestedFoley: FoleyLevels;
}

export interface InstrumentOption {
  id: string;
  label: string;
  shortLabel: string;
  promptPhrase: string;
}

export interface CuratedScene {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  moodId: string;
  bpm: number;
  instruments: string[];
  caption: string;
  foley: FoleyLevels;
}

export interface SceneImageAttachment {
  name: string;
  dataUrl: string;
  base64: string;
  mimeType: string;
  caption?: string;
}

export type BinauralPresetId = "delta" | "theta" | "alpha" | "beta" | "gamma";

export interface BinauralSettings {
  enabled: boolean;
  preset: BinauralPresetId;
  carrierHz: number; // 140 - 440 Hz
  beatHz: number; // 1 - 45 Hz
  level: number; // 0 - 100
}

export interface FocusNoiseSettings {
  pink: number; // 0 - 100
  brown: number; // 0 - 100
  white: number; // 0 - 100
}

export type VisualizerMode = "bars" | "scope" | "halo" | "off";

export type JamPadId =
  | "chord-1"
  | "chord-2"
  | "chord-3"
  | "chord-4"
  | "kick"
  | "snare"
  | "hat"
  | "rim";

export interface ABLoopState {
  pointA: number | null;
  pointB: number | null;
}

export interface CustomWallpaperRecord {
  id: string;
  name: string;
  mimeType: string;
  kind: "image" | "video";
  blob: Blob;
  createdAt: number;
}

export interface FocusTask {
  id: string;
  title: string;
  completed: boolean;
  activeForSession: boolean;
  completedPomodoros: number;
  createdAt: number;
  updatedAt: number;
  syncedToCloud?: boolean;
}

export interface FocusStreakStats {
  currentStreakDays: number;
  longestStreakDays: number;
  lastFocusDate: string; // YYYY-MM-DD or ""
  todayFocusDate: string; // YYYY-MM-DD
  todayFocusMinutes: number;
  totalFocusMinutes: number;
}

export interface MixerSettings {
  musicVolume: number; // 0-100
  rainLevel: number; // 0-100
  vinylLevel: number; // 0-100
  cafeLevel: number; // 0-100
  fireplaceLevel: number; // 0-100
  nightWindLevel: number; // 0-100
  softKeysLevel: number; // 0-100
  pinkNoiseLevel?: number; // 0-100
  brownNoiseLevel?: number; // 0-100
  whiteNoiseLevel?: number; // 0-100
  binaural?: BinauralSettings;
  playbackRate: number; // 0.75 - 1.25
  preservePitch: boolean;
  isLooping: boolean;
  isMuted: boolean;
  fxBypassed?: boolean;
  fx: MasteringFxState;
}

export interface StudioTrack {
  id: string;
  title: string;
  createdAt: number;
  updatedAt?: number;
  lengthMode: TrackLengthMode;
  durationSeconds: number;
  bpm: number;
  moodId: string;
  moodLabel: string;
  instruments: string[];
  promptSummary: string;
  notesText: string;
  modelUsed: string;
  sceneThumbnailUrl?: string;
  coverArtDataUrl?: string;
  audioBlob: Blob | null;
  mimeType: string;
  isFavorite: boolean;
  takeGroupId?: string;
  takeLabel?: string; // "A" | "B" | "C"
  licenseId: string;
  trimStartSec: number;
  trimEndSec: number;
  loopCrossfadeSec: number;
  masteringFx: MasteringFxState;
  savedFoley?: FoleyLevels;
  syncedToCloud?: boolean;
}

export interface StudyPlaylist {
  id: string;
  name: string;
  trackIds: string[];
  crossfadeSec: number; // 2 - 8
  shuffle: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PomodoroDurations {
  focus: number; // minutes
  shortBreak: number; // minutes
  longBreak: number; // minutes
}
