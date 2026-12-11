import { describe, expect, it } from "vitest";
import { combine, expressionMix, eyeContactTimeline, framing, headPose, summarize, type FrameSample } from "./body";

/** Column-major 4x4 for a rotation about the vertical axis (yaw) by `deg`. */
function yawMatrix(deg: number): number[] {
  const a = (deg * Math.PI) / 180;
  const R = [
    [Math.cos(a), 0, Math.sin(a)],
    [0, 1, 0],
    [-Math.sin(a), 0, Math.cos(a)],
  ];
  const d = new Array(16).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) d[c * 4 + r] = R[r][c];
  d[15] = 1;
  return d;
}

const frame = (t: number, over: Partial<FrameSample> = {}): FrameSample => ({
  t,
  face: true,
  yaw: 0,
  pitch: 0,
  roll: 0,
  gazeAway: 0.1,
  smile: 0,
  browDown: 0,
  blink: 0,
  faceX: 0.5,
  faceY: 0.45,
  faceSize: 0.3,
  ...over,
});

describe("headPose", () => {
  it("reads yaw from a rotation matrix", () => {
    const p = headPose(yawMatrix(30));
    expect(Math.abs(p.yaw)).toBeCloseTo(30, 5);
    expect(Math.abs(p.pitch)).toBeLessThan(1e-6);
  });
});

describe("summarize", () => {
  it("counts facing the screen, smiles and frames with no face", () => {
    const s = [
      frame(0),
      frame(200, { smile: 0.8 }),
      frame(400, { yaw: 40 }),
      frame(600, { gazeAway: 0.9 }),
      { t: 800, face: false },
    ];
    const b = summarize(s);
    expect(b.in_frame_ratio).toBe(0.8);
    expect(b.eye_contact_ratio).toBe(0.5);
    expect(b.smile_ratio).toBe(0.25);
    expect(b.seconds_analysed).toBe(0.8);
  });

  it("counts blinks as closed-eye onsets per minute", () => {
    const s = Array.from({ length: 101 }, (_, i) => frame(i * 200, { blink: i % 20 === 10 ? 0.9 : 0 }));
    expect(summarize(s).blinks_per_minute).toBe(15); // 5 blinks in 20 s
  });

  it("steady head moves less than a restless one", () => {
    const steady = summarize(Array.from({ length: 20 }, (_, i) => frame(i * 200, { yaw: i % 2 })));
    const restless = summarize(Array.from({ length: 20 }, (_, i) => frame(i * 200, { yaw: i % 2 ? 20 : -20 })));
    expect(steady.head_movement_deg!).toBeLessThan(2);
    expect(restless.head_movement_deg!).toBeGreaterThan(15);
  });

  it("posture and hands only from frames where pose was measured", () => {
    const s = [frame(0, { shouldersVisible: true, shoulderTilt: -4, handsVisible: true }), frame(200), frame(400, { shouldersVisible: true, shoulderTilt: 6, handsVisible: false })];
    const b = summarize(s);
    expect(b.shoulder_tilt_deg).toBe(5);
    expect(b.hands_visible_ratio).toBe(0.5);
  });

  it("no frames gives empty readings, not errors", () => {
    const b = summarize([]);
    expect(b.eye_contact_ratio).toBeNull();
    expect(b.framing).toBeNull();
  });
});

it("framing", () => {
  expect(framing(0.3, 0.5, 0.45)).toBe("good");
  expect(framing(0.7, 0.5, 0.45)).toBe("too_close");
  expect(framing(0.1, 0.5, 0.45)).toBe("too_far");
  expect(framing(0.3, 0.9, 0.45)).toBe("off_centre");
});

it("combine weights answers by analysed time", async () => {
  const { combine } = await import("./body");
  const a = summarize(Array.from({ length: 11 }, (_, i) => frame(i * 1000))); // 10 s, all facing
  const b = summarize(Array.from({ length: 31 }, (_, i) => frame(i * 1000, { yaw: 40 }))); // 30 s, none facing
  expect(combine([a, b, null])!.eye_contact_ratio).toBe(0.25);
  expect(combine([null])).toBeNull();
});

it("bodyReadings flags low eye contact and tilted shoulders, praises the rest", async () => {
  const { bodyReadings } = await import("./body");
  const base = summarize(Array.from({ length: 30 }, (_, i) => frame(i * 500, { smile: i % 4 === 0 ? 0.9 : 0, shouldersVisible: true, shoulderTilt: 1, handsVisible: i % 3 === 0 })));
  const good = bodyReadings(base);
  expect(good.filter((r) => r.warn)).toEqual([]);
  const bad = bodyReadings({ ...base, eye_contact_ratio: 0.3, shoulder_tilt_deg: 12 });
  expect(bad.filter((r) => r.warn).map((r) => r.label)).toEqual(["Eye contact", "Posture"]);
});

describe("expressionMix", () => {
  it("gives each frame one label, so the parts add up to 1", () => {
    const frames = [
      frame(0, { smile: 0.8 }),
      frame(100, { smile: 0.8, yaw: 40 }), // smiling but turned away: counts as looking away
      frame(200, { browDown: 0.7 }),
      frame(300),
      { t: 400, face: false },
    ];
    const mix = expressionMix(frames)!;
    expect(mix).toEqual({ smiling: 0.2, neutral: 0.2, brow_lowered: 0.2, looking_away: 0.4 });
    expect(Object.values(mix).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
  it("is null with no frames", () => {
    expect(expressionMix([])).toBeNull();
  });
});

describe("eyeContactTimeline", () => {
  it("is one point per 5 seconds", () => {
    const frames = [frame(0), frame(2000, { yaw: 40 }), frame(6000), frame(11000, { yaw: 40 })];
    expect(eyeContactTimeline(frames)).toEqual([0.5, 1, 0]);
  });
  it("stops at 60 points", () => {
    const frames = Array.from({ length: 400 }, (_, i) => frame(i * 1000));
    expect(eyeContactTimeline(frames)).toHaveLength(60);
  });
  it("comes out of summarize, and combine weights the mix by time", () => {
    const a = summarize([frame(0, { smile: 0.9 }), frame(10_000, { smile: 0.9 })]);
    const b = summarize([frame(0), frame(30_000)]);
    expect(a.eye_contact_timeline).toEqual([1, null, 1]);
    expect(combine([a, b])!.expression_mix).toEqual({ smiling: 0.25, neutral: 0.75, brow_lowered: 0, looking_away: 0 });
  });
});
