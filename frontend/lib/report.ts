/**
 * Pure helpers that turn an AnalyzeResponse into what the report screen shows.
 *
 * Kept free of React so every rule is unit-tested in lib/report.test.ts.
 */

import {
  RESULT_STORAGE_KEY,
  type AnalyzeResponse,
  type CategoryCoverage,
  type CheckStatus,
  type InterviewQuestion,
  type QuestionType,
  type ReportTarget,
} from "./api";

/** Same cut-off the evaluation uses for "shortlist" (eval/run_eval.py SHORTLIST_THRESHOLD). */
export const SHORTLIST_LINE = 50;
export const STRONG_LINE = 75;

/** Weights of the backend formula (ai_engine/scorer.py get_final_score). */
export const SKILL_WEIGHT = 0.6;
export const TEXT_WEIGHT = 0.4;

export type Tone = "good" | "warn" | "bad";

export interface ScoreBand {
  label: string;
  tone: Tone;
  note: string;
}

/** Clamp to 0-100 and round to one decimal (bad input becomes 0). */
export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
}

/** Plain-English band for a 0-100 ATS score. */
export function scoreBand(score: number): ScoreBand {
  const s = clampScore(score);
  if (s >= STRONG_LINE) {
    return { label: "Strong match", tone: "good", note: "Clears the shortlist line with room to spare." };
  }
  if (s >= SHORTLIST_LINE) {
    return { label: "Borderline", tone: "warn", note: "Above the shortlist line, but close the gaps below." };
  }
  return { label: "Below shortlist line", tone: "bad", note: `Scores under ${SHORTLIST_LINE} are not shortlisted.` };
}

export interface ScoreBreakdown {
  /** False when the JD named no known skills: the backend then uses text similarity alone. */
  usesSkills: boolean;
  skillPart: number;
  textPart: number;
  total: number;
}

/**
 * Re-derive how the ATS score was built so the UI can show the arithmetic.
 * Mirrors get_final_score: 0.6 x skill match + 0.4 x text similarity,
 * or text similarity alone if the JD had no recognised skills.
 */
export function scoreBreakdown(data: AnalyzeResponse): ScoreBreakdown {
  const usesSkills = data.matched_skills.length + data.missing_skills.length > 0;
  if (!usesSkills) {
    return { usesSkills, skillPart: 0, textPart: clampScore(data.cosine_score), total: clampScore(data.ats_score) };
  }
  return {
    usesSkills,
    skillPart: clampScore(SKILL_WEIGHT * data.skill_match_percent),
    textPart: clampScore(TEXT_WEIGHT * data.cosine_score),
    total: clampScore(data.ats_score),
  };
}

export interface Coverage {
  matched: number;
  missing: number;
  total: number;
  /** Share of required skills found, 0-100 (by count, not weight). */
  percent: number;
}

export function skillCoverage(data: Pick<AnalyzeResponse, "matched_skills" | "missing_skills">): Coverage {
  const matched = data.matched_skills.length;
  const missing = data.missing_skills.length;
  const total = matched + missing;
  return { matched, missing, total, percent: total ? Math.round((matched / total) * 100) : 0 };
}

export type QuestionFilter = "All" | QuestionType;

export function filterQuestions(questions: InterviewQuestion[], filter: QuestionFilter): InterviewQuestion[] {
  return filter === "All" ? questions : questions.filter((q) => q.type === filter);
}

/** Count per type, in a fixed order, for the filter tabs. */
export function questionCounts(questions: InterviewQuestion[]): Record<QuestionFilter, number> {
  const counts: Record<QuestionFilter, number> = {
    All: questions.length,
    Technical: 0,
    "Project-based": 0,
    "Skill-gap": 0,
    General: 0,
  };
  for (const q of questions) counts[q.type] += 1;
  return counts;
}

/** What we keep in localStorage between the analysis screens and the report. */
export interface StoredReport {
  result: AnalyzeResponse;
  fileName: string;
  analyzedAt: string;
  /** "vs pasted JD" or "Acme · Backend Engineer". */
  title?: string;
  /** What the report compared against, so the optimizer can reuse it. */
  target?: ReportTarget;
}

export function serializeReport(report: StoredReport): string {
  return JSON.stringify(report);
}

/** Parse stored JSON; returns null for anything missing, corrupt or from an older version. */
function isTarget(t: unknown): t is ReportTarget {
  if (!t || typeof t !== "object") return false;
  const x = t as Record<string, unknown>;
  return (x.kind === "jd" && typeof x.jd_text === "string") || (x.kind === "opening" && typeof x.opening_id === "string");
}

export function parseReport(raw: string | null): StoredReport | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const v = value as Partial<StoredReport>;
    const r = v.result;
    if (
      !r ||
      typeof r.ats_score !== "number" ||
      !Array.isArray(r.matched_skills) ||
      !Array.isArray(r.missing_skills) ||
      typeof v.fileName !== "string" ||
      typeof v.analyzedAt !== "string"
    ) {
      return null;
    }
    // Older reports have no title/target; a malformed one is dropped, not trusted.
    const report = v as StoredReport;
    if (report.title !== undefined && typeof report.title !== "string") delete report.title;
    if (report.target !== undefined && !isTarget(report.target)) delete report.target;
    return report;
  } catch {
    return null;
  }
}

export { RESULT_STORAGE_KEY };

// ---- deep report ----

/** A pass / warn / fail check rendered with the shared status tones. */
export function checkTone(status: CheckStatus): Tone {
  return status === "pass" ? "good" : status === "warn" ? "warn" : "bad";
}

export interface CategoryRows {
  /** Categories the JD asks for, biggest gap first. */
  asked: CategoryCoverage[];
  /** Categories only on the resume: extra strengths the JD did not ask for. */
  extra: CategoryCoverage[];
}

/** Split category coverage into what the JD asked for and what is extra. */
export function categoryRows(categories: CategoryCoverage[]): CategoryRows {
  const asked = categories
    .filter((c) => c.required > 0)
    .sort((a, b) => b.required - b.matched - (a.required - a.matched) || b.required - a.required || a.category.localeCompare(b.category));
  const extra = categories
    .filter((c) => c.required === 0 && c.on_resume > 0)
    .sort((a, b) => b.on_resume - a.on_resume || a.category.localeCompare(b.category));
  return { asked, extra };
}
