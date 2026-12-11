/**
 * Body-language measurements from per-frame face and pose readings.
 * Pure functions, so every rule is unit-tested; the camera side is tracker.ts.
 *
 * These are observable facts (where the head points, how often the person smiled,
 * whether the shoulders were level), not guesses about feelings. Thresholds are
 * fixed here and shown in the report's notes.
 */

/** One analysed video frame. Angles in degrees; positions are 0-1 of the frame. */
export interface FrameSample {
  t: number;
  face: boolean;
  yaw?: number;
  pitch?: number;
  roll?: number;
  /** Strongest "eye looking away" blendshape, 0-1. */
  gazeAway?: number;
  smile?: number;
  browDown?: number;
  blink?: number;
  faceX?: number;
  faceY?: number;
  /** Face width as a share of the frame width. */
  faceSize?: number;
  /** Pose (sampled less often): undefined when not measured on this frame. */
  shouldersVisible?: boolean;
  shoulderTilt?: number;
  handsVisible?: boolean;
}

export interface BodyLanguage {
  seconds_analysed: number;
  in_frame_ratio: number;
  eye_contact_ratio: number | null;
  head_movement_deg: number | null;
  smile_ratio: number | null;
  brow_furrow_ratio: number | null;
  blinks_per_minute: number | null;
  shoulder_tilt_deg: number | null;
  hands_visible_ratio: number | null;
  framing: "good" | "too_close" | "too_far" | "off_centre" | null;
  /** Share of camera time in each expression; the four parts add up to 1. */
  expression_mix?: ExpressionMix | null;
  /** Share of each TIMELINE_SECONDS slice spent facing the screen, in order. */
  eye_contact_timeline?: (number | null)[] | null;
}

/**
 * What the face was doing, one label per frame, so the parts add up to the whole.
 * Facial movements, not feelings: a lowered brow is a measurement, "angry" would be a guess.
 */
export interface ExpressionMix {
  smiling: number;
  neutral: number;
  brow_lowered: number;
  looking_away: number;
}

export const EXPRESSIONS: { key: keyof ExpressionMix; label: string }[] = [
  { key: "smiling", label: "Smiling" },
  { key: "neutral", label: "Neutral" },
  { key: "brow_lowered", label: "Brow lowered" },
  { key: "looking_away", label: "Looking away" },
];

/** Length of one point on the eye-contact timeline. */
export const TIMELINE_SECONDS = 5;
/** 5 minutes of answer at most (MAX_ANSWER_SECONDS), so at most 60 points. */
export const TIMELINE_MAX_POINTS = 60;

/** Facing the screen: head within these angles and eyes not turned away. */
export const FACING_MAX_DEG = 15;
export const GAZE_AWAY_MAX = 0.5;
export const SMILE_MIN = 0.5;
export const BROW_MIN = 0.5;
export const BLINK_MIN = 0.5;

const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const share = <T>(xs: T[], ok: (x: T) => boolean) => (xs.length ? round(xs.filter(ok).length / xs.length) : null);

/** Head yaw, pitch and roll in degrees from MediaPipe's 4x4 facial transformation matrix. */
export function headPose(data: ArrayLike<number>): { yaw: number; pitch: number; roll: number } {
  // Column-major 4x4: element (row r, col c) is data[c * 4 + r].
  const r = (row: number, col: number) => data[col * 4 + row];
  const deg = 180 / Math.PI;
  return {
    pitch: Math.atan2(r(2, 1), r(2, 2)) * deg,
    yaw: Math.atan2(-r(2, 0), Math.hypot(r(2, 1), r(2, 2))) * deg,
    roll: Math.atan2(r(1, 0), r(0, 0)) * deg,
  };
}

export function framing(size: number, x: number, y: number): NonNullable<BodyLanguage["framing"]> {
  if (size > 0.6) return "too_close";
  if (size < 0.12) return "too_far";
  if (Math.abs(x - 0.5) > 0.2 || Math.abs(y - 0.45) > 0.25) return "off_centre";
  return "good";
}

/** One label per frame; looking away wins, then smiling, then a lowered brow. */
export function expressionOf(s: FrameSample): keyof ExpressionMix {
  if (!s.face || s.yaw === undefined || !isFacing(s)) return "looking_away";
  if ((s.smile ?? 0) >= SMILE_MIN) return "smiling";
  if ((s.browDown ?? 0) >= BROW_MIN) return "brow_lowered";
  return "neutral";
}

function isFacing(s: FrameSample): boolean {
  return Math.abs(s.yaw!) <= FACING_MAX_DEG && Math.abs(s.pitch!) <= FACING_MAX_DEG && (s.gazeAway ?? 0) < GAZE_AWAY_MAX;
}

