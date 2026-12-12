/**
 * Camera analysis with Google MediaPipe, entirely on the device: video frames
 * never leave the browser. Only the summary numbers (body.ts) go into the report.
 *
 * The engine and three models (assets.ts) are downloaded once with progress and
 * kept in the browser's Cache Storage.
 */

import type { FrameSample } from "./body";
import { headPose } from "./body";
import { WASM_LOADER, loadAssets, type LoadProgress } from "./assets";
const FRAME_MS = 160; // about 6 analysed frames a second
const POSE_EVERY = 3; // pose and hands on every third analysed frame

export class CameraError extends Error {}

export interface Tracker {
  begin: () => void;
  end: () => FrameSample[];
  close: () => void;
}

type Shape = { categoryName: string; score: number };

const pick = (shapes: Shape[], name: string) => shapes.find((s) => s.categoryName === name)?.score ?? 0;
const both = (shapes: Shape[], base: string) => (pick(shapes, `${base}Left`) + pick(shapes, `${base}Right`)) / 2;

export async function createTracker(getVideo: () => HTMLVideoElement | null, onProgress: (p: LoadProgress) => void = () => {}): Promise<Tracker> {
  const [{ FaceLandmarker, HandLandmarker, PoseLandmarker }, assets] = await Promise.all([import("@mediapipe/tasks-vision"), loadAssets(onProgress)]);
  const files = { wasmLoaderPath: WASM_LOADER, wasmBinaryPath: assets.wasmBinaryUrl };
  // GPU is faster, but not every phone supports it: fall back to CPU.
  const make = async <T>(create: (delegate: "GPU" | "CPU") => Promise<T>) => {
    try {
      return await create("GPU");
    } catch {
      return create("CPU");
    }
  };
  const face = await make((delegate) =>
    FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: assets.face, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    }),
  );
  const pose = await make((delegate) =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: assets.pose, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
    }),
  );
  // Hands come from the hand detector, which only fires on a visible hand;
  // the pose model guesses wrists even when they are out of the picture.
  const hands = await make((delegate) =>
    HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: assets.hand, delegate },
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.6,
    }),
  );

  let samples: FrameSample[] = [];
  let timer: number | null = null;
  let count = 0;
  let lastTs = 0;

  const analyse = () => {
    const video = getVideo();
    if (!video || video.readyState < 2 || !video.videoWidth) return;
    const ts = Math.max(performance.now(), lastTs + 1);
    lastTs = ts;
    const sample: FrameSample = { t: ts, face: false };
    try {
      const f = face.detectForVideo(video, ts);
      const marks = f.faceLandmarks[0];
      if (marks?.length) {
        const shapes = (f.faceBlendshapes[0]?.categories ?? []) as Shape[];
        const xs = marks.map((m) => m.x);
        const ys = marks.map((m) => m.y);
        const matrix = f.facialTransformationMatrixes[0]?.data;
        Object.assign(sample, {
          face: !!matrix,
          ...(matrix ? headPose(matrix) : {}),
          gazeAway: Math.max(both(shapes, "eyeLookOut"), both(shapes, "eyeLookIn"), both(shapes, "eyeLookUp"), both(shapes, "eyeLookDown")),
          smile: both(shapes, "mouthSmile"),
          browDown: both(shapes, "browDown"),
          blink: both(shapes, "eyeBlink"),
          faceX: (Math.min(...xs) + Math.max(...xs)) / 2,
          faceY: (Math.min(...ys) + Math.max(...ys)) / 2,
          faceSize: Math.max(...xs) - Math.min(...xs),
        });
      }
      if (count++ % POSE_EVERY === 0) {
        const p = pose.detectForVideo(video, ts).landmarks[0];
        // The model also guesses points outside the picture, so require high
        // visibility and a margin inside the frame.
        const seen = (i: number) =>
          !!p?.[i] && (p[i].visibility ?? 0) > 0.5 && p[i].x > 0.02 && p[i].x < 0.98 && p[i].y > 0.02 && p[i].y < 0.95;
        sample.shouldersVisible = seen(11) && seen(12);
        if (sample.shouldersVisible) {
          const w = video.videoWidth;
          const h = video.videoHeight;
          let tilt = (Math.atan2((p[11].y - p[12].y) * h, (p[11].x - p[12].x) * w) * 180) / Math.PI;
          if (tilt > 90) tilt -= 180;
          if (tilt < -90) tilt += 180;
          sample.shoulderTilt = tilt;
        }
        sample.handsVisible = hands.detectForVideo(video, ts).landmarks.length > 0;
      }
    } catch {
      return; // a dropped frame is fine
    }
    samples.push(sample);
  };

  return {
    begin: () => {
      samples = [];
      if (timer === null) timer = window.setInterval(analyse, FRAME_MS);
    },
    end: () => {
      if (timer !== null) window.clearInterval(timer);
      timer = null;
      const out = samples;
      samples = [];
      return out;
    },
    close: () => {
      if (timer !== null) window.clearInterval(timer);
      timer = null;
      face.close();
      pose.close();
      hands.close();
      assets.release();
    },
  };
}
