import { describe, expect, it } from "vitest";
import { binLabel, countAtOrAbove, rankText, resumeCoverage } from "./recruiter";

describe("recruiter helpers", () => {
  it("labels the ten score bins, last one closed at 100", () => {
    expect(binLabel(0)).toBe("0-9");
    expect(binLabel(5)).toBe("50-59");
    expect(binLabel(9)).toBe("90-100");
  });

  it("counts candidates at or above the shortlist line", () => {
    const bins = [1, 0, 2, 0, 3, 4, 1, 0, 0, 1];
    expect(countAtOrAbove(bins, 50)).toBe(6);
    expect(countAtOrAbove(bins, 0)).toBe(12);
  });

  it("formats rank and resume coverage", () => {
    expect(rankText(3, 42)).toBe("#3 of 42");
    expect(resumeCoverage({ eligible: 40, ranked: 30 })).toBe(75);
    expect(resumeCoverage({ eligible: 0, ranked: 0 })).toBe(0);
  });
});
