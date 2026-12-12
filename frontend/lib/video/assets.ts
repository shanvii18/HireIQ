/**
 * Download the MediaPipe engine and models with a progress callback, and keep them
 * in the browser's Cache Storage so later interviews start at once.
 *
 * Why not let MediaPipe fetch them: it gives no progress, and Google's model bucket
 * only allows a 1-hour browser cache, so the 17 MB of models came down again on
 * almost every visit. Here they are fetched once, stored, and handed to MediaPipe
 * from memory (modelAssetBuffer / a blob URL for the engine).
 */

export const MEDIAPIPE_VERSION = "1.3.0"; // keep in step with @mediapipe/tasks-vision in package.json
const WASM_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const CACHE = `hireiq-mediapipe-${MEDIAPIPE_VERSION}`;

export const WASM_LOADER = `${WASM_BASE}/vision_wasm_internal.js`;

/**
 * Sizes are the files' real (uncompressed) sizes, measured once: the engine is sent
 * compressed, so the download's Content-Length can't be used for a percentage.
 */
export const ASSETS = {
  wasm: { url: `${WASM_BASE}/vision_wasm_internal.wasm`, bytes: 14_936_533 },
  face: { url: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", bytes: 3_758_596 },
  pose: { url: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task", bytes: 5_777_746 },
  hand: { url: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task", bytes: 7_819_105 },
} as const;

export type AssetName = keyof typeof ASSETS;

export interface LoadProgress {
  /** 0-100, whole number; 100 only once everything is in memory. */
  percent: number;
  loadedMB: number;
  totalMB: number;
  /** True when everything came from the device's cache. */
  cached: boolean;
}

const MB = 1024 * 1024;
export const TOTAL_BYTES = Object.values(ASSETS).reduce((a, x) => a + x.bytes, 0);

/** Overall progress from bytes received per file. Each file counts at most its known size. */
export function progressOf(received: Partial<Record<AssetName, number>>, done: number, cached = false): LoadProgress {
  const names = Object.keys(ASSETS) as AssetName[];
  const loaded = names.reduce((a, n) => a + Math.min(received[n] ?? 0, ASSETS[n].bytes), 0);
  const all = done >= names.length;
  return {
    percent: all ? 100 : Math.min(99, Math.floor((loaded / TOTAL_BYTES) * 100)),
    loadedMB: Math.round((loaded / MB) * 10) / 10,
    totalMB: Math.round((TOTAL_BYTES / MB) * 10) / 10,
    cached,
  };
}

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === "undefined" ? null : await caches.open(CACHE);
  } catch {
    return null; // private mode or storage blocked: just download
  }
}

async function readAll(res: Response, onBytes: (n: number) => void): Promise<Uint8Array> {
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    onBytes(buf.length);
    return buf;
  }
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    total += value.length;
    onBytes(total);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function fetchAsset(name: AssetName, cache: Cache | null, onBytes: (n: number) => void): Promise<{ bytes: Uint8Array; hit: boolean }> {
  const { url } = ASSETS[name];
  const hit = await cache?.match(url).catch(() => undefined);
  if (hit) return { bytes: await readAll(hit, onBytes), hit: true };
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const bytes = await readAll(res, onBytes);
  // Store a copy for next time; a full disk only means no cache.
  void cache?.put(url, new Response(bytes.slice().buffer, { headers: { "Content-Type": "application/octet-stream" } })).catch(() => {});
  return { bytes, hit: false };
}

export interface LoadedAssets {
  /** A blob: URL for the engine binary; revoke with release(). */
  wasmBinaryUrl: string;
  face: Uint8Array;
  pose: Uint8Array;
  hand: Uint8Array;
  release: () => void;
}

/** All four files in parallel, with one combined progress callback. */
export async function loadAssets(onProgress: (p: LoadProgress) => void): Promise<LoadedAssets> {
  const cache = await openCache();
  const received: Partial<Record<AssetName, number>> = {};
  let done = 0;
  let hits = 0;
  const report = () => onProgress(progressOf(received, done, hits === done && done > 0));
  report();
  const get = async (name: AssetName) => {
    const r = await fetchAsset(name, cache, (n) => {
      received[name] = n;
      report();
    });
    done++;
    if (r.hit) hits++;
    report();
    return r.bytes;
  };
  const [wasm, face, pose, hand] = await Promise.all([get("wasm"), get("face"), get("pose"), get("hand")]);
  const wasmBinaryUrl = URL.createObjectURL(new Blob([wasm.slice().buffer], { type: "application/wasm" }));
  return { wasmBinaryUrl, face, pose, hand, release: () => URL.revokeObjectURL(wasmBinaryUrl) };
}
