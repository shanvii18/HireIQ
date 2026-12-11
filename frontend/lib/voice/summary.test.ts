import { describe, expect, it } from "vitest";
import type { VoiceAnswer } from "./api";
import { fillerRate, formatSeconds, ownershipReading, paceReading, totals, wordStyle } from "./summary";

const answer = (over: Partial<VoiceAnswer["metrics"]>, pitch: number | null = null): VoiceAnswer => ({
  question: "Q",
  transcript: "t",
  metrics: {
    duration_seconds: 30,
    word_count: 100,
    words_per_minute: 140,
    fillers: {},
    filler_count: 0,
    long_pauses: 0,
    longest_pause_seconds: 0,
    repetitions: [],
    hedges: {},
    buzzwords: {},
    ...over,
  },
  voice: { pitch_variation_semitones: pitch, volume_variation_db: 4, voiced_ratio: 0.6, level_db: -20 },
});

describe("paceReading", () => {
  it.each([
    [0, "warn"],
    [90, "warn"],
    [140, "good"],
    [200, "warn"],
  ])("%i wpm is %s", (wpm, reading) => {
    expect(paceReading(wpm).reading).toBe(reading);
  });
});

describe("totals", () => {
  it("adds up answers and finds the flattest and liveliest", () => {
    const t = totals([
      answer({ filler_count: 4, hedges: { "i think": 2 }, buzzwords: { passionate: 1 } }, 1.5),
      answer({ filler_count: 2, words_per_minute: 160, long_pauses: 1, buzzwords: { passionate: 1 } }, 4.2),
    ]);
    expect(t.words).toBe(200);
    expect(t.fillerRate).toBe(3);
    expect(t.avgWpm).toBe(150);
    expect(t.hedges).toBe(2);
    expect(t.longPauses).toBe(1);
    expect(t.buzzwords).toEqual({ passionate: 2 });
    expect([t.flattest, t.liveliest]).toEqual([0, 1]);
  });
  it("silent answers do not drag the average pace to zero", () => {
    expect(totals([answer({}), answer({ word_count: 0, words_per_minute: 0 })]).avgWpm).toBe(140);
  });
});

it("fillerRate and formatSeconds", () => {
  expect(fillerRate({ filler_count: 0, word_count: 0 })).toBe(0);
  expect(formatSeconds(75)).toBe("1:15");
});

describe("wordStyle", () => {
  it("counts self, team and numbers from the words only", () => {
    expect(wordStyle("I built it and my model hit 92% accuracy. We shipped it to two teams; our users liked it.")).toEqual({ self: 2, team: 2, numbers: 2 });
  });
  it("handles curly apostrophes and decimals", () => {
    expect(wordStyle("I’m sure we cut latency by 3.5 seconds")).toEqual({ self: 1, team: 1, numbers: 1 });
  });
});

describe("ownershipReading", () => {
  it("needs a few pronouns before it says anything", () => {
    expect(ownershipReading({ self: 1, team: 1, numbers: 0 })).toBeNull();
  });
  it("warns when 'we' crowds out 'I'", () => {
    expect(ownershipReading({ self: 1, team: 5, numbers: 0 })?.warn).toBe(true);
    expect(ownershipReading({ self: 4, team: 2, numbers: 0 })?.warn).toBe(false);
  });
});
