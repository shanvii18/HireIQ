import { describe, expect, it } from "vitest";
import { analyzeSamples, framePitch } from "./features";

const SR = 16000;
/** A tone whose frequency follows freq(t), with optional silent gaps. */
function tone(seconds: number, freq: (t: number) => number, silentEvery = 0): Float32Array {
  const out = new Float32Array(Math.floor(seconds * SR));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    phase += (2 * Math.PI * freq(t)) / SR;
    const silent = silentEvery && Math.floor(t / silentEvery) % 2 === 1;
    out[i] = silent ? 0 : 0.3 * Math.sin(phase);
  }
  return out;
}

describe("framePitch", () => {
  it("finds the pitch of a steady tone", () => {
    expect(framePitch(tone(0.04, () => 200), SR)).toBeCloseTo(200, -1);
  });
  it("returns null for silence", () => {
    expect(framePitch(new Float32Array(640), SR)).toBeNull();
  });
});

describe("analyzeSamples", () => {
  it("a steady tone is flat; a gliding tone varies", () => {
    const flat = analyzeSamples(tone(2, () => 180), SR);
    const lively = analyzeSamples(tone(2, (t) => 120 + 120 * (t / 2)), SR);
    expect(flat.pitch_variation_semitones).toBeLessThan(0.5);
    expect(lively.pitch_variation_semitones!).toBeGreaterThan(2);
  });
  it("silence between words lowers the voiced ratio", () => {
    const f = analyzeSamples(tone(2, () => 180, 0.25), SR);
    expect(f.voiced_ratio!).toBeGreaterThan(0.35);
    expect(f.voiced_ratio!).toBeLessThan(0.65);
  });
  it("all silence gives no voice numbers", () => {
    const f = analyzeSamples(new Float32Array(SR), SR);
    expect(f.voiced_ratio).toBe(0);
    expect(f.pitch_variation_semitones).toBeNull();
  });
});
