import { describe, expect, it } from "vitest";
import type { AnalyzeResponse, InterviewQuestion } from "./api";
import {
  categoryRows,
  checkTone,
  clampScore,
  filterQuestions,
  parseReport,
  questionCounts,
  scoreBand,
  scoreBreakdown,
  serializeReport,
  skillCoverage,
} from "./report";

function response(overrides: Partial<AnalyzeResponse> = {}): AnalyzeResponse {
  return {
    ats_score: 58.6,
    cosine_score: 38.5,
    skill_match_percent: 72,
    matched_skills: ["python", "sql"],
    missing_skills: ["docker"],
    summary: "",
    strengths: [],
    weaknesses: [],
    opportunities: [],
    threats: [],
    advice: "",
    questions: [],
    llm_used: "fake",
    ...overrides,
  };
}

describe("clampScore", () => {
  it("keeps 0-100 and rounds to one decimal", () => {
    expect(clampScore(58.64)).toBe(58.6);
    expect(clampScore(-5)).toBe(0);
    expect(clampScore(140)).toBe(100);
  });

  it("turns NaN and Infinity into 0", () => {
    expect(clampScore(Number.NaN)).toBe(0);
    expect(clampScore(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("scoreBand", () => {
  it("uses the shortlist line (50) and the strong line (75) as boundaries", () => {
    expect(scoreBand(49.9).tone).toBe("bad");
    expect(scoreBand(50).tone).toBe("warn");
    expect(scoreBand(74.9).tone).toBe("warn");
    expect(scoreBand(75).tone).toBe("good");
  });
});

describe("scoreBreakdown", () => {
  it("re-derives 0.6 x skill + 0.4 x text", () => {
    const b = scoreBreakdown(response());
    expect(b.usesSkills).toBe(true);
    expect(b.skillPart).toBe(43.2);
    expect(b.textPart).toBe(15.4);
    expect(b.total).toBe(58.6);
  });

  it("falls back to text similarity alone when the JD had no known skills", () => {
    const b = scoreBreakdown(response({ matched_skills: [], missing_skills: [], ats_score: 38.5 }));
    expect(b.usesSkills).toBe(false);
    expect(b.textPart).toBe(38.5);
    expect(b.skillPart).toBe(0);
  });
});

describe("skillCoverage", () => {
  it("counts matched over all required skills", () => {
    expect(skillCoverage(response())).toEqual({ matched: 2, missing: 1, total: 3, percent: 67 });
  });

  it("is 0% (not NaN) when nothing is required", () => {
    expect(skillCoverage({ matched_skills: [], missing_skills: [] }).percent).toBe(0);
  });
});

describe("questions", () => {
  const qs: InterviewQuestion[] = [
    { question: "a", type: "Technical" },
    { question: "b", type: "Technical" },
    { question: "c", type: "Skill-gap", level: "Medium" },
  ];

  it("filters by type and keeps everything for All", () => {
    expect(filterQuestions(qs, "All")).toHaveLength(3);
    expect(filterQuestions(qs, "Skill-gap").map((q) => q.question)).toEqual(["c"]);
  });

  it("counts every type, including ones with zero questions", () => {
    expect(questionCounts(qs)).toEqual({ All: 3, Technical: 2, "Project-based": 0, "Skill-gap": 1, General: 0 });
  });
});

describe("stored report", () => {
  const stored = { result: response(), fileName: "cv.pdf", analyzedAt: "2026-12-09T10:00:00.000Z" };

  it("round-trips through JSON", () => {
    expect(parseReport(serializeReport(stored))).toEqual(stored);
  });

  it("rejects missing, corrupt and old-format data", () => {
    expect(parseReport(null)).toBeNull();
    expect(parseReport("{not json")).toBeNull();
    expect(parseReport("42")).toBeNull();
    // Before Phase 4 the raw AnalyzeResponse was stored without a wrapper.
    expect(parseReport(JSON.stringify(response()))).toBeNull();
  });
});

describe("stored report target", () => {
  const base = { result: response(), fileName: "cv.pdf", analyzedAt: "2026-12-09T10:00:00Z" };

  it("keeps a valid title and target", () => {
    const raw = serializeReport({ ...base, title: "SDE · Acme", target: { kind: "opening", opening_id: "abc" } });
    expect(parseReport(raw)?.target).toEqual({ kind: "opening", opening_id: "abc" });
    expect(parseReport(raw)?.title).toBe("SDE · Acme");
  });

  it("drops a malformed target but keeps the report", () => {
    const raw = JSON.stringify({ ...base, target: { kind: "jd" }, title: 5 });
    const parsed = parseReport(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.target).toBeUndefined();
    expect(parsed?.title).toBeUndefined();
  });
});

describe("deep report helpers", () => {
  it("maps check status to tone", () => {
    expect(checkTone("pass")).toBe("good");
    expect(checkTone("warn")).toBe("warn");
    expect(checkTone("fail")).toBe("bad");
  });

  it("puts the biggest gap first and splits out extras", () => {
    const rows = categoryRows([
      { category: "Languages", required: 2, matched: 2, on_resume: 3 },
      { category: "Cloud & DevOps", required: 3, matched: 0, on_resume: 0 },
      { category: "Databases", required: 2, matched: 1, on_resume: 1 },
      { category: "Frontend", required: 0, matched: 0, on_resume: 2 },
      { category: "Mobile", required: 0, matched: 0, on_resume: 0 },
    ]);
    expect(rows.asked.map((r) => r.category)).toEqual(["Cloud & DevOps", "Databases", "Languages"]);
    expect(rows.extra.map((r) => r.category)).toEqual(["Frontend"]);
  });
});
