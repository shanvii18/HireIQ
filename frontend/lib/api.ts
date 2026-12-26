/**
 * Typed client for the HireIQ backend.
 * The base URL comes from NEXT_PUBLIC_API_URL (see .env.example).
 */

import { clearSession, currentToken, type SessionUser } from "./session";
import { DIRECT_UPLOAD_BYTES, readPdfText } from "./pdfText";
import { visitorId } from "./visitor";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export const RESULT_STORAGE_KEY = "hireiq_result";

export type QuestionType = "Technical" | "Project-based" | "Skill-gap" | "General";

export interface InterviewQuestion {
  question: string;
  type: QuestionType;
  level?: string | null;
}

export interface CategoryCoverage {
  category: string;
  required: number;
  matched: number;
  on_resume: number;
}

export type CheckStatus = "pass" | "warn" | "fail";

export interface HealthCheck {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface DeepReport {
  categories: CategoryCoverage[];
  keywords: { present: string[]; missing: string[]; coverage: number };
  health: {
    score: number;
    word_count: number;
    page_count: number | null;
    sections_found: string[];
    sections_missing: string[];
    bullet_count: number;
    quantified_bullets: number;
    action_verb_bullets: number;
    checks: HealthCheck[];
  };
  resume_skills: string[];
}

/** Mirrors backend/schemas.py AnalyzeResponse. */
export interface AnalyzeResponse {
  ats_score: number;
  cosine_score: number;
  skill_match_percent: number;
  matched_skills: string[];
  missing_skills: string[];
  /** Matched skills shown through tools, with the evidence: {"machine learning": ["scikit-learn"]}. */
  inferred_skills?: Record<string, string[]>;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
  advice: string;
  questions: InterviewQuestion[];
  llm_used: string;
  report?: DeepReport | null;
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

/** Shown when no reply arrives even after the automatic retries. */
export const OFFLINE_MESSAGE = "We couldn't connect just now. Please check your internet and try again.";

/** Field names from the API, as people would say them. */
const FIELD_LABELS: Record<string, string> = {
  jd_text: "Job description",
  email: "Email",
  password: "Password",
  name: "Name",
  cgpa: "CGPA",
  batch_year: "Graduating year",
  branch: "Branch",
  roll_no: "Roll no.",
  file: "Resume file",
  message: "Message",
};

/** Turn FastAPI error bodies ({detail: string} or {detail: [{msg}]}) into one plain sentence. */
export function errorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string; loc?: unknown[] };
      const key = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]) : "";
      const label = FIELD_LABELS[key] ?? "This field";
      return `${label}: ${(first.msg ?? "is not valid").replace(/^Value error, /, "")}`;
    }
  }
  if (status === 413) return "This file is too large. Please upload a PDF under 4 MB.";
  if (status === 429) return "Too many requests in a short time. Please wait a minute and try again.";
  if (status >= 500) return "Something went wrong on our side. Please try again in a moment.";
  return "Something went wrong. Please try again.";
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits before each retry when no reply arrived (network blip, server waking up). */
export const RETRY_DELAYS_MS = [1200, 3000] as const;

/**
 * fetch, retried quietly when no reply arrives at all. A reply with an error
 * status is never retried here: it is a real answer and is shown as one.
 * POST retries once (it may start work twice); other methods twice.
 */
export async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
  const retries = init.method === "POST" ? 1 : RETRY_DELAYS_MS.length;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(url, init);
    } catch (err) {
      if (attempt >= retries) throw err;
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  json?: unknown;
  form?: FormData;
  /** Send the signed-in user's token (default true). */
  auth?: boolean;
}

