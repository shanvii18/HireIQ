import { describe, expect, it } from "vitest";
import { ASSETS, TOTAL_BYTES, progressOf } from "./assets";

describe("progressOf", () => {
  it("is 0 at the start and never 100 before every file is done", () => {
    expect(progressOf({}, 0).percent).toBe(0);
    const all = { wasm: ASSETS.wasm.bytes, face: ASSETS.face.bytes, pose: ASSETS.pose.bytes, hand: ASSETS.hand.bytes };
    expect(progressOf(all, 3).percent).toBe(99);
    expect(progressOf(all, 4).percent).toBe(100);
  });
  it("weights files by size and caps each at its known size", () => {
    const p = progressOf({ wasm: ASSETS.wasm.bytes * 5 }, 1);
    expect(p.percent).toBe(Math.floor((ASSETS.wasm.bytes / TOTAL_BYTES) * 100));
    expect(p.totalMB).toBeCloseTo(TOTAL_BYTES / 1024 / 1024, 1);
  });
});
