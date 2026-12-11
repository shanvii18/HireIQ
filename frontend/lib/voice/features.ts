/**
 * Voice measurements from raw audio, computed in the browser (the audio is
 * decoded here, so the server never needs ffmpeg and never keeps the sound).
 *
 * Everything is a plain measurement with a fixed method:
 * - frames of 40 ms; a frame is "voiced" if it is loud enough relative to the
 *   recording's own loud parts (so a quiet microphone is not penalised);
 * - pitch per voiced frame by autocorrelation in the 75-400 Hz speech range;
 * - pitch variation = standard deviation of pitch in semitones around the median
 *   (a monotone voice scores near 0);
 * - volume variation = standard deviation of loudness in dB over voiced frames.
 */

import type { VoiceFeatures } from "./api";

const FRAME_SECONDS = 0.04;
const MIN_HZ = 75;
const MAX_HZ = 400;
const MIN_CORRELATION = 0.5;

const std = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1));
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

/** Pitch of one frame in Hz, or null if it has no clear periodic voice. */
export function framePitch(frame: Float32Array, sampleRate: number): number | null {
  const minLag = Math.floor(sampleRate / MAX_HZ);
  const maxLag = Math.min(Math.floor(sampleRate / MIN_HZ), frame.length - 1);
  let energy = 0;
  for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i];
  if (energy === 0) return null;
  let bestLag = 0;
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0;
    let e2 = 0;
    for (let i = 0; i + lag < frame.length; i++) {
      c += frame[i] * frame[i + lag];
      e2 += frame[i + lag] * frame[i + lag];
    }
    const corr = c / Math.sqrt(energy * e2 || 1);
    if (corr > best) {
      best = corr;
      bestLag = lag;
    }
  }
  return best >= MIN_CORRELATION && bestLag > 0 ? sampleRate / bestLag : null;
}

export function analyzeSamples(samples: Float32Array, sampleRate: number): VoiceFeatures {
  const size = Math.max(1, Math.floor(sampleRate * FRAME_SECONDS));
  const levels: number[] = [];
  const frames: Float32Array[] = [];
  for (let start = 0; start + size <= samples.length; start += size) {
    const frame = samples.subarray(start, start + size);
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    levels.push(Math.sqrt(sum / frame.length));
    frames.push(frame);
  }
  const empty: VoiceFeatures = { pitch_variation_semitones: null, volume_variation_db: null, voiced_ratio: null, level_db: null };
  if (!levels.length) return empty;
  const loud = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.95)];
  const threshold = Math.max(0.005, loud * 0.15);
  const voiced = levels.map((l, i) => [l, i] as const).filter(([l]) => l >= threshold);
  if (!voiced.length) return { ...empty, voiced_ratio: 0 };
  const pitches = voiced.map(([, i]) => framePitch(frames[i], sampleRate)).filter((p): p is number => p !== null);
  const centre = pitches.length ? median(pitches) : 0;
  const dbs = voiced.map(([l]) => 20 * Math.log10(l));
  const meanLevel = voiced.reduce((a, [l]) => a + l, 0) / voiced.length;
  return {
    pitch_variation_semitones: pitches.length >= 5 ? round(std(pitches.map((p) => 12 * Math.log2(p / centre)))) : null,
    volume_variation_db: round(std(dbs)),
    voiced_ratio: round(voiced.length / levels.length),
    level_db: round(20 * Math.log10(meanLevel), 1),
  };
}

/** Decode a recording and measure it. Returns nulls if the browser cannot decode it. */
export async function analyzeRecording(blob: Blob): Promise<VoiceFeatures | null> {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    try {
      const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
      return analyzeSamples(audio.getChannelData(0), audio.sampleRate);
    } finally {
      void ctx.close();
    }
  } catch {
    return null;
  }
}
