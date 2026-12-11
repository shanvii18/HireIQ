/**
 * Recruiter mode: API calls and pure helpers for the shortlist screen.
 */

import { request, type InterviewQuestion } from "./api";

export interface Candidate {
  rank: number;
  student_id: string;
  name: string;
  branch: string;
  batch_year: number;
  cgpa: number;
  roll_no: string | null;
  ats_score: number;
  skill_match_percent: number;
  cosine_score: number;
  matched_skills: string[];
  missing_skills: string[];
  /** Matched skills shown through tools, with the evidence: {"machine learning": ["scikit-learn"]}. */
  inferred_skills?: Record<string, string[]>;
  resume_health: number;
  has_pdf: boolean;
}

export interface Shortlist {
  opening: { id: string; title: string; company_name: string; required_skills: string[] };
  batch_students: number;
  eligible: number;
  ranked: number;
  /** Ranked pool per 10-point ATS band: index 0 = 0-9, index 9 = 90-100. */
  score_bins: number[];
  top: Candidate[];
  query: string | null;
  matches: Candidate[];
}

export interface CandidateQuestions {
  student_id: string;
  name: string;
  rank: number;
  questions: InterviewQuestion[];
  llm_used: string;
}

export const TOP_CHOICES = [5, 10, 25, 50] as const;

export const recruiter = {
  shortlist: (openingId: string, top: number, q?: string) => {
    const params = new URLSearchParams({ top: String(top) });
    if (q?.trim()) params.set("q", q.trim());
    return request<Shortlist>(`/recruiter/openings/${openingId}/shortlist?${params}`);
  },
  resumeLink: (openingId: string, studentId: string) =>
    request<{ url: string; expires_in: number }>(`/recruiter/openings/${openingId}/candidates/${studentId}/resume`),
  questions: (openingId: string, studentId: string) =>
    request<CandidateQuestions>(`/recruiter/openings/${openingId}/candidates/${studentId}/questions`, { method: "POST" }),
};

/** "0-9", "10-19", ..., "90-100" for histogram bin i. */
export function binLabel(i: number): string {
  return i === 9 ? "90-100" : `${i * 10}-${i * 10 + 9}`;
}

/** How many ranked candidates score at or above `line` (bins are 10 wide, so `line` must be a multiple of 10). */
export function countAtOrAbove(bins: number[], line: number): number {
  return bins.slice(Math.floor(line / 10)).reduce((a, b) => a + b, 0);
}

/** "#3 of 42": a candidate's place in the ranked pool. */
export function rankText(rank: number, ranked: number): string {
  return `#${rank} of ${ranked}`;
}

/** Share of eligible students who have a resume to rank (0-100, whole number). */
export function resumeCoverage(s: Pick<Shortlist, "eligible" | "ranked">): number {
  return s.eligible ? Math.round((s.ranked / s.eligible) * 100) : 0;
}
