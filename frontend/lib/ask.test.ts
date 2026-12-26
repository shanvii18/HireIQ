import { describe, expect, it } from "vitest";
import type { AskReply, LibraryCompany } from "./api";
import { askHistory, pickerMessage, reportTitle, searchCompanies, type AskEntry } from "./ask";

const co = (name: string): LibraryCompany => ({ name, kind: "product", kind_label: "Product", roles: [] });
const LIB = [co("Google"), co("Goldman Sachs"), co("Infosys"), co("Morgan Stanley"), co("JPMorgan Chase")];

const reply = (over: Partial<AskReply> = {}): AskReply => ({
  status: "ok",
  reply: "You match well.",
  target: { company: "Google", role: "sde1", jd_text: null },
  label: "Google · SDE-1 / Software Engineer (new grad)",
  jd_text: "jd",
  sample_jd: true,
  scores: null,
  shortlist_line: 50,
  suggestions: [],
  reasons: [],
  llm_used: "fake",
  ...over,
});

describe("searchCompanies", () => {
  it("puts names that start with the query first", () => {
    expect(searchCompanies(LIB, "go").map((c) => c.name)).toEqual(["Google", "Goldman Sachs"]);
    expect(searchCompanies(LIB, "morgan").map((c) => c.name)).toEqual(["Morgan Stanley", "JPMorgan Chase"]);
  });
  it("returns the first ones for an empty query", () => {
    expect(searchCompanies(LIB, "  ", 2).map((c) => c.name)).toEqual(["Google", "Goldman Sachs"]);
  });
});

describe("askHistory", () => {
  it("keeps what was said and drops prompts for a target and notices", () => {
    const entries: AskEntry[] = [
      { kind: "user", content: "check my resume" },
      { kind: "reply", reply: reply({ status: "need_target", reply: "Which company?" }) },
      { kind: "user", content: "google sde1" },
      { kind: "reply", reply: reply() },
      { kind: "notice", content: "offline" },
    ];
    expect(askHistory(entries)).toEqual([
      { role: "user", content: "check my resume" },
      { role: "user", content: "google sde1" },
      { role: "assistant", content: "You match well." },
    ]);
  });
});

describe("labels", () => {
  it("builds a short picker message", () => {
    expect(pickerMessage("Google", "SDE-1 / Software Engineer (new grad)")).toBe("Is my resume a good fit for Google SDE-1?");
    expect(pickerMessage("TCS", "Data Analyst")).toBe("Is my resume a good fit for TCS Data Analyst?");
  });
  it("marks sample JD reports", () => {
    expect(reportTitle(reply())).toContain("(sample JD)");
    expect(reportTitle(reply({ sample_jd: false }))).toBe("Pasted JD");
  });
});
