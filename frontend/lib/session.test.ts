import { describe, expect, it } from "vitest";
import { validateSignup, type SignupForm } from "./forms";
import { makeSession, parseSession, safeNext, type SessionUser } from "./session";

const user: SessionUser = { id: "u1", name: "Rohan", email: "r@x.edu", role: "student" };

describe("parseSession", () => {
  it("accepts a fresh session", () => {
    const s = makeSession("tok", user, 60, 1_000);
    expect(parseSession(JSON.stringify(s), 2_000)).toEqual(s);
  });

  it("drops an expired session", () => {
    const s = makeSession("tok", user, 60, 0);
    expect(parseSession(JSON.stringify(s), 60_001)).toBeNull();
  });

  it("rejects corrupt data and unknown roles", () => {
    expect(parseSession(null)).toBeNull();
    expect(parseSession("{oops")).toBeNull();
    const admin = makeSession("tok", { ...user, role: "admin" as never }, 60, 0);
    expect(parseSession(JSON.stringify(admin), 1)).toBeNull();
  });
});

describe("safeNext (open-redirect guard)", () => {
  it.each([
    ["/student/report", "/student/report"],
    [null, "/home"],
    ["https://evil.com", "/home"],
    ["//evil.com", "/home"],
    ["/\\evil.com", "/home"],
    ["javascript:alert(1)", "/home"],
  ])("%s -> %s", (next, expected) => {
    expect(safeNext(next, "/home")).toBe(expected);
  });
});

describe("validateSignup", () => {
  const good: SignupForm = {
    name: " Rohan Mehta ",
    email: "rohan@college.edu",
    password: "longenough",
    branch: "CSE",
    batch_year: "2027",
    cgpa: "8.25",
    roll_no: "",
  };

  it("trims and converts numbers", () => {
    const r = validateSignup(good);
    expect(r).toEqual({
      ok: true,
      value: { name: "Rohan Mehta", email: "rohan@college.edu", password: "longenough", branch: "CSE", batch_year: 2027, cgpa: 8.25 },
    });
  });

  it("keeps an optional roll number", () => {
    const r = validateSignup({ ...good, roll_no: " 23CS101 " });
    expect(r.ok && r.value.roll_no).toBe("23CS101");
  });

  it.each([
    ["name", { name: "R" }, "full name"],
    ["email", { email: "nope" }, "valid email"],
    ["password", { password: "short" }, "8 characters"],
    ["branch", { branch: "XYZ" }, "branch"],
    ["blank CGPA is not 0", { cgpa: "" }, "CGPA"],
    ["CGPA range", { cgpa: "10.5" }, "CGPA"],
    ["year", { batch_year: "20x7" }, "graduating year"],
  ])("rejects bad %s", (_n, patch, msg) => {
    const r = validateSignup({ ...good, ...patch });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(msg);
  });
});