/** One place for fetch, auth headers, JSON and error handling. */
export async function request<T>(path: string, { method = "GET", json, form, auth = true }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (json !== undefined) headers["Content-Type"] = "application/json";
  const vid = visitorId();
  if (vid) headers["X-Visitor-Id"] = vid;
  if (auth) {
    const token = currentToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetchWithRetry(`${API_URL}${path}`, {
      method,
      headers,
      body: form ?? (json !== undefined ? JSON.stringify(json) : undefined),
    });
  } catch {
    throw new ApiError(OFFLINE_MESSAGE, 0);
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

// ---- public: demo, guest checks, visits ----

export type DemoRole = "recruiter" | "coordinator";

export const demoLogin = (role: DemoRole) =>
  request<TokenResponse>("/auth/demo", { method: "POST", json: { role }, auth: false });

export const demoStatus = () => request<{ enabled: boolean }>("/demo/status", { auth: false });

export const recordVisit = (path: string) =>
  request<void>("/visits", { method: "POST", json: { path }, auth: false });

/** What a guest check is compared with: a library company + role, or a pasted JD. */
export type GuestTarget = { company: string | null; role: string } | { jd_text: string };

/** Score a resume without an account. No AI; the resume is not stored. */
export async function guestCheck(resume: File | string, target: GuestTarget): Promise<AnalyzeResponse> {
  const form = new FormData();
  if (typeof resume === "string") {
    form.append("resume_text", resume);
  } else if (resume.size > DIRECT_UPLOAD_BYTES) {
    const parsed = await readPdfText(resume).catch(() => null);
    if (!parsed?.text) throw new ApiError("We couldn't read that PDF. Please export it again as a PDF and retry.", 400);
    form.append("resume_text", parsed.text.slice(0, 100_000));
  } else {
    form.append("file", resume);
  }
  if ("jd_text" in target) form.append("jd_text", target.jd_text);
  else {
    if (target.company) form.append("company", target.company);
    form.append("role", target.role);
  }
  return request<AnalyzeResponse>("/guest/check", { method: "POST", form, auth: false });
}

export const guest = {
  jobLibrary: () => request<JobLibrary>("/guest/job-library", { auth: false }),
  sampleResume: () => request<{ file_name: string; text: string }>("/guest/sample-resume", { auth: false }),
};

export interface UsageStats {
  unique_visitors: number;
  visitors_last_7_days: number;
  guest_visitors: number;
  guest_checks: number;
  demo_visitors: number;
  student_accounts: number;
  students_with_resume: number;
  analyses_by_students: number;
}

export const usageStats = () => request<UsageStats>("/coordinator/stats");

/** llm_used value when the AI sections were skipped on purpose (guest and demo). */
export const AI_LOCKED = "locked";

// ---- analysis ----

/** Upload a PDF resume and a job description; returns the analysis. */
export function analyzeResume(file: File, jdText: string): Promise<AnalyzeResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("jd_text", jdText);
  return request<AnalyzeResponse>("/upload-analyze", { method: "POST", form });
}

// ---- student mode ----

export interface ResumeMeta {
  file_name: string;
  uploaded_at: string;
  page_count: number;
  word_count: number;
  skills: string[];
  health_score: number;
  pdf_stored: boolean;
}

export interface OpeningFit {
  opening_id: string;
  company_name: string;
  title: string;
  employment_type: string;
  ctc_lpa: number | null;
  eligibility: { eligible: boolean; reasons: string[] };
  ats_score: number;
  skill_match_percent: number;
  cosine_score: number;
  matched_skills: string[];
  missing_skills: string[];
  /** Matched skills shown through tools, with the evidence: {"machine learning": ["scikit-learn"]}. */
  inferred_skills?: Record<string, string[]>;
}

export interface Rewrite {
  original: string;
  improved: string;
  reason: string;
  new_skills: string[];
  new_numbers: string[];
  needs_review: boolean;
}

export interface OptimizeResponse {
  headline: string;
  rewrites: Rewrite[];
  keywords_to_add: string[];
  tips: string[];
  dropped: number;
  llm_used: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface InterviewReply {
  reply: string;
  status: "ok" | "blocked" | "withheld" | "unavailable";
  reasons: string[];
}

// ---- Ask HireIQ (chat about resume fit) ----

export interface AskTarget {
  company: string | null;
  role: string | null;
  jd_text: string | null;
}

export interface AskScores {
  ats_score: number;
  skill_match_percent: number;
  cosine_score: number;
  matched_skills: string[];
  missing_skills: string[];
  inferred_skills: Record<string, string[]>;
}

export interface AskReply {
  status: "ok" | "need_target" | "blocked";
  reply: string;
  target: AskTarget | null;
  /** "Google · SDE-1 / Software Engineer (new grad)" */
  label: string | null;
  jd_text: string | null;
  /** True when jd_text is HireIQ's sample, not the company's real posting. */
  sample_jd: boolean;
  scores: AskScores | null;
  shortlist_line: number;
  suggestions: string[];
  reasons: string[];
  llm_used: string;
}

export interface LibraryCompany {
  name: string;
  kind: string;
  kind_label: string;
  roles: { key: string; title: string }[];
}

export interface JobLibrary {
  companies: LibraryCompany[];
  note: string;
}

/** What a report was run against; the optimizer reuses it. */
export type ReportTarget = { kind: "jd"; jd_text: string } | { kind: "opening"; opening_id: string };

export const student = {
  resume: () => request<ResumeMeta>("/students/me/resume"),
  uploadResume: async (file: File) => {
    if (file.size > DIRECT_UPLOAD_BYTES) {
      // Too big to send whole: read the text here and send only that.
      let parsed;
      try {
        parsed = await readPdfText(file);
      } catch {
        throw new ApiError("We couldn't read that PDF. Please export it again as a PDF and retry.", 400);
      }
      if (!parsed.text) throw new ApiError("No text found in the PDF. Scanned image resumes are not supported yet.", 400);
      return request<ResumeMeta>("/students/me/resume/text", {
        method: "PUT",
        json: { file_name: file.name, text: parsed.text.slice(0, 100_000), page_count: parsed.pageCount },
      });
    }
    const form = new FormData();
    form.append("file", file);
    return request<ResumeMeta>("/students/me/resume", { method: "PUT", form });
  },
  deleteResume: () => request<void>("/students/me/resume", { method: "DELETE" }),
  analyzeJd: (jd_text: string) => request<AnalyzeResponse>("/students/me/analyze", { method: "POST", json: { jd_text } }),
  compare: (opening_ids: string[]) => request<OpeningFit[]>("/students/me/compare", { method: "POST", json: { opening_ids } }),
  openingReport: (id: string) => request<AnalyzeResponse>(`/students/me/openings/${id}/report`, { method: "POST" }),
  interview: (target: ReportTarget, history: ChatTurn[], message: string) =>
    request<InterviewReply>("/students/me/interview", {
      method: "POST",
      json: { ...(target.kind === "jd" ? { jd_text: target.jd_text } : { opening_id: target.opening_id }), history, message },
    }),
  ask: (message: string, history: ChatTurn[], target: AskTarget | null) =>
    request<AskReply>("/students/me/ask", { method: "POST", json: { message, history, target } }),
  jobLibrary: () => request<JobLibrary>("/students/me/job-library"),
  optimize: (target: ReportTarget) =>
    request<OptimizeResponse>("/students/me/optimize", {
      method: "POST",
      json: target.kind === "jd" ? { jd_text: target.jd_text } : { opening_id: target.opening_id },
    }),
};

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
