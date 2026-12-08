/**
 * Typed client for the HireIQ backend.
 * The base URL comes from NEXT_PUBLIC_API_URL (see .env.example).
 */

import { clearSession, currentToken, type SessionUser } from "./session";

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

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  json?: unknown;
  form?: FormData;
  /** Send the signed-in user's token (default true). */
  auth?: boolean;
}

/** One place for fetch, auth headers, JSON and error handling. */
export async function request<T>(path: string, { method = "GET", json, form, auth = true }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (json !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = currentToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: form ?? (json !== undefined ? JSON.stringify(json) : undefined),
    });
  } catch {
    throw new ApiError("Cannot reach the HireIQ server. Is the backend running?", 0);
  }

  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (res.status === 401 && auth) clearSession(); // token expired or revoked: sign out everywhere
  if (!res.ok) throw new ApiError(errorMessage(body, res.status), res.status);
  return body as T;
}

// ---- auth ----

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: SessionUser;
}

export interface StudentSignup {
  name: string;
  email: string;
  password: string;
  branch: string;
  batch_year: number;
  cgpa: number;
  roll_no?: string;
}

export const login = (email: string, password: string) =>
  request<TokenResponse>("/auth/login", { method: "POST", json: { email, password }, auth: false });

export const signup = (data: StudentSignup) =>
  request<TokenResponse>("/auth/signup", { method: "POST", json: data, auth: false });

// ---- analysis ----

/** Upload a PDF resume and a job description; returns the analysis. */
export function analyzeResume(file: File, jdText: string): Promise<AnalyzeResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("jd_text", jdText);
  return request<AnalyzeResponse>("/upload-analyze", { method: "POST", form });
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
