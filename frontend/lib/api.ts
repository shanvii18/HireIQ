/**
 * Typed client for the HireIQ backend.
 * The base URL comes from NEXT_PUBLIC_API_URL (see .env.example).
 */

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export const RESULT_STORAGE_KEY = "hireiq_result";

export type QuestionType = "Technical" | "Project-based" | "Skill-gap" | "General";

export interface InterviewQuestion {
  question: string;
  type: QuestionType;
  level?: string | null;
}

/** Mirrors backend/schemas.py AnalyzeResponse. */
export interface AnalyzeResponse {
  ats_score: number;
  cosine_score: number;
  skill_match_percent: number;
  matched_skills: string[];
  missing_skills: string[];
  summary: string;
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
  advice: string;
  questions: InterviewQuestion[];
  llm_used: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Turn FastAPI error bodies ({detail: string} or {detail: [{msg}]}) into one message. */
export function errorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string; loc?: unknown[] };
      const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]) : "input";
      return `${field}: ${first.msg ?? "invalid value"}`;
    }
  }
  return `Request failed (HTTP ${status})`;
}

/** Upload a PDF resume and a job description; returns the analysis. */
export async function analyzeResume(file: File, jdText: string): Promise<AnalyzeResponse> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("jd_text", jdText);

  let res: Response;
  try {
    res = await fetch(`${API_URL}/upload-analyze`, { method: "POST", body: formData });
  } catch {
    throw new ApiError("Cannot reach the HireIQ server. Is the backend running?", 0);
  }

  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(errorMessage(body, res.status), res.status);
  return body as AnalyzeResponse;
}

/** True if the backend answers GET /health within `timeoutMs`. Used by the top status bar. */
export async function checkHealth(timeoutMs = 4000): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok;
  } catch {
    return false;
  }
}
