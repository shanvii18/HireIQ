import { describe, expect, it } from "vitest";
import { validateOpening, type OpeningForm } from "./forms";
import { eligibilitySummary, formatCtc, groupByCompany, MAX_COMPARE, toggleSelection, type Opening } from "./placement";

const JD = "Backend engineer. Must have Python and SQL. Docker is required. Nice to have Kubernetes.";
const form: OpeningForm = {
  title: " SDE 1 ",
  employment_type: "Full-time",
  location: " Pune ",
  ctc_lpa: "18",
  jd_text: JD,
  branches: ["CSE"],
  min_cgpa: "",
  batch_year: "2027",
};

describe("validateOpening", () => {
  it("builds the API payload (blank min CGPA = 0, blank CTC = null)", () => {
    const r = validateOpening("c1", { ...form, ctc_lpa: "" });
    expect(r).toEqual({
      ok: true,
      value: {
        company_id: "c1",
        title: "SDE 1",
        employment_type: "Full-time",
        location: "Pune",
        ctc_lpa: null,
        jd_text: JD,
        eligibility: { branches: ["CSE"], min_cgpa: 0, batch_year: 2027 },
      },
    });
  });

  it.each([
    ["no company", "", {}, "company"],
    ["short JD", "c1", { jd_text: "too short" }, "full JD"],
    ["bad CGPA", "c1", { min_cgpa: "11" }, "CGPA"],
    ["bad CTC", "c1", { ctc_lpa: "-1" }, "CTC"],
    ["bad type", "c1", { employment_type: "Gig" }, "employment type"],
    ["bad year", "c1", { batch_year: "" }, "batch year"],
  ])("rejects %s", (_n, company, patch, msg) => {
    const r = validateOpening(company, { ...form, ...patch });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(msg);
  });
});

describe("display helpers", () => {
  it("summarises eligibility", () => {
    expect(eligibilitySummary({ branches: [], min_cgpa: 0, batch_year: 2027 })).toBe("All branches · 2027");
    expect(eligibilitySummary({ branches: ["CSE", "IT"], min_cgpa: 7.5, batch_year: 2027 })).toBe("CSE, IT · CGPA ≥ 7.5 · 2027");
  });

  it("formats CTC", () => {
    expect(formatCtc(null)).toBe("—");
    expect(formatCtc(18)).toBe("₹18 LPA");
    expect(formatCtc(12.25)).toBe("₹12.3 LPA");
  });
});

describe("company grouping and selection", () => {
  const opening = (id: string, company_id: string, company_name: string, title: string) =>
    ({ id, company_id, company_name, title }) as unknown as Opening;

  it("groups by company, both levels sorted A-Z", () => {
    const groups = groupByCompany([
      opening("1", "z", "Zeta", "SDE"),
      opening("2", "a", "Acme", "Data Analyst"),
      opening("3", "z", "Zeta", "Analyst"),
    ]);
    expect(groups.map((g) => g.company_name)).toEqual(["Acme", "Zeta"]);
    expect(groups[1].openings.map((o) => o.title)).toEqual(["Analyst", "SDE"]);
  });

  it("toggles and caps the selection", () => {
    expect(toggleSelection(["a"], "b", 2)).toEqual(["a", "b"]);
    expect(toggleSelection(["a", "b"], "c", 2)).toEqual(["a", "b"]);
    expect(toggleSelection(["a", "b"], "a", 2)).toEqual(["b"]);
    expect(MAX_COMPARE).toBe(8);
  });
});
