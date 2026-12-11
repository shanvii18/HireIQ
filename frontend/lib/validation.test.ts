import { describe, expect, it } from "vitest";
import { errorMessage } from "./api";
import { formatBytes, MAX_FILE_MB, validateAnalysisInput } from "./validation";

const JD = "We need a Python developer with SQL.";
const pdf = (size = 2048, name = "cv.pdf") => ({ name, size });

describe("validateAnalysisInput", () => {
  it("accepts a normal PDF and JD", () => {
    expect(validateAnalysisInput(pdf(), JD)).toBeNull();
  });

  it("accepts an upper-case extension", () => {
    expect(validateAnalysisInput(pdf(2048, "CV.PDF"), JD)).toBeNull();
  });

  it.each([
    ["no file", null, JD, "Add your resume"],
    ["not a PDF", pdf(2048, "cv.docx"), JD, "Only PDF"],
    ["empty file", pdf(0), JD, "empty"],
    ["too large", pdf(MAX_FILE_MB * 1024 * 1024 + 1), JD, "under 25 MB"],
    ["JD too short", pdf(), "   short  ", "full job description"],
    ["JD too long", pdf(), "x".repeat(20001), "under 20,000"],
  ])("rejects %s", (_name, file, jd, expected) => {
    expect(validateAnalysisInput(file, jd)).toContain(expected);
  });
});

describe("formatBytes", () => {
  it("picks B, KB or MB", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(248 * 1024)).toBe("248 KB");
    expect(formatBytes(1.4 * 1024 * 1024)).toBe("1.4 MB");
  });
});

describe("errorMessage (FastAPI error bodies)", () => {
  it("uses a string detail as-is", () => {
    expect(errorMessage({ detail: "Only PDF files are supported." }, 400)).toBe("Only PDF files are supported.");
  });

  it("names the field from a validation error list", () => {
    const body = { detail: [{ loc: ["body", "jd_text"], msg: "String should have at least 10 characters" }] };
    expect(errorMessage(body, 422)).toBe("Job description: String should have at least 10 characters");
  });

  it("never shows status codes or developer wording", () => {
    expect(errorMessage(null, 502)).toBe("Something went wrong on our side. Please try again in a moment.");
    expect(errorMessage(null, 413)).toBe("This file is too large. Please upload a PDF under 4 MB.");
    expect(errorMessage(null, 404)).toBe("Something went wrong. Please try again.");
    for (const status of [400, 404, 413, 429, 500, 502, 504]) expect(errorMessage(null, status)).not.toMatch(/HTTP|\d{3}|backend/);
  });
});
