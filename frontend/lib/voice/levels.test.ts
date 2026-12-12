import { describe, expect, it } from "vitest";
import { SILENCE_LEVEL, pushLevel, quietSeconds, tooQuiet } from "./levels";

describe("pushLevel", () => {
  it("keeps the newest bars and clamps to 0-1", () => {
    expect(pushLevel([0.1, 0.2], 3, 2)).toEqual([0.2, 1]);
    expect(pushLevel([], -1)).toEqual([0]);
  });
});

describe("quietSeconds", () => {
  it("counts up in silence and resets on sound", () => {
    let q = 0;
    for (let i = 0; i < 9; i++) q = quietSeconds(q, 0, 0.5);
    expect(tooQuiet(q)).toBe(true);
    expect(quietSeconds(q, SILENCE_LEVEL, 0.5)).toBe(0);
  });
});
