/** Microphone recording with MediaRecorder, plus a live input level for the meter. */

export const MAX_ANSWER_SECONDS = 300;

const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

export class MicError extends Error {}

export function recordingSupported(): boolean {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

export interface Recording {
  /** Live input level 0-1 for the meter. */
  level: () => number;
  stop: () => Promise<Blob>;
  cancel: () => void;
}

/**
 * Record one answer from an already-open stream (media.ts). The microphone track
 * is shared across answers, so stopping a recording leaves it running.
 */
export async function startRecording(source: MediaStream): Promise<Recording> {
  if (!recordingSupported()) {
    throw new MicError("This browser can't record audio. Please update it, or use Chrome, Edge or Safari.");
  }
  const tracks = source.getAudioTracks().filter((t) => t.readyState === "live");
  if (!tracks.length) throw new MicError("We lost the microphone. Check that no other app is using it, then tap Answer again.");
  const stream = new MediaStream(tracks);
  const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  const ctx = new AudioContext();
  // Phones start an AudioContext suspended unless a tap created it; this runs right after the Answer tap.
  if (ctx.state === "suspended") await ctx.resume().catch(() => {});
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const buf = new Float32Array(analyser.fftSize);

  const release = () => void ctx.close();
  rec.start(1000);

  return {
    level: () => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const x of buf) sum += x * x;
      return Math.min(1, Math.sqrt(sum / buf.length) * 4);
    },
    stop: () =>
      new Promise<Blob>((resolve) => {
        rec.onstop = () => {
          release();
          resolve(new Blob(chunks, { type: rec.mimeType || mimeType || "audio/webm" }));
        };
        if (rec.state === "inactive") rec.onstop(new Event("stop"));
        else rec.stop();
      }),
    cancel: () => {
      rec.onstop = null;
      if (rec.state !== "inactive") rec.stop();
      release();
    },
  };
}
