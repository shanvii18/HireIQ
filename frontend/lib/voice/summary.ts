/** Plain-English readings of the delivery numbers. Pure, so every rule is unit-tested. */

import type { DeliveryMetrics, VoiceAnswer } from "./api";

/** Mirrors PACE_RANGE_WPM in ai_engine/speech_metrics.py (common public-speaking guidance). */
export const PACE_RANGE: [number, number] = [110, 170];

export type Reading = "good" | "warn";

export function paceReading(wpm: number): { reading: Reading; text: string } {
  if (wpm === 0) return { reading: "warn", text: "No speech was recognised." };
  if (wpm < PACE_RANGE[0]) return { reading: "warn", text: `Slower than everyday conversation (${PACE_RANGE[0]}-${PACE_RANGE[1]} words a minute).` };
  if (wpm > PACE_RANGE[1]) return { reading: "warn", text: `Faster than everyday conversation (${PACE_RANGE[0]}-${PACE_RANGE[1]} words a minute). Slow down a little.` };
  return { reading: "good", text: "A comfortable, conversational pace." };
}

/** Fillers per 100 words, one decimal. */
export function fillerRate(m: Pick<DeliveryMetrics, "filler_count" | "word_count">): number {
  return m.word_count ? Math.round((m.filler_count / m.word_count) * 1000) / 10 : 0;
}

export const topItems = (counts: Record<string, number>, n = 4) =>
  Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);

export interface Totals {
  answers: number;
  words: number;
  speakingSeconds: number;
  avgWpm: number;
  fillers: number;
  fillerRate: number;
  longPauses: number;
  hedges: number;
  buzzwords: Record<string, number>;
  /** Index of the answer with the most varied pitch, if measured. */
  liveliest: number | null;
  /** Index of the answer with the flattest pitch, if measured. */
  flattest: number | null;
}

export function totals(answers: VoiceAnswer[]): Totals {
  const sum = (f: (a: VoiceAnswer) => number) => answers.reduce((s, a) => s + f(a), 0);
  const words = sum((a) => a.metrics.word_count);
  const spoken = answers.filter((a) => a.metrics.word_count > 0);
  const buzzwords: Record<string, number> = {};
  for (const a of answers) for (const [w, n] of Object.entries(a.metrics.buzzwords)) buzzwords[w] = (buzzwords[w] ?? 0) + n;
  const pitched = answers
    .map((a, i) => [a.voice?.pitch_variation_semitones, i] as const)
    .filter((x): x is readonly [number, number] => typeof x[0] === "number");
  const byPitch = [...pitched].sort((a, b) => a[0] - b[0]);
  const fillers = sum((a) => a.metrics.filler_count);
  return {
    answers: answers.length,
    words,
    speakingSeconds: Math.round(sum((a) => a.metrics.duration_seconds)),
    avgWpm: spoken.length ? Math.round(spoken.reduce((s, a) => s + a.metrics.words_per_minute, 0) / spoken.length) : 0,
    fillers,
    fillerRate: fillerRate({ filler_count: fillers, word_count: words }),
    longPauses: sum((a) => a.metrics.long_pauses),
    hedges: sum((a) => Object.values(a.metrics.hedges).reduce((x, y) => x + y, 0)),
    buzzwords,
    liveliest: byPitch.length >= 2 ? byPitch[byPitch.length - 1][1] : null,
    flattest: byPitch.length >= 2 ? byPitch[0][1] : null,
  };
}

export function formatSeconds(s: number): string {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

export interface WordStyle {
  /** "I", "me", "my", "mine", "myself": what you did yourself. */
  self: number;
  /** "we", "us", "our", "ours", "ourselves": what the team did. */
  team: number;
  /** Numbers said (17, 3.5, 40%, "two"…): concrete results and scale. */
  numbers: number;
}

const SELF = new Set(["i", "me", "my", "mine", "myself", "i'm", "i've", "i'd", "i'll"]);
const TEAM = new Set(["we", "us", "our", "ours", "ourselves", "we're", "we've", "we'd", "we'll"]);
const NUMBER_WORDS = new Set(["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "hundred", "thousand", "million", "percent", "twice", "half"]);

/** Counts from the transcript only: what was said, not how it was meant. */
export function wordStyle(text: string): WordStyle {
  const words = text.toLowerCase().replace(/[’]/g, "'").match(/[a-z']+|\d[\d.,]*%?/g) ?? [];
  let self = 0;
  let team = 0;
  let numbers = 0;
  for (const w of words) {
    if (SELF.has(w)) self++;
    else if (TEAM.has(w)) team++;
    else if (/^\d/.test(w) || NUMBER_WORDS.has(w)) numbers++;
  }
  return { self, team, numbers };
}

/** Plain-English line on ownership: interviewers want to hear what *you* did. */
export function ownershipReading(s: WordStyle): { text: string; warn: boolean } | null {
  const total = s.self + s.team;
  if (total < 3) return null;
  const selfShare = s.self / total;
  if (selfShare < 0.4) {
    return { text: `You said "we" ${s.team} times and "I" ${s.self} times. Say what you yourself did, so the interviewer can credit you.`, warn: true };
  }
  return { text: `You said "I" ${s.self} times and "we" ${s.team} times: you made your own part clear.`, warn: false };
}