export function expressionMix(samples: FrameSample[]): ExpressionMix | null {
  if (!samples.length) return null;
  const counts: ExpressionMix = { smiling: 0, neutral: 0, brow_lowered: 0, looking_away: 0 };
  for (const s of samples) counts[expressionOf(s)]++;
  const mix = { ...counts };
  for (const k of Object.keys(mix) as (keyof ExpressionMix)[]) mix[k] = round(counts[k] / samples.length, 3);
  return mix;
}

/** Facing-the-screen share per time slice; a slice with no frames is null (a gap, not a zero). */
export function eyeContactTimeline(samples: FrameSample[]): (number | null)[] | null {
  if (samples.length < 2) return null;
  const t0 = samples[0].t;
  const slices = Math.min(TIMELINE_MAX_POINTS, Math.ceil((samples[samples.length - 1].t - t0 + 1) / (TIMELINE_SECONDS * 1000)));
  const out: (number | null)[] = [];
  for (let i = 0; i < slices; i++) {
    const inSlice = samples.filter((s) => Math.min(TIMELINE_MAX_POINTS - 1, Math.floor((s.t - t0) / (TIMELINE_SECONDS * 1000))) === i);
    out.push(share(inSlice, (s) => s.face && s.yaw !== undefined && isFacing(s)));
  }
  return out;
}

export function summarize(samples: FrameSample[]): BodyLanguage {
  const seconds = samples.length > 1 ? samples[samples.length - 1].t - samples[0].t : 0;
  const faces = samples.filter((s) => s.face && s.yaw !== undefined);
  const facing = isFacing;

  let blinks = 0;
  for (let i = 1; i < faces.length; i++) if ((faces[i].blink ?? 0) >= BLINK_MIN && (faces[i - 1].blink ?? 0) < BLINK_MIN) blinks++;
  const faceSeconds = faces.length > 1 ? faces[faces.length - 1].t - faces[0].t : 0;

  const posed = samples.filter((s) => s.shouldersVisible !== undefined);
  const tilts = posed.filter((s) => s.shouldersVisible && s.shoulderTilt !== undefined).map((s) => Math.abs(s.shoulderTilt!));
  const sized = faces.filter((s) => s.faceSize !== undefined);

  return {
    seconds_analysed: round(seconds / 1000, 1),
    in_frame_ratio: share(samples, (s) => s.face) ?? 0,
    eye_contact_ratio: share(faces, facing),
    head_movement_deg: faces.length >= 2 ? round(Math.hypot(std(faces.map((s) => s.yaw!)), std(faces.map((s) => s.pitch!))), 1) : null,
    smile_ratio: share(faces, (s) => (s.smile ?? 0) >= SMILE_MIN),
    brow_furrow_ratio: share(faces, (s) => (s.browDown ?? 0) >= BROW_MIN),
    blinks_per_minute: faceSeconds >= 10_000 ? round((blinks / faceSeconds) * 60_000, 1) : null,
    shoulder_tilt_deg: tilts.length ? round(median(tilts), 1) : null,
    hands_visible_ratio: share(posed, (s) => !!s.handsVisible),
    framing: sized.length
      ? framing(median(sized.map((s) => s.faceSize!)), median(sized.map((s) => s.faceX!)), median(sized.map((s) => s.faceY!)))
      : null,
    expression_mix: expressionMix(samples),
    eye_contact_timeline: eyeContactTimeline(samples),
  };
}

/** Readings across several answers, each weighted by how long it was analysed. */
export function combine(parts: (BodyLanguage | null | undefined)[]): BodyLanguage | null {
  const list = parts.filter((p): p is BodyLanguage => !!p && p.seconds_analysed > 0);
  if (!list.length) return null;
  const total = list.reduce((a, p) => a + p.seconds_analysed, 0);
  const avg = (key: keyof BodyLanguage, d = 2) => {
    const has = list.filter((p) => typeof p[key] === "number");
    if (!has.length) return null;
    const w = has.reduce((a, p) => a + p.seconds_analysed, 0);
    return round(has.reduce((a, p) => a + (p[key] as number) * p.seconds_analysed, 0) / w, d);
  };
  const frames = list.map((p) => p.framing).filter((f): f is NonNullable<BodyLanguage["framing"]> => !!f);
  const commonest = frames.length
    ? [...new Set(frames)].sort((a, b) => frames.filter((f) => f === b).length - frames.filter((f) => f === a).length)[0]
    : null;
  return {
    seconds_analysed: round(total, 1),
    in_frame_ratio: avg("in_frame_ratio") ?? 0,
    eye_contact_ratio: avg("eye_contact_ratio"),
    head_movement_deg: avg("head_movement_deg", 1),
    smile_ratio: avg("smile_ratio"),
    brow_furrow_ratio: avg("brow_furrow_ratio"),
    blinks_per_minute: avg("blinks_per_minute", 1),
    shoulder_tilt_deg: avg("shoulder_tilt_deg", 1),
    hands_visible_ratio: avg("hands_visible_ratio"),
    framing: commonest,
    expression_mix: combineMix(list),
    eye_contact_timeline: null,
  };
}

