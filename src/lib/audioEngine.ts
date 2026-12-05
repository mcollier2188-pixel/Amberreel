import { DEFAULT_MASTERING_FX, REVERB_SPACES } from "../data/studioPresets";
import type { JamPadId, MasteringFxState, MixerSettings, ReverbSpaceId } from "../types/studio";

export interface TrimExportConfig {
  trimStartSec: number;
  trimEndSec: number;
  loopCrossfadeSec: number;
}

function createSeamlessFade(data: Float32Array, fadeSamples: number): void {
  const len = data.length;
  const clamped = Math.min(fadeSamples, Math.floor(len / 4));
  for (let i = 0; i < clamped; i++) {
    const t = i / clamped;
    const endIdx = len - clamped + i;
    data[i] = data[i] * t + data[endIdx] * (1 - t);
  }
}

function createEqualPowerCurve(direction: "in" | "out", startVal = 1, steps = 64): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(steps * 4));
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    if (direction === "in") {
      curve[i] = Math.max(0.0001, Math.sin(t * Math.PI * 0.5));
    } else {
      curve[i] = Math.max(0.0001, startVal * Math.cos(t * Math.PI * 0.5));
    }
  }
  return curve;
}

function createWarmthCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  if (amount <= 1) {
    for (let i = 0; i < samples; i++) {
      curve[i] = (i * 2) / (samples - 1) - 1;
    }
    return curve;
  }
  // Asymmetric analog magnetic tape saturation (soft odd + subtle even harmonics)
  const normAmt = Math.min(1, amount / 100);
  const drive = 1 + normAmt * 3.6;
  const bias = normAmt * 0.085;
  const dcOffset = Math.tanh(bias * drive);
  const maxPos = Math.tanh((1 + bias) * drive) - dcOffset;
  const maxNeg = Math.abs(Math.tanh((-1 + bias) * drive) - dcOffset);
  const scale = Math.max(maxPos, maxNeg, 0.0001);

  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = (Math.tanh((x + bias) * drive) - dcOffset) / scale;
  }
  return curve;
}

function buildReverbImpulse(ctx: BaseAudioContext, spaceId: ReverbSpaceId = "room"): AudioBuffer {
  const spec = REVERB_SPACES.find((s) => s.id === spaceId) ?? REVERB_SPACES[0];
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * spec.seconds);
  const impulse = ctx.createBuffer(2, length, rate);

  // Subtle early reflection tap delays (in seconds) per acoustic space
  const earlyTaps =
    spaceId === "hall"
      ? [0.019, 0.031, 0.047, 0.068]
      : spaceId === "plate"
        ? [0.007, 0.013, 0.021, 0.034]
        : [0.011, 0.018, 0.029, 0.041];

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    const damp = spec.damping;
    const oneMinusDamp = 1 - damp;

    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, spec.decay);
      const white = Math.random() * 2 - 1;
      lp = lp * damp + white * oneMinusDamp;
      // Gentle pre-delay fade-in over first 8ms for cleaner transient preservation
      const preEnv = Math.min(1, i / Math.max(1, rate * 0.008));
      data[i] = lp * env * preEnv * 0.56;
    }

    // Add stereo-offset early reflections
    earlyTaps.forEach((tapSec, idx) => {
      const offset = Math.floor((tapSec + ch * 0.0023 * (idx + 1)) * rate);
      if (offset < length) {
        data[offset] += (idx % 2 === 0 ? 1 : -1) * (0.28 / (idx + 1));
      }
    });
  }
  return impulse;
}

function buildRainBuffer(ctx: BaseAudioContext, seconds = 7): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let dropEnv = 0;
    let dropTone = 0;
    let dropFreq = 1600;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.048;
      b6 = white * 0.115926;

      if (Math.random() < 0.00042) {
        dropEnv = 0.14 + Math.random() * 0.16;
        dropFreq = 1100 + Math.random() * 1400;
      }
      let drop = 0;
      if (dropEnv > 0.001) {
        dropTone += (2 * Math.PI * dropFreq) / sampleRate;
        drop = (Math.sin(dropTone) * 0.3 + white * 0.7) * dropEnv * 0.38;
        dropEnv *= 0.9955;
      }
      const swell = 0.86 + 0.14 * Math.sin((i / sampleRate) * 0.55 + ch * 1.8);
      out[i] = (pink + drop) * swell;
    }
    createSeamlessFade(out, Math.floor(sampleRate * 0.3));
  }
  return buffer;
}

function buildVinylBuffer(ctx: BaseAudioContext, seconds = 8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let lp = 0;
    let crackleEnv = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lp = lp * 0.945 + white * 0.055;
      let sample = lp * 0.058 + white * 0.009;

      const r = Math.random();
      if (r < 0.00024) {
        crackleEnv = (0.32 + Math.random() * 0.42) * (Math.random() > 0.5 ? 1 : -1);
      } else if (r < 0.001) {
        crackleEnv = (0.08 + Math.random() * 0.13) * (Math.random() > 0.5 ? 1 : -1);
      }
      sample += crackleEnv;
      crackleEnv *= 0.81;

      // 33.3 RPM rotational dust floor modulation (0.555 Hz)
      const wobble = 0.92 + 0.08 * Math.sin((i / sampleRate) * Math.PI * 2 * 0.555 + ch * 0.45);
      out[i] = sample * wobble;
    }
    createSeamlessFade(out, Math.floor(sampleRate * 0.18));
  }
  return buffer;
}

function buildCafeBuffer(ctx: BaseAudioContext, seconds = 8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let brown = 0, lp1 = 0, lp2 = 0;
    let clinkEnv = 0, clinkFreq = 2600, clinkPhase = 0;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const white = Math.random() * 2 - 1;
      brown = (brown + 0.03 * white) / 1.03;

      const voiceMod1 = 0.55 + 0.45 * Math.sin(t * 2.1 + ch * 1.1) * Math.sin(t * 0.47);
      const voiceMod2 = 0.5 + 0.5 * Math.sin(t * 3.4 + 2.2) * Math.cos(t * 0.73 + ch);
      lp1 = lp1 * 0.92 + white * 0.08;
      lp2 = lp2 * 0.85 + lp1 * 0.15;

      let sample = brown * 0.42 + lp2 * 0.22 * voiceMod1 + lp1 * 0.09 * voiceMod2;

      if (Math.random() < 0.000045) {
        clinkEnv = 0.08 + Math.random() * 0.05;
        clinkFreq = 2100 + Math.random() * 1400;
      }
      if (clinkEnv > 0.0005) {
        clinkPhase += (2 * Math.PI * clinkFreq) / sampleRate;
        sample += Math.sin(clinkPhase) * clinkEnv;
        clinkEnv *= 0.9978;
      }

      out[i] = sample * 0.65;
    }
    createSeamlessFade(out, Math.floor(sampleRate * 0.3));
  }
  return buffer;
}

