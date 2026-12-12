/**
 * One camera + microphone request for the whole interview.
 *
 * Asking for the camera and then, separately, for the microphone on every answer
 * is what makes some phones (iOS Safari especially) mute or end one of the tracks.
 * Here both are asked for once, the same audio track is reused for every answer,
 * and a track the phone has ended is replaced quietly before the next answer.
 */

import { MicError } from "./recorder";

const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const VIDEO: MediaTrackConstraints = { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } };

const denied = (err: unknown) => err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");

const micError = (err: unknown) =>
  new MicError(
    denied(err)
      ? "Microphone access is blocked. Allow the microphone for this site in your browser settings, then try again."
      : "We couldn't find a microphone. Check that one is connected and not used by another app.",
  );

export interface Media {
  stream: MediaStream;
  /** Set when the camera was wanted but couldn't start; the interview carries on with audio. */
  cameraProblem: string | null;
}

export async function openMedia(withCamera: boolean): Promise<Media> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new MicError("This browser can't use the microphone. Please use an up-to-date Chrome, Edge or Safari.");
  }
  if (withCamera) {
    try {
      return { stream: await navigator.mediaDevices.getUserMedia({ audio: AUDIO, video: VIDEO }), cameraProblem: null };
    } catch (err) {
      // Maybe only the camera is blocked or missing: try the microphone alone.
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO });
        const why = denied(err)
          ? "Camera access is blocked, so this interview runs on your voice only. Allow the camera in your browser settings to use it next time."
          : "We couldn't start a camera, so this interview runs on your voice only.";
        return { stream, cameraProblem: why };
      } catch (micErr) {
        throw micError(micErr);
      }
    }
  }
  try {
    return { stream: await navigator.mediaDevices.getUserMedia({ audio: AUDIO }), cameraProblem: null };
  } catch (err) {
    throw micError(err);
  }
}

export const liveAudio = (stream: MediaStream) => stream.getAudioTracks().find((t) => t.readyState === "live") ?? null;

/**
 * Make sure the stream has a working microphone before an answer. A track the
 * phone ended (call, another app, OS interruption) is swapped for a fresh one.
 * Returns true when it had to reconnect.
 */
export async function ensureMic(stream: MediaStream): Promise<boolean> {
  const track = liveAudio(stream);
  if (track && !track.muted) return false;
  if (track?.muted) {
    // Often a short interruption: give it a moment to come back.
    await new Promise((r) => setTimeout(r, 800));
    if (!track.muted) return false;
  }
  let fresh: MediaStream;
  try {
    fresh = await navigator.mediaDevices.getUserMedia({ audio: AUDIO });
  } catch (err) {
    throw micError(err);
  }
  for (const old of stream.getAudioTracks()) {
    old.stop();
    stream.removeTrack(old);
  }
  for (const t of fresh.getAudioTracks()) stream.addTrack(t);
  return true;
}

export function stopMedia(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
}
