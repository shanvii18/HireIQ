/**
 * Camera analysis with Google MediaPipe, entirely on the device: video frames
 * never leave the browser. Only the summary numbers (body.ts) go into the report.
 *
 * The engine (about 15 MB) and three models (about 17 MB) are fetched from public
 * CDNs the first time, then cached by the browser.
 */

import type { FrameSample } from "./body";
import { headPose } from "./body";

const VERSION = "1.3.0"; // keep in step with @mediapipe/tasks-vision in package.json
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const POSE_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const HAND_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const FRAME_MS = 160; // about 6 analysed frames a second
const POSE_EVERY = 3; // pose and hands on every third analysed frame

export class CameraError extends Error {}

export async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError("This browser can't use the camera. Please use an up-to-date Chrome, Edge or Safari.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
  } catch (err) {
    const denied = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
    throw new CameraError(
      denied
        ? "Camera access is blocked. Allow the camera for this site in your browser settings, then try again."
        : "We couldn't start a camera. Check that one is connected and not used by another app.",
    );
  }
}

export interface Tracker {
  begin: () => void;
  end: () => FrameSample[];
  close: () => void;
}

type Shape = { categoryName: string; score: number };

const pick = (shapes: Shape[], name: string) => shapes.find((s) => s.categoryName === name)?.score ?? 0;
const both = (shapes: Shape[], base: string) => (pick(shapes, `${base}Left`) + pick(shapes, `${base}Right`)) / 2;

export async function createTracker(getVideo: () => HTMLVideoElement | null): Promise<Tracker> {
  const { FilesetResolver, FaceLandmarker, HandLandmarker, PoseLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks(WASM);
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
      baseOptions: { modelAssetPath: FACE_MODEL, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    }),
  );
  const pose = await make((delegate) =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: POSE_MODEL, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
    }),
  );
  // Hands come from the hand detector, which only fires on a visible hand;
  // the pose model guesses wrists even when they are out of the picture.
  const hands = await make((delegate) =>
    HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: HAND_MODEL, delegate },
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
    },
  };
}