function buildFireplaceBuffer(ctx: BaseAudioContext, seconds = 8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let rumble = 0;
    let popEnv = 0;
    let popTone = 0;
    let popFreq = 900;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const white = Math.random() * 2 - 1;
      rumble = rumble * 0.978 + white * 0.022;

      const flicker = 0.66 + 0.34 * Math.sin(t * 3.8 + ch * 1.2) * Math.cos(t * 1.5);
      let sample = rumble * 0.74 * flicker;

      const r = Math.random();
      if (r < 0.00018) {
        popEnv = 0.44 + Math.random() * 0.32;
        popFreq = 750 + Math.random() * 1800;
      } else if (r < 0.00072) {
        popEnv = 0.14 + Math.random() * 0.16;
        popFreq = 1200 + Math.random() * 2100;
      }

      if (popEnv > 0.001) {
        popTone += (2 * Math.PI * popFreq) / sampleRate;
        sample += (Math.sin(popTone) * 0.4 + white * 0.6) * popEnv;
        popEnv *= 0.942;
      }

      out[i] = Math.max(-0.95, Math.min(0.95, sample * 0.78));
    }
    createSeamlessFade(out, Math.floor(sampleRate * 0.25));
  }
  return buffer;
}

function buildNightWindBuffer(ctx: BaseAudioContext, seconds = 10): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let lp1 = 0;
    let lp2 = 0;
    let cricketPhase = 0;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const white = Math.random() * 2 - 1;
      const coeff = 0.948 + 0.032 * Math.sin(t * 0.42 + ch * 1.6);
      lp1 = lp1 * coeff + white * (1 - coeff);
      lp2 = lp2 * 0.92 + lp1 * 0.08;

      const gust = 0.56 + 0.44 * Math.sin(t * 0.32 + ch * 1.2);
      let sample = lp2 * 0.95 * gust;

      const chirpGate = Math.max(0, Math.sin(t * 1.15 + ch * 0.7) - 0.76) * 4;
      const pulse = Math.max(0, Math.sin(t * 28));
      cricketPhase += (2 * Math.PI * (3950 + ch * 110)) / sampleRate;
      sample += Math.sin(cricketPhase) * chirpGate * pulse * 0.011;

      out[i] = sample * 0.8;
    }
    createSeamlessFade(out, Math.floor(sampleRate * 0.4));
  }
  return buffer;
}

function buildSoftKeysBuffer(ctx: BaseAudioContext, seconds = 8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const events: Array<{ sample: number; amp: number; freq: number; pan: number }> = [];
  let cursor = Math.floor(sampleRate * 0.25);
  while (cursor < length - sampleRate * 0.3) {
    const burstLen = 4 + Math.floor(Math.random() * 9);
    for (let k = 0; k < burstLen && cursor < length - sampleRate * 0.2; k++) {
      events.push({
        sample: cursor,
        amp: 0.18 + Math.random() * 0.14,
        freq: 320 + Math.random() * 260,
        pan: (Math.random() - 0.5) * 0.6,
      });
      cursor += Math.floor(sampleRate * (0.1 + Math.random() * 0.14));
    }
    cursor += Math.floor(sampleRate * (0.45 + Math.random() * 0.85));
  }

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    for (const ev of events) {
      const gain = ev.amp * (ch === 0 ? 1 - Math.max(0, ev.pan) : 1 + Math.min(0, ev.pan));
      const clickLen = Math.floor(sampleRate * 0.028);
      for (let j = 0; j < clickLen && ev.sample + j < length; j++) {
        const t = j / sampleRate;
        const env = Math.exp(-t * 145);
        const thock = Math.sin(2 * Math.PI * ev.freq * t) * 0.65;
        const tact = (Math.random() * 2 - 1) * Math.exp(-t * 380) * 0.35;
        out[ev.sample + j] += (thock + tact) * env * gain;
      }
    }
    createSeamlessFade(out, Math.floor(sampleRate * 0.15));
  }

  return buffer;
}

function buildPinkNoiseBuffer(ctx: BaseAudioContext, seconds = 8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
      b6 = white * 0.115926;
      out[i] = Math.max(-0.95, Math.min(0.95, pink));
    }
    createSeamlessFade(out, Math.floor(sampleRate * 0.25));
  }
  return buffer;
}

function buildBrownNoiseBuffer(ctx: BaseAudioContext, seconds = 8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      out[i] = Math.max(-0.95, Math.min(0.95, lastOut * 2.8));
    }
    createSeamlessFade(out, Math.floor(sampleRate * 0.3));
  }
  return buffer;
}

function buildWhiteNoiseBuffer(ctx: BaseAudioContext, seconds = 6): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lp = lp * 0.55 + white * 0.45;
      out[i] = lp * 0.22;
    }
    createSeamlessFade(out, Math.floor(sampleRate * 0.2));
  }
  return buffer;
}

function encodeStereoWav(audioBuffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, audioBuffer.numberOfChannels);
  const sampleRate = audioBuffer.sampleRate;
  const numFrames = audioBuffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataByteLength = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataByteLength, true);

  const left = audioBuffer.getChannelData(0);
  const right = numChannels > 1 ? audioBuffer.getChannelData(1) : left;

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const r = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function buildTrimmedLoopBuffer(
  ctx: BaseAudioContext,
  decoded: AudioBuffer,
  trimStartSec: number,
  trimEndSec: number,
  crossfadeSec: number
): AudioBuffer {
  const rate = decoded.sampleRate;
  const startSec = Math.max(0, Math.min(decoded.duration - 0.5, trimStartSec));
  const endSec = Math.max(startSec + 0.5, Math.min(decoded.duration, trimEndSec > 0 ? trimEndSec : decoded.duration));

  const startSample = Math.floor(startSec * rate);
  const endSample = Math.floor(endSec * rate);
  const rawLength = Math.max(1, endSample - startSample);
  const xfadeSamples = Math.min(Math.floor(crossfadeSec * rate), Math.floor(rawLength / 3));
  const outLength = Math.max(1, rawLength - xfadeSamples);
  const channels = decoded.numberOfChannels;

  const out = ctx.createBuffer(channels, outLength, rate);
  for (let ch = 0; ch < channels; ch++) {
    const src = decoded.getChannelData(ch);
    const dst = out.getChannelData(ch);

    for (let i = 0; i < outLength; i++) {
      dst[i] = src[startSample + i];
    }

    if (xfadeSamples > 32) {
      for (let i = 0; i < xfadeSamples; i++) {
        const t = i / xfadeSamples;
        const fadeIn = Math.sin(t * Math.PI * 0.5);
        const fadeOut = Math.cos(t * Math.PI * 0.5);
        const headSample = src[startSample + i];
        const tailSample = src[startSample + outLength + i];
        dst[i] = headSample * fadeIn + tailSample * fadeOut;
      }
    }
  }

  return out;
}

