/** Client for the spoken mock interview (backend/routes/voice.py). */

import { request, type QuestionType, type ReportTarget } from "../api";
import type { BodyLanguage } from "../video/body";

export interface VoiceQuestion {
  question: string;
  type: QuestionType;
}

export interface DeliveryMetrics {
  duration_seconds: number;
  word_count: number;
  words_per_minute: number;
  fillers: Record<string, number>;
  filler_count: number;
  long_pauses: number;
  longest_pause_seconds: number;
  repetitions: string[];
  hedges: Record<string, number>;
  buzzwords: Record<string, number>;
}

/** Measured in the browser from the audio itself (see features.ts). */
export interface VoiceFeatures {
  pitch_variation_semitones: number | null;
  volume_variation_db: number | null;
  voiced_ratio: number | null;
  level_db: number | null;
}

export interface Transcription {
  transcript: string;
  metrics: DeliveryMetrics;
}

export type Tone = "assured" | "neutral" | "hesitant" | "negative";

export interface AnswerReview {
  content_score: number | null;
  verdict: string;
  strengths: string[];
  improvements: string[];
  tone: Tone | null;
  tone_evidence: string;
  better_answer: string;
  screened_out: boolean;
}

export interface VoiceAnswer {
  question: string;
  transcript: string;
  metrics: DeliveryMetrics;
  voice: VoiceFeatures | null;
  /** Video interview only: camera measurements made on the device. */
  body?: BodyLanguage | null;
}

export interface VoiceReport {
  answers: (VoiceAnswer & { review: AnswerReview })[];
  overall: { summary: string; strengths: string[]; focus_next: string[] };
  llm_used: string;
}

const BASE = "/students/me/voice-interview";
const targetBody = (t: ReportTarget) => (t.kind === "jd" ? { jd_text: t.jd_text } : { opening_id: t.opening_id });

export const voice = {
  questions: (target: ReportTarget, count: number) =>
    request<{ questions: VoiceQuestion[]; llm_used: string }>(`${BASE}/questions`, {
      method: "POST",
      json: { ...targetBody(target), count },
    }),
  transcribe: (audio: Blob) => {
    const form = new FormData();
    const ext = audio.type.includes("mp4") ? "mp4" : audio.type.includes("ogg") ? "ogg" : audio.type.includes("wav") ? "wav" : "webm";
    form.append("audio", audio, `answer.${ext}`);
    return request<Transcription>(`${BASE}/transcribe`, { method: "POST", form });
  },
  report: (target: ReportTarget, answers: VoiceAnswer[]) =>
    request<VoiceReport>(`${BASE}/report`, { method: "POST", json: { ...targetBody(target), answers } }),
};
