/** Form parsing shared by pages; pure so it can be unit-tested. */

import type { StudentSignup } from "./api";

/** Must match backend/auth_schemas.py Branch. */
export const BRANCHES = ["CSE", "IT", "ECE", "EE", "ME", "CE", "CHE", "PE", "Other"] as const;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export interface SignupForm {
  name: string;
  email: string;
  password: string;
  branch: string;
  batch_year: string;
  cgpa: string;
  roll_no: string;
}

/** Number from a form string; NaN for blanks so "" never becomes 0. */
export function toNumber(value: string): number {
  return value.trim() === "" ? Number.NaN : Number(value);
}

export function validateSignup(form: SignupForm): Result<StudentSignup> {
  const name = form.name.trim();
  const email = form.email.trim();
  const year = toNumber(form.batch_year);
  const cgpa = toNumber(form.cgpa);
  if (name.length < 2) return { ok: false, error: "Enter your full name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Enter a valid email." };
  if (form.password.length < 8) return { ok: false, error: "Password must be at least 8 characters." };
  if (!(BRANCHES as readonly string[]).includes(form.branch)) return { ok: false, error: "Pick your branch." };
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return { ok: false, error: "Enter your graduating year." };
  if (!Number.isFinite(cgpa) || cgpa < 0 || cgpa > 10) return { ok: false, error: "CGPA must be between 0 and 10." };
  const value: StudentSignup = { name, email, password: form.password, branch: form.branch, batch_year: year, cgpa };
  if (form.roll_no.trim()) value.roll_no = form.roll_no.trim();
  return { ok: true, value };
}
