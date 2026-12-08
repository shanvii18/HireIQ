/** Form parsing shared by pages; pure so it can be unit-tested. */

import type { StudentSignup } from "./api";
import { EMPLOYMENT_TYPES, type EmploymentType, type OpeningInput } from "./placement";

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

// ---- coordinator: post an opening ----

export interface OpeningForm {
  title: string;
  employment_type: string;
  location: string;
  ctc_lpa: string;
  jd_text: string;
  branches: string[];
  min_cgpa: string;
  batch_year: string;
}

export const MIN_JD_FOR_OPENING = 50;

export function validateOpening(companyId: string, form: OpeningForm): Result<OpeningInput> {
  const title = form.title.trim();
  const jd = form.jd_text.trim();
  const year = toNumber(form.batch_year);
  const minCgpa = form.min_cgpa.trim() === "" ? 0 : Number(form.min_cgpa);
  const ctc = form.ctc_lpa.trim() === "" ? null : Number(form.ctc_lpa);
  if (!companyId) return { ok: false, error: "Pick a company first." };
  if (title.length < 2) return { ok: false, error: "Give the role a title." };
  if (!(EMPLOYMENT_TYPES as string[]).includes(form.employment_type)) return { ok: false, error: "Pick an employment type." };
  if (ctc !== null && (!Number.isFinite(ctc) || ctc < 0 || ctc > 500)) return { ok: false, error: "CTC must be 0-500 LPA." };
  if (!Number.isFinite(minCgpa) || minCgpa < 0 || minCgpa > 10) return { ok: false, error: "Minimum CGPA must be 0-10." };
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return { ok: false, error: "Enter the graduating batch year." };
  if (jd.length < MIN_JD_FOR_OPENING) return { ok: false, error: `Paste the full JD (at least ${MIN_JD_FOR_OPENING} characters).` };
  return {
    ok: true,
    value: {
      company_id: companyId,
      title,
      employment_type: form.employment_type as EmploymentType,
      location: form.location.trim(),
      ctc_lpa: ctc,
      jd_text: jd,
      eligibility: { branches: form.branches, min_cgpa: minCgpa, batch_year: year },
    },
  };
}
