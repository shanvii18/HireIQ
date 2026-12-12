/** Mic level history for the live waveform, and the "we can't hear you" rule. Pure, so tested. */

export const WAVE_BARS = 32;
/** Below this level (0-1 RMS meter scale) counts as silence. */
export const SILENCE_LEVEL = 0.03;
/** Show the hint after this long without sound. */
export const SILENCE_SECONDS = 4;

/** Newest level on the right; the oldest drops off the left. */
export function pushLevel(history: number[], level: number, bars = WAVE_BARS): number[] {
  const next = [...history, Math.max(0, Math.min(1, level))];
  return next.length > bars ? next.slice(next.length - bars) : next;
}

/** Seconds since the last time the level was above silence, given the previous value. */
export function quietSeconds(previous: number, level: number, dtSeconds: number): number {
  return level >= SILENCE_LEVEL ? 0 : previous + dtSeconds;
}

export const tooQuiet = (seconds: number) => seconds >= SILENCE_SECONDS;