function buildStereoWidthStage(
  ctx: BaseAudioContext,
  input: AudioNode,
  widthPercent: number
): {
  output: ChannelMergerNode;
  llGain: GainNode;
  rlGain: GainNode;
  lrGain: GainNode;
  rrGain: GainNode;
} {
  const splitter = ctx.createChannelSplitter(2);
  const merger = ctx.createChannelMerger(2);

  const w = Math.max(0, Math.min(1.5, widthPercent / 100));
  const same = 0.5 + 0.5 * w;
  const cross = 0.5 - 0.5 * w;

  const llGain = ctx.createGain();
  const rlGain = ctx.createGain();
  const lrGain = ctx.createGain();
  const rrGain = ctx.createGain();

  llGain.gain.value = same;
  rrGain.gain.value = same;
  rlGain.gain.value = cross;
  lrGain.gain.value = cross;

  input.connect(splitter);
  splitter.connect(llGain, 0);
  splitter.connect(lrGain, 0);
  splitter.connect(rlGain, 1);
  splitter.connect(rrGain, 1);

  llGain.connect(merger, 0, 0);
  rlGain.connect(merger, 0, 0);
  lrGain.connect(merger, 0, 1);
  rrGain.connect(merger, 0, 1);

  return { output: merger, llGain, rlGain, lrGain, rrGain };
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private safetyLimiter: DynamicsCompressorNode | null = null;
  private musicGain: GainNode | null = null;
  private deckAGain: GainNode | null = null;
  private deckBGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private videoGain: GainNode | null = null;

  // Mastering FX chain
  private eqLow: BiquadFilterNode | null = null;
  private eqMid: BiquadFilterNode | null = null;
  private eqHigh: BiquadFilterNode | null = null;
  private tapeShaper: WaveShaperNode | null = null;
  private tapeLp: BiquadFilterNode | null = null;

  // Tape Wow & Flutter (dual-LFO modulated delay)
  private flutterDelay: DelayNode | null = null;
  private wowDepthGain: GainNode | null = null;
  private flutterDepthGain: GainNode | null = null;

  // Mid/Side Stereo Width Matrix
  private widthLL: GainNode | null = null;
  private widthRL: GainNode | null = null;
  private widthLR: GainNode | null = null;
  private widthRR: GainNode | null = null;

  // Bus Glue Compressor & Auto Makeup
  private busComp: DynamicsCompressorNode | null = null;
  private busMakeup: GainNode | null = null;

  // Reverb Space
  private reverbNode: ConvolverNode | null = null;
  private reverbDry: GainNode | null = null;
  private reverbWet: GainNode | null = null;
  private lastReverbSpace: ReverbSpaceId = "room";

  // 6 Foley GainNodes + 3 Colored Focus Noise GainNodes
  private rainGain: GainNode | null = null;
  private vinylGain: GainNode | null = null;
  private cafeGain: GainNode | null = null;
  private fireGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private keysGain: GainNode | null = null;
  private pinkGain: GainNode | null = null;
  private brownGain: GainNode | null = null;
  private whiteGain: GainNode | null = null;

  // True Stereo Binaural Beats Stage
  private binauralOscL: OscillatorNode | null = null;
  private binauralOscR: OscillatorNode | null = null;
  private binauralGain: GainNode | null = null;

  private analyser: AnalyserNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private meterBufL: Float32Array<ArrayBuffer> | null = null;
  private meterBufR: Float32Array<ArrayBuffer> | null = null;
  private mediaStreamDest: MediaStreamAudioDestinationNode | null = null;

  private deckAEl: HTMLAudioElement | null = null;
  private deckBEl: HTMLAudioElement | null = null;
  private radioEl: HTMLAudioElement | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private deckASource: MediaElementAudioSourceNode | null = null;
  private deckBSource: MediaElementAudioSourceNode | null = null;
  private radioSource: MediaElementAudioSourceNode | null = null;
  private videoSource: MediaElementAudioSourceNode | null = null;
  private activeDeck: "A" | "B" = "A";
  private foleyStarted = false;
  private lastWarmth = -1;

  public bindAudioElements(deckA: HTMLAudioElement, deckB: HTMLAudioElement): void {
    this.deckAEl = deckA;
    this.deckBEl = deckB;
  }

  public bindRadioElement(radioEl: HTMLAudioElement): void {
    this.radioEl = radioEl;
  }

  public bindVideoElement(videoEl: HTMLVideoElement): void {
    this.videoEl = videoEl;
  }

  public setRadioActive(active: boolean): void {
    if (!this.ctx || !this.radioGain) return;
    this.radioGain.gain.setTargetAtTime(active ? 1 : 0, this.ctx.currentTime, 0.04);
  }

  public setVideoActive(active: boolean): void {
    if (!this.ctx || !this.videoGain) return;
    this.videoGain.gain.setTargetAtTime(active ? 1 : 0, this.ctx.currentTime, 0.04);
  }

  public getActiveDeckName(): "A" | "B" {
    return this.activeDeck;
  }

  public getActiveAudioElement(): HTMLAudioElement | null {
    return this.activeDeck === "A" ? this.deckAEl : this.deckBEl;
  }

  public getInactiveAudioElement(): HTMLAudioElement | null {
    return this.activeDeck === "A" ? this.deckBEl : this.deckAEl;
  }

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1;

      // Soft analog safety ceiling limiter to prevent digital clipping with EQ + foley stacked
      this.safetyLimiter = this.ctx.createDynamicsCompressor();
      this.safetyLimiter.threshold.value = -1.5;
      this.safetyLimiter.knee.value = 6;
      this.safetyLimiter.ratio.value = 14;
      this.safetyLimiter.attack.value = 0.003;
      this.safetyLimiter.release.value = 0.12;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.8;

      // True stereo L/R metering analysers for analog VU needles
      const meterSplitter = this.ctx.createChannelSplitter(2);
      this.analyserL = this.ctx.createAnalyser();
      this.analyserL.fftSize = 256;
      this.analyserL.smoothingTimeConstant = 0.6;
      this.analyserR = this.ctx.createAnalyser();
      this.analyserR.fftSize = 256;
      this.analyserR.smoothingTimeConstant = 0.6;
      this.meterBufL = new Float32Array(new ArrayBuffer(256 * 4));
      this.meterBufR = new Float32Array(new ArrayBuffer(256 * 4));

      this.mediaStreamDest = this.ctx.createMediaStreamDestination();

      this.masterGain.connect(this.safetyLimiter);
      this.safetyLimiter.connect(this.analyser);
      this.safetyLimiter.connect(meterSplitter);
      meterSplitter.connect(this.analyserL, 0);
      meterSplitter.connect(this.analyserR, 1);
      this.analyser.connect(this.ctx.destination);
      this.safetyLimiter.connect(this.mediaStreamDest);

      // Mastering FX Chain:
      // DeckA/B -> 3-Band EQ -> Tape Saturation -> Tape LPF -> Wow & Flutter Delay -> Stereo Width -> Reverb -> Bus Comp -> MusicGain -> Master
      this.eqLow = this.ctx.createBiquadFilter();
      this.eqLow.type = "lowshelf";
      this.eqLow.frequency.value = 120;

      this.eqMid = this.ctx.createBiquadFilter();
      this.eqMid.type = "peaking";
      this.eqMid.frequency.value = 1100;
      this.eqMid.Q.value = 0.9;

      this.eqHigh = this.ctx.createBiquadFilter();
      this.eqHigh.type = "highshelf";
      this.eqHigh.frequency.value = 6500;

      this.tapeShaper = this.ctx.createWaveShaper();
      this.tapeShaper.curve = createWarmthCurve(DEFAULT_MASTERING_FX.tapeWarmth);
      this.tapeShaper.oversample = "2x";

      this.tapeLp = this.ctx.createBiquadFilter();
      this.tapeLp.type = "lowpass";
      this.tapeLp.frequency.value = 15500;

      // Dual-LFO Tape Wow & Flutter
      this.flutterDelay = this.ctx.createDelay(0.05);
      this.flutterDelay.delayTime.value = 0.012;

      const wowLfo = this.ctx.createOscillator();
      wowLfo.type = "sine";
      wowLfo.frequency.value = 0.45;
      this.wowDepthGain = this.ctx.createGain();
      this.wowDepthGain.gain.value = 0.00025;
      wowLfo.connect(this.wowDepthGain);
      this.wowDepthGain.connect(this.flutterDelay.delayTime);
      wowLfo.start();

      const flutterLfo = this.ctx.createOscillator();
      flutterLfo.type = "sine";
      flutterLfo.frequency.value = 3.7;
      this.flutterDepthGain = this.ctx.createGain();
      this.flutterDepthGain.gain.value = 0.00008;
      flutterLfo.connect(this.flutterDepthGain);
      this.flutterDepthGain.connect(this.flutterDelay.delayTime);
      flutterLfo.start();

      // Stereo Width M/S matrix
      const widthStage = buildStereoWidthStage(this.ctx, this.flutterDelay, DEFAULT_MASTERING_FX.stereoWidth ?? 100);
      this.widthLL = widthStage.llGain;
      this.widthRL = widthStage.rlGain;
      this.widthLR = widthStage.lrGain;
      this.widthRR = widthStage.rrGain;

      // Selectable Reverb Space
      this.lastReverbSpace = DEFAULT_MASTERING_FX.reverbSpace ?? "room";
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = buildReverbImpulse(this.ctx, this.lastReverbSpace);

      this.reverbDry = this.ctx.createGain();
      this.reverbDry.gain.value = 0.9;

      this.reverbWet = this.ctx.createGain();
      this.reverbWet.gain.value = 0.14;

      // Analog Bus Glue Compressor + Makeup Gain
      this.busComp = this.ctx.createDynamicsCompressor();
      this.busComp.threshold.value = -16;
      this.busComp.knee.value = 14;
      this.busComp.ratio.value = 2.4;
      this.busComp.attack.value = 0.018;
      this.busComp.release.value = 0.18;

      this.busMakeup = this.ctx.createGain();
      this.busMakeup.gain.value = 1.08;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.85;

      this.deckAGain = this.ctx.createGain();
      this.deckAGain.gain.value = 1;

      this.deckBGain = this.ctx.createGain();
      this.deckBGain.gain.value = 0;

      this.radioGain = this.ctx.createGain();
      this.radioGain.gain.value = 1;

      this.videoGain = this.ctx.createGain();
      this.videoGain.gain.value = 1;

      this.deckAGain.connect(this.eqLow);
      this.deckBGain.connect(this.eqLow);
      this.radioGain.connect(this.eqLow);
      this.videoGain.connect(this.eqLow);
      this.eqLow.connect(this.eqMid);
      this.eqMid.connect(this.eqHigh);
      this.eqHigh.connect(this.tapeShaper);
      this.tapeShaper.connect(this.tapeLp);
      this.tapeLp.connect(this.flutterDelay);

      widthStage.output.connect(this.reverbDry);
      widthStage.output.connect(this.reverbNode);
      this.reverbNode.connect(this.reverbWet);

      this.reverbDry.connect(this.busComp);
      this.reverbWet.connect(this.busComp);
      this.busComp.connect(this.busMakeup);
      this.busMakeup.connect(this.musicGain);
      this.musicGain.connect(this.masterGain);

      // 6 Foley channels
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      this.rainGain.connect(this.masterGain);

      this.vinylGain = this.ctx.createGain();
      this.vinylGain.gain.value = 0;
      this.vinylGain.connect(this.masterGain);

      this.cafeGain = this.ctx.createGain();
      this.cafeGain.gain.value = 0;
      this.cafeGain.connect(this.masterGain);

      this.fireGain = this.ctx.createGain();
      this.fireGain.gain.value = 0;
      this.fireGain.connect(this.masterGain);

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      this.windGain.connect(this.masterGain);

      this.keysGain = this.ctx.createGain();
      this.keysGain.gain.value = 0;
      this.keysGain.connect(this.masterGain);

      // 3 Colored Focus Noise channels (Pink, Brown, Soft White)
      this.pinkGain = this.ctx.createGain();
      this.pinkGain.gain.value = 0;
      this.pinkGain.connect(this.masterGain);

      this.brownGain = this.ctx.createGain();
      this.brownGain.gain.value = 0;
      this.brownGain.connect(this.masterGain);

      this.whiteGain = this.ctx.createGain();
      this.whiteGain.gain.value = 0;
      this.whiteGain.connect(this.masterGain);

      // Stereo Binaural Beat Generator (hard-panned L/R sine oscillators directly to master bus)
      this.binauralGain = this.ctx.createGain();
      this.binauralGain.gain.value = 0;
      this.binauralGain.connect(this.masterGain);

      const panL = this.ctx.createStereoPanner();
      panL.pan.value = -1;
      const panR = this.ctx.createStereoPanner();
      panR.pan.value = 1;

      this.binauralOscL = this.ctx.createOscillator();
      this.binauralOscL.type = "sine";
      this.binauralOscL.frequency.value = 216;
      this.binauralOscL.connect(panL);
      panL.connect(this.binauralGain);
      this.binauralOscL.start();

      this.binauralOscR = this.ctx.createOscillator();
      this.binauralOscR.type = "sine";
      this.binauralOscR.frequency.value = 226;
      this.binauralOscR.connect(panR);
      panR.connect(this.binauralGain);
      this.binauralOscR.start();
    }

    if (this.deckAEl && !this.deckASource && this.deckAGain) {
      try {
        this.deckASource = this.ctx.createMediaElementSource(this.deckAEl);
        this.deckASource.connect(this.deckAGain);
      } catch {
        // Already bound
      }
    }

    if (this.deckBEl && !this.deckBSource && this.deckBGain) {
      try {
        this.deckBSource = this.ctx.createMediaElementSource(this.deckBEl);
        this.deckBSource.connect(this.deckBGain);
      } catch {
        // Already bound
      }
    }

    if (this.radioEl && !this.radioSource && this.radioGain) {
      try {
        this.radioSource = this.ctx.createMediaElementSource(this.radioEl);
        this.radioSource.connect(this.radioGain);
      } catch {
        // Already bound
      }
    }

    if (this.videoEl && !this.videoSource && this.videoGain) {
      try {
        this.videoSource = this.ctx.createMediaElementSource(this.videoEl);
        this.videoSource.connect(this.videoGain);
      } catch {
        // Already bound
      }
    }

    if (!this.foleyStarted) {
      this.startFoleyGenerators();
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  private startFoleyGenerators(): void {
    if (
      !this.ctx ||
      !this.rainGain ||
      !this.vinylGain ||
      !this.cafeGain ||
      !this.fireGain ||
      !this.windGain ||
      !this.keysGain
    ) {
      return;
    }
    this.foleyStarted = true;

    const rainSource = this.ctx.createBufferSource();
    rainSource.buffer = buildRainBuffer(this.ctx, 7);
    rainSource.loop = true;
    const rainLp = this.ctx.createBiquadFilter();
    rainLp.type = "lowpass";
    rainLp.frequency.value = 1850;
    rainSource.connect(rainLp);
    rainLp.connect(this.rainGain);
    rainSource.start();

    const vinylSource = this.ctx.createBufferSource();
    vinylSource.buffer = buildVinylBuffer(this.ctx, 8);
    vinylSource.loop = true;
    const vinylHp = this.ctx.createBiquadFilter();
    vinylHp.type = "highpass";
    vinylHp.frequency.value = 140;
    const vinylLp = this.ctx.createBiquadFilter();
    vinylLp.type = "lowpass";
    vinylLp.frequency.value = 5400;
    vinylSource.connect(vinylHp);
    vinylHp.connect(vinylLp);
    vinylLp.connect(this.vinylGain);
    vinylSource.start();

    const cafeSource = this.ctx.createBufferSource();
    cafeSource.buffer = buildCafeBuffer(this.ctx, 8);
    cafeSource.loop = true;
    const cafeLp = this.ctx.createBiquadFilter();
    cafeLp.type = "lowpass";
    cafeLp.frequency.value = 1350;
    cafeSource.connect(cafeLp);
    cafeLp.connect(this.cafeGain);
    cafeSource.start();

    const fireSource = this.ctx.createBufferSource();
    fireSource.buffer = buildFireplaceBuffer(this.ctx, 8);
    fireSource.loop = true;
    const fireLp = this.ctx.createBiquadFilter();
    fireLp.type = "lowpass";
    fireLp.frequency.value = 3400;
    fireSource.connect(fireLp);
    fireLp.connect(this.fireGain);
    fireSource.start();

    const windSource = this.ctx.createBufferSource();
    windSource.buffer = buildNightWindBuffer(this.ctx, 10);
    windSource.loop = true;
    const windLp = this.ctx.createBiquadFilter();
    windLp.type = "lowpass";
    windLp.frequency.value = 2600;
    windSource.connect(windLp);
    windLp.connect(this.windGain);
    windSource.start();

    const keysSource = this.ctx.createBufferSource();
    keysSource.buffer = buildSoftKeysBuffer(this.ctx, 8);
    keysSource.loop = true;
    const keysLp = this.ctx.createBiquadFilter();
    keysLp.type = "lowpass";
    keysLp.frequency.value = 2400;
    keysSource.connect(keysLp);
    keysLp.connect(this.keysGain);
    keysSource.start();

    if (this.pinkGain) {
      const pinkSource = this.ctx.createBufferSource();
      pinkSource.buffer = buildPinkNoiseBuffer(this.ctx, 8);
      pinkSource.loop = true;
      const pinkLp = this.ctx.createBiquadFilter();
      pinkLp.type = "lowpass";
      pinkLp.frequency.value = 4600;
      pinkSource.connect(pinkLp);
      pinkLp.connect(this.pinkGain);
      pinkSource.start();
    }

    if (this.brownGain) {
      const brownSource = this.ctx.createBufferSource();
      brownSource.buffer = buildBrownNoiseBuffer(this.ctx, 8);
      brownSource.loop = true;
      const brownLp = this.ctx.createBiquadFilter();
      brownLp.type = "lowpass";
      brownLp.frequency.value = 980;
      brownSource.connect(brownLp);
      brownLp.connect(this.brownGain);
      brownSource.start();
    }

    if (this.whiteGain) {
      const whiteSource = this.ctx.createBufferSource();
      whiteSource.buffer = buildWhiteNoiseBuffer(this.ctx, 6);
      whiteSource.loop = true;
      const whiteLp = this.ctx.createBiquadFilter();
      whiteLp.type = "lowpass";
      whiteLp.frequency.value = 6200;
      whiteSource.connect(whiteLp);
      whiteLp.connect(this.whiteGain);
      whiteSource.start();
    }
  }

  public applyDeckElementProps(el: HTMLAudioElement, settings: MixerSettings): void {
    el.playbackRate = settings.playbackRate;
    const pitchEl = el as HTMLAudioElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    if ("preservesPitch" in pitchEl) {
      pitchEl.preservesPitch = settings.preservePitch;
    }
    if ("webkitPreservesPitch" in pitchEl) {
      pitchEl.webkitPreservesPitch = settings.preservePitch;
    }
  }

  public applyMixer(settings: MixerSettings, foleyActive: boolean): void {
    const hasAnyFoley =
      settings.rainLevel > 0 ||
      settings.vinylLevel > 0 ||
      settings.cafeLevel > 0 ||
      settings.fireplaceLevel > 0 ||
      settings.nightWindLevel > 0 ||
      settings.softKeysLevel > 0 ||
      (settings.pinkNoiseLevel ?? 0) > 0 ||
      (settings.brownNoiseLevel ?? 0) > 0 ||
      (settings.whiteNoiseLevel ?? 0) > 0;
    const binauralOn = Boolean(settings.binaural?.enabled && (settings.binaural?.level ?? 0) > 0);

    if ((foleyActive && hasAnyFoley) || binauralOn) {
      this.ensureContext();
    }

    if (this.deckAEl) this.applyDeckElementProps(this.deckAEl, settings);
    if (this.deckBEl) this.applyDeckElementProps(this.deckBEl, settings);

    if (
      !this.ctx ||
      !this.masterGain ||
      !this.musicGain ||
      !this.rainGain ||
      !this.vinylGain ||
      !this.cafeGain ||
      !this.fireGain ||
      !this.windGain ||
      !this.keysGain ||
      !this.eqLow ||
      !this.eqMid ||
      !this.eqHigh ||
      !this.tapeShaper ||
      !this.tapeLp ||
      !this.reverbDry ||
      !this.reverbWet ||
      !this.reverbNode ||
      !this.wowDepthGain ||
      !this.flutterDepthGain ||
      !this.widthLL ||
      !this.widthRL ||
      !this.widthLR ||
      !this.widthRR ||
      !this.busComp ||
      !this.busMakeup
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const bypassed = Boolean(settings.fxBypassed);
    const fx: MasteringFxState = bypassed
      ? {
          eqLowDb: 0,
          eqMidDb: 0,
          eqHighDb: 0,
          tapeWarmth: 0,
          reverbMix: 0,
          tapeFlutter: 0,
          busComp: 0,
          stereoWidth: 100,
          reverbSpace: settings.fx?.reverbSpace ?? "room",
          eqPreset: "flat",
        }
      : { ...DEFAULT_MASTERING_FX, ...(settings.fx ?? {}) };

    // 3-band EQ
    this.eqLow.gain.setTargetAtTime(fx.eqLowDb, now, 0.03);
    this.eqMid.gain.setTargetAtTime(fx.eqMidDb, now, 0.03);
    this.eqHigh.gain.setTargetAtTime(fx.eqHighDb, now, 0.03);

    // Tape Warmth saturation + analog high-end rolloff
    if (Math.abs(fx.tapeWarmth - this.lastWarmth) >= 1) {
      this.tapeShaper.curve = createWarmthCurve(fx.tapeWarmth);
      this.lastWarmth = fx.tapeWarmth;
    }
    const warmthCutoff = 18800 - (fx.tapeWarmth / 100) * 14200;
    this.tapeLp.frequency.setTargetAtTime(warmthCutoff, now, 0.04);

    // Analog Tape Wow & Flutter pitch modulation
    const flutterNorm = Math.max(0, Math.min(1, (fx.tapeFlutter ?? 0) / 100));
    this.wowDepthGain.gain.setTargetAtTime(flutterNorm * 0.0022, now, 0.05);
    this.flutterDepthGain.gain.setTargetAtTime(flutterNorm * 0.00055, now, 0.05);

    // Mid/Side Stereo Width (0% mono -> 100% natural -> 150% wide)
    const widthFactor = Math.max(0, Math.min(1.5, (fx.stereoWidth ?? 100) / 100));
    const same = 0.5 + 0.5 * widthFactor;
    const cross = 0.5 - 0.5 * widthFactor;
    this.widthLL.gain.setTargetAtTime(same, now, 0.04);
    this.widthRR.gain.setTargetAtTime(same, now, 0.04);
    this.widthRL.gain.setTargetAtTime(cross, now, 0.04);
    this.widthLR.gain.setTargetAtTime(cross, now, 0.04);

    // Reverb Space Impulse + Wet/Dry Balance
    const targetSpace: ReverbSpaceId = fx.reverbSpace ?? "room";
    if (targetSpace !== this.lastReverbSpace) {
      this.reverbNode.buffer = buildReverbImpulse(this.ctx, targetSpace);
      this.lastReverbSpace = targetSpace;
    }
    const wet = (fx.reverbMix / 100) * 0.64;
    const dry = 1 - (fx.reverbMix / 100) * 0.25;
    this.reverbDry.gain.setTargetAtTime(dry, now, 0.04);
    this.reverbWet.gain.setTargetAtTime(wet, now, 0.04);

    // Analog Bus Glue Compressor + Makeup Gain
    const compNorm = Math.max(0, Math.min(1, (fx.busComp ?? 0) / 100));
    const threshold = compNorm <= 0.01 ? -1 : -6 - compNorm * 22; // -6 dB to -28 dB
    const ratio = 1 + compNorm * 5; // 1:1 to 6:1
    const makeup = 1 + compNorm * 0.34;
    this.busComp.threshold.setTargetAtTime(threshold, now, 0.04);
    this.busComp.ratio.setTargetAtTime(ratio, now, 0.04);
    this.busMakeup.gain.setTargetAtTime(makeup, now, 0.04);

    // Master & Track Volume
    this.masterGain.gain.setTargetAtTime(settings.isMuted ? 0 : 1, now, 0.03);
    this.musicGain.gain.setTargetAtTime(settings.musicVolume / 100, now, 0.03);

    // 6 Foley Channels + 3 Colored Focus Noise Channels
    this.rainGain.gain.setTargetAtTime(foleyActive ? (settings.rainLevel / 100) * 0.52 : 0, now, 0.05);
    this.vinylGain.gain.setTargetAtTime(foleyActive ? (settings.vinylLevel / 100) * 0.42 : 0, now, 0.05);
    this.cafeGain.gain.setTargetAtTime(foleyActive ? (settings.cafeLevel / 100) * 0.45 : 0, now, 0.05);
    this.fireGain.gain.setTargetAtTime(foleyActive ? (settings.fireplaceLevel / 100) * 0.48 : 0, now, 0.05);
    this.windGain.gain.setTargetAtTime(foleyActive ? (settings.nightWindLevel / 100) * 0.45 : 0, now, 0.05);
    this.keysGain.gain.setTargetAtTime(foleyActive ? (settings.softKeysLevel / 100) * 0.42 : 0, now, 0.05);

    if (this.pinkGain) {
      this.pinkGain.gain.setTargetAtTime(foleyActive ? ((settings.pinkNoiseLevel ?? 0) / 100) * 0.46 : 0, now, 0.05);
    }
    if (this.brownGain) {
      this.brownGain.gain.setTargetAtTime(foleyActive ? ((settings.brownNoiseLevel ?? 0) / 100) * 0.52 : 0, now, 0.05);
    }
    if (this.whiteGain) {
      this.whiteGain.gain.setTargetAtTime(foleyActive ? ((settings.whiteNoiseLevel ?? 0) / 100) * 0.36 : 0, now, 0.05);
    }

    // Stereo Binaural Beats (runs independently of foleyActive when enabled)
    if (this.binauralGain && this.binauralOscL && this.binauralOscR) {
      const bin = settings.binaural;
      const active = Boolean(bin?.enabled);
      const carrier = Math.max(120, Math.min(480, bin?.carrierHz ?? 216));
      const beat = Math.max(1, Math.min(45, bin?.beatHz ?? 10));
      const level = Math.max(0, Math.min(100, bin?.level ?? 35));
      this.binauralOscL.frequency.setTargetAtTime(carrier, now, 0.06);
      this.binauralOscR.frequency.setTargetAtTime(carrier + beat, now, 0.06);
      this.binauralGain.gain.setTargetAtTime(active ? (level / 100) * 0.2 : 0, now, 0.08);
    }
  }

  public resetDecksToActive(deck: "A" | "B" = "A"): void {
    this.activeDeck = deck;
    if (this.ctx && this.deckAGain && this.deckBGain) {
      const now = this.ctx.currentTime;
      this.deckAGain.gain.cancelScheduledValues(now);
      this.deckBGain.gain.cancelScheduledValues(now);
      this.deckAGain.gain.setValueAtTime(deck === "A" ? 1 : 0, now);
      this.deckBGain.gain.setValueAtTime(deck === "B" ? 1 : 0, now);
    }
  }

  public async performCrossfade(
    nextUrl: string,
    crossfadeSec: number,
    startSec: number,
    settings: MixerSettings
  ): Promise<"A" | "B"> {
    const ctx = this.ensureContext();
    const outgoingEl = this.getActiveAudioElement();
    const incomingEl = this.getInactiveAudioElement();
    const outGain = this.activeDeck === "A" ? this.deckAGain : this.deckBGain;
    const inGain = this.activeDeck === "A" ? this.deckBGain : this.deckAGain;
    const nextDeck: "A" | "B" = this.activeDeck === "A" ? "B" : "A";

    if (!incomingEl || !outGain || !inGain) {
      return this.activeDeck;
    }

    incomingEl.src = nextUrl;
    incomingEl.currentTime = Math.max(0, startSec);
    incomingEl.loop = false;
    this.applyDeckElementProps(incomingEl, settings);

    const fadeDur = Math.max(0.15, Math.min(10, crossfadeSec));
    const now = ctx.currentTime;
    const startOutVal = Math.max(0.0001, outGain.gain.value);

    inGain.gain.cancelScheduledValues(now);
    outGain.gain.cancelScheduledValues(now);
    inGain.gain.setValueAtTime(0.0001, now);
    outGain.gain.setValueAtTime(startOutVal, now);

    try {
      await incomingEl.play();
    } catch {
      // Browser autoplay guard fallback
    }

    // True equal-power sinusoidal crossfade curves (no center volume dip)
    const fadeStart = ctx.currentTime + 0.01;
    inGain.gain.setValueCurveAtTime(createEqualPowerCurve("in", 1, 64), fadeStart, fadeDur);
    outGain.gain.setValueCurveAtTime(createEqualPowerCurve("out", startOutVal, 64), fadeStart, fadeDur);

    this.activeDeck = nextDeck;

    window.setTimeout(() => {
      if (outgoingEl && this.getActiveAudioElement() !== outgoingEl) {
        outgoingEl.pause();
      }
    }, Math.ceil(fadeDur * 1000) + 140);

    return nextDeck;
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser) return false;
    this.analyser.getByteFrequencyData(target);
    return true;
  }

  public getWaveformData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser) return false;
    this.analyser.getByteTimeDomainData(target);
    return true;
  }

  public triggerJamPad(padId: JamPadId, padVolume = 80): void {
    const ctx = this.ensureContext();
    const targetNode = this.eqLow ?? this.masterGain ?? ctx.destination;
    const now = ctx.currentTime;
    const vol = Math.max(0.05, Math.min(1.2, padVolume / 100));

    if (padId === "kick") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(148, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.88 * vol, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(targetNode);
      osc.start(now);
      osc.stop(now + 0.36);
      return;
    }

    if (padId === "snare") {
      // Dusty lo-fi snare: bandpassed noise + woody 190Hz body
      const noiseLen = Math.floor(ctx.sampleRate * 0.22);
      const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) ch[i] = Math.random() * 2 - 1;

      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1850;
      bp.Q.value = 0.85;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.55 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      src.connect(bp);
      bp.connect(nGain);
      nGain.connect(targetNode);
      src.start(now);
      src.stop(now + 0.21);

      const body = ctx.createOscillator();
      const bGain = ctx.createGain();
      body.type = "triangle";
      body.frequency.setValueAtTime(210, now);
      body.frequency.exponentialRampToValueAtTime(125, now + 0.09);
      bGain.gain.setValueAtTime(0.45 * vol, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      body.connect(bGain);
      bGain.connect(targetNode);
      body.start(now);
      body.stop(now + 0.12);
      return;
    }

    if (padId === "hat") {
      const noiseLen = Math.floor(ctx.sampleRate * 0.09);
      const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) ch[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 6200;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 11500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      src.connect(hp);
      hp.connect(lp);
      lp.connect(g);
      g.connect(targetNode);
      src.start(now);
      src.stop(now + 0.085);
      return;
    }

    if (padId === "rim") {
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.045);
      bp.type = "bandpass";
      bp.frequency.value = 1250;
      bp.Q.value = 2.4;
      g.gain.setValueAtTime(0.65 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(bp);
      bp.connect(g);
      g.connect(targetNode);
      osc.start(now);
      osc.stop(now + 0.07);
      return;
    }

    // Warm Jazz-Hop Rhodes Chord Stabs
    const chordMap: Record<"chord-1" | "chord-2" | "chord-3" | "chord-4", number[]> = {
      "chord-1": [146.83, 220.0, 261.63, 329.63, 392.0], // Dm9
      "chord-2": [196.0, 246.94, 329.63, 349.23, 440.0], // G13
      "chord-3": [130.81, 196.0, 246.94, 293.66, 329.63], // Cmaj9
      "chord-4": [220.0, 261.63, 329.63, 392.0, 493.88], // Am9
    };

    const notes = chordMap[padId];
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2100, now);
    lp.frequency.exponentialRampToValueAtTime(780, now + 1.15);
    const chordBus = ctx.createGain();
    chordBus.gain.setValueAtTime(0.001, now);
    chordBus.gain.linearRampToValueAtTime(0.32 * vol, now + 0.018);
    chordBus.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
    lp.connect(chordBus);
    chordBus.connect(targetNode);

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime((i % 2 === 0 ? -4 : 4) + i * 0.7, now);
      const voiceGain = ctx.createGain();
      voiceGain.gain.value = i === 0 ? 0.34 : 0.2;
      osc.connect(voiceGain);
      voiceGain.connect(lp);
      osc.start(now + i * 0.012);
      osc.stop(now + 1.4);
    });
  }

  public getStereoLevels(): { leftDb: number; rightDb: number; leftPeak: number; rightPeak: number } {
    if (!this.analyserL || !this.analyserR || !this.meterBufL || !this.meterBufR) {
      return { leftDb: -60, rightDb: -60, leftPeak: 0, rightPeak: 0 };
    }
    this.analyserL.getFloatTimeDomainData(this.meterBufL);
    this.analyserR.getFloatTimeDomainData(this.meterBufR);

    let sumL = 0;
    let sumR = 0;
    let peakL = 0;
    let peakR = 0;
    const len = this.meterBufL.length;
    for (let i = 0; i < len; i++) {
      const vl = Math.abs(this.meterBufL[i]);
      const vr = Math.abs(this.meterBufR[i]);
      sumL += vl * vl;
      sumR += vr * vr;
      if (vl > peakL) peakL = vl;
      if (vr > peakR) peakR = vr;
    }

    const rmsL = Math.sqrt(sumL / len);
    const rmsR = Math.sqrt(sumR / len);
    const leftDb = rmsL > 0.0001 ? Math.max(-60, Math.min(3, 20 * Math.log10(rmsL) + 4)) : -60;
    const rightDb = rmsR > 0.0001 ? Math.max(-60, Math.min(3, 20 * Math.log10(rmsR) + 4)) : -60;
    return { leftDb, rightDb, leftPeak: peakL, rightPeak: peakR };
  }

  public fadeMasterOut(durationSec = 6): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const cur = Math.max(0.0001, this.masterGain.gain.value);
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(cur, now);
    this.masterGain.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.2, durationSec));
  }

  public restoreMasterGain(isMuted: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(isMuted ? 0 : 1, now, 0.04);
  }

  public getMediaStream(): MediaStream | null {
    this.ensureContext();
    return this.mediaStreamDest?.stream ?? null;
  }

  public playFocusChime(): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.09 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 1.4);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 1.5);
    });
  }

  public async computeWaveformPeaks(blob: Blob, barCount = 96): Promise<number[]> {
    try {
      const arrayBuf = await blob.arrayBuffer();
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const decodeCtx = this.ctx ?? new AudioCtx();
      const audioBuffer = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
      const channel = audioBuffer.getChannelData(0);
      const blockSize = Math.max(1, Math.floor(channel.length / barCount));
      const peaks: number[] = [];

      let maxPeak = 0.01;
      for (let i = 0; i < barCount; i++) {
        const start = i * blockSize;
        let sumSq = 0;
        const step = Math.max(1, Math.floor(blockSize / 64));
        let count = 0;
        for (let j = 0; j < blockSize && start + j < channel.length; j += step) {
          const v = channel[start + j];
          sumSq += v * v;
          count++;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, count));
        peaks.push(rms);
        if (rms > maxPeak) maxPeak = rms;
      }

      return peaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
    } catch {
      return Array.from({ length: barCount }, (_, i) => 0.25 + 0.45 * Math.abs(Math.sin(i * 0.28)));
    }
  }

  public async renderMixedWav(
    trackBlob: Blob,
    settings: MixerSettings,
    trim?: TrimExportConfig
  ): Promise<Blob> {
    const arrayBuf = await trackBlob.arrayBuffer();
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const tempCtx = this.ctx ?? new AudioCtx();
    const decoded = await tempCtx.decodeAudioData(arrayBuf.slice(0));

    const trimmedBuffer = trim
      ? buildTrimmedLoopBuffer(tempCtx, decoded, trim.trimStartSec, trim.trimEndSec, trim.loopCrossfadeSec)
      : decoded;

    const rate = Math.max(0.75, Math.min(1.25, settings.playbackRate || 1));
    const sampleRate = trimmedBuffer.sampleRate;
    const outputSeconds = trimmedBuffer.duration / rate;
    const totalFrames = Math.max(1, Math.ceil(outputSeconds * sampleRate));

    const offline = new OfflineAudioContext(2, totalFrames, sampleRate);
    const fx: MasteringFxState = settings.fxBypassed
      ? {
          eqLowDb: 0,
          eqMidDb: 0,
          eqHighDb: 0,
          tapeWarmth: 0,
          reverbMix: 0,
          tapeFlutter: 0,
          busComp: 0,
          stereoWidth: 100,
          reverbSpace: settings.fx?.reverbSpace ?? "room",
          eqPreset: "flat",
        }
      : { ...DEFAULT_MASTERING_FX, ...(settings.fx ?? {}) };

    const master = offline.createGain();
    master.gain.value = 0.94;

    const limiter = offline.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 6;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;

    master.connect(limiter);
    limiter.connect(offline.destination);

    // Offline mastering FX chain matching real-time deck 1:1
    const eqLow = offline.createBiquadFilter();
    eqLow.type = "lowshelf";
    eqLow.frequency.value = 120;
    eqLow.gain.value = fx.eqLowDb;

    const eqMid = offline.createBiquadFilter();
    eqMid.type = "peaking";
    eqMid.frequency.value = 1100;
    eqMid.Q.value = 0.9;
    eqMid.gain.value = fx.eqMidDb;

    const eqHigh = offline.createBiquadFilter();
    eqHigh.type = "highshelf";
    eqHigh.frequency.value = 6500;
    eqHigh.gain.value = fx.eqHighDb;

    const shaper = offline.createWaveShaper();
    shaper.curve = createWarmthCurve(fx.tapeWarmth);
    shaper.oversample = "2x";

    const tapeLp = offline.createBiquadFilter();
    tapeLp.type = "lowpass";
    tapeLp.frequency.value = 18800 - (fx.tapeWarmth / 100) * 14200;

    // Offline Wow & Flutter
    const flutterDelay = offline.createDelay(0.05);
    flutterDelay.delayTime.value = 0.012;
    const flutterNorm = Math.max(0, Math.min(1, (fx.tapeFlutter ?? 0) / 100));
    if (flutterNorm > 0.005) {
      const wowLfo = offline.createOscillator();
      wowLfo.type = "sine";
      wowLfo.frequency.value = 0.45;
      const wowGain = offline.createGain();
      wowGain.gain.value = flutterNorm * 0.0022;
      wowLfo.connect(wowGain);
      wowGain.connect(flutterDelay.delayTime);
      wowLfo.start(0);

      const fltLfo = offline.createOscillator();
      fltLfo.type = "sine";
      fltLfo.frequency.value = 3.7;
      const fltGain = offline.createGain();
      fltGain.gain.value = flutterNorm * 0.00055;
      fltLfo.connect(fltGain);
      fltGain.connect(flutterDelay.delayTime);
      fltLfo.start(0);
    }

    // Offline Stereo Width
    const widthStage = buildStereoWidthStage(offline, flutterDelay, fx.stereoWidth ?? 100);

    // Offline Selectable Reverb Space
    const reverb = offline.createConvolver();
    reverb.buffer = buildReverbImpulse(offline, fx.reverbSpace ?? "room");

    const revDry = offline.createGain();
    revDry.gain.value = 1 - (fx.reverbMix / 100) * 0.25;
    const revWet = offline.createGain();
    revWet.gain.value = (fx.reverbMix / 100) * 0.64;

    // Offline Bus Glue Compressor + Auto Makeup
    const compNorm = Math.max(0, Math.min(1, (fx.busComp ?? 0) / 100));
    const busComp = offline.createDynamicsCompressor();
    busComp.threshold.value = compNorm <= 0.01 ? -1 : -6 - compNorm * 22;
    busComp.knee.value = 14;
    busComp.ratio.value = 1 + compNorm * 5;
    busComp.attack.value = 0.018;
    busComp.release.value = 0.18;

    const busMakeup = offline.createGain();
    busMakeup.gain.value = 1 + compNorm * 0.34;

    const musicGain = offline.createGain();
    musicGain.gain.value = settings.musicVolume / 100;

    const musicSource = offline.createBufferSource();
    musicSource.buffer = trimmedBuffer;
    musicSource.playbackRate.value = rate;

    musicSource.connect(eqLow);
    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(shaper);
    shaper.connect(tapeLp);
    tapeLp.connect(flutterDelay);

    widthStage.output.connect(revDry);
    widthStage.output.connect(reverb);
    reverb.connect(revWet);
    revDry.connect(busComp);
    revWet.connect(busComp);
    busComp.connect(busMakeup);
    busMakeup.connect(musicGain);
    musicGain.connect(master);
    musicSource.start(0);

    const addOfflineFoley = (
      level: number,
      scale: number,
      builder: (c: BaseAudioContext) => AudioBuffer,
      lpFreq: number
    ) => {
      if (level <= 0) return;
      const src = offline.createBufferSource();
      src.buffer = builder(offline);
      src.loop = true;
      const lp = offline.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = lpFreq;
      const g = offline.createGain();
      g.gain.value = (level / 100) * scale;
      src.connect(lp);
      lp.connect(g);
      g.connect(master);
      src.start(0);
    };

    addOfflineFoley(settings.rainLevel, 0.52, (c) => buildRainBuffer(c, 7), 1850);
    addOfflineFoley(settings.vinylLevel, 0.42, (c) => buildVinylBuffer(c, 8), 5400);
    addOfflineFoley(settings.cafeLevel, 0.45, (c) => buildCafeBuffer(c, 8), 1350);
    addOfflineFoley(settings.fireplaceLevel, 0.48, (c) => buildFireplaceBuffer(c, 8), 3400);
    addOfflineFoley(settings.nightWindLevel, 0.45, (c) => buildNightWindBuffer(c, 10), 2600);
    addOfflineFoley(settings.softKeysLevel, 0.42, (c) => buildSoftKeysBuffer(c, 8), 2400);
    addOfflineFoley(settings.pinkNoiseLevel ?? 0, 0.46, (c) => buildPinkNoiseBuffer(c, 8), 4600);
    addOfflineFoley(settings.brownNoiseLevel ?? 0, 0.52, (c) => buildBrownNoiseBuffer(c, 8), 980);
    addOfflineFoley(settings.whiteNoiseLevel ?? 0, 0.36, (c) => buildWhiteNoiseBuffer(c, 6), 6200);

    const rendered = await offline.startRendering();
    return encodeStereoWav(rendered);
  }
}

export const studioAudio = new StudioAudioEngine();