function combineMix(list: BodyLanguage[]): ExpressionMix | null {
  const has = list.filter((p) => p.expression_mix);
  if (!has.length) return null;
  const w = has.reduce((a, p) => a + p.seconds_analysed, 0);
  const mix: ExpressionMix = { smiling: 0, neutral: 0, brow_lowered: 0, looking_away: 0 };
  for (const k of Object.keys(mix) as (keyof ExpressionMix)[]) {
    mix[k] = round(has.reduce((a, p) => a + p.expression_mix![k] * p.seconds_analysed, 0) / w, 3);
  }
  return mix;
}

export interface BodyReading {
  label: string;
  text: string;
  warn: boolean;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Plain-English lines for the report. The cut-offs are coaching rules of thumb,
 * not research findings, and the report says so.
 */
export function bodyReadings(b: BodyLanguage): BodyReading[] {
  const out: BodyReading[] = [];
  if (b.in_frame_ratio < 0.8) {
    out.push({ label: "In frame", text: `Your face was in view ${pct(b.in_frame_ratio)} of the time. Stay centred in the camera.`, warn: true });
  }
  if (b.eye_contact_ratio !== null) {
    const low = b.eye_contact_ratio < 0.6;
    out.push({
      label: "Eye contact",
      text: `You faced the screen ${pct(b.eye_contact_ratio)} of the time.${low ? " Look at the camera more, especially while making your main point." : " Good, steady attention."}`,
      warn: low,
    });
  }
  if (b.head_movement_deg !== null) {
    const m = b.head_movement_deg;
    out.push(
      m > 15
        ? { label: "Head movement", text: `Your head moved a lot (about ${m}°). Some movement is natural; constant movement can look restless.`, warn: true }
        : m < 3
          ? { label: "Head movement", text: "Your head stayed very still. An occasional nod looks more engaged.", warn: false }
          : { label: "Head movement", text: "Natural head movement: steady but not stiff.", warn: false },
    );
  }
  if (b.smile_ratio !== null) {
    out.push({
      label: "Expression",
      text:
        b.smile_ratio >= 0.1
          ? `You smiled ${pct(b.smile_ratio)} of the time, which comes across as warm.`
          : "You rarely smiled. A smile at the start and end of answers comes across as warmer.",
      warn: b.smile_ratio < 0.1,
    });
  }
  if (b.brow_furrow_ratio !== null && b.brow_furrow_ratio >= 0.3) {
    out.push({ label: "Brow", text: `Your brow was lowered ${pct(b.brow_furrow_ratio)} of the time, which can read as tense. Relax your forehead.`, warn: true });
  }
  if (b.shoulder_tilt_deg !== null) {
    const tilted = b.shoulder_tilt_deg > 6;
    out.push({
      label: "Posture",
      text: tilted ? `Your shoulders were tilted by about ${b.shoulder_tilt_deg}°. Sit upright and square to the camera.` : "Shoulders level: an upright, open posture.",
      warn: tilted,
    });
  } else if (b.hands_visible_ratio !== null) {
    out.push({ label: "Posture", text: "Your shoulders weren't in view. Sit a little further back so head and shoulders show.", warn: true });
  }
  if (b.hands_visible_ratio !== null && b.shoulder_tilt_deg !== null) {
    out.push({
      label: "Hands",
      text:
        b.hands_visible_ratio >= 0.1
          ? `Your hands were in view ${pct(b.hands_visible_ratio)} of the time. Using them to explain looks natural and confident.`
          : "Your hands stayed out of view. A few open-hand gestures help you look at ease.",
      warn: false,
    });
  }
  if (b.framing && b.framing !== "good") {
    const text = { too_close: "You were very close to the camera. Sit back a little.", too_far: "You were far from the camera. Move closer so your face is clear.", off_centre: "You were off to one side. Centre yourself in the frame." }[b.framing];
    out.push({ label: "Framing", text, warn: true });
  }
  return out;
}
