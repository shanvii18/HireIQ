/** Types and API calls for companies, openings and staff (mirror backend/placement_schemas.py). */

import { request } from "./api";
import type { Role, SessionUser } from "./session";

export type EmploymentType = "Full-time" | "Internship" | "Internship + PPO";
export const EMPLOYMENT_TYPES: EmploymentType[] = ["Full-time", "Internship", "Internship + PPO"];
export type OpeningStatus = "open" | "closed";

export interface Company {
  id: string;
  name: string;
  industry: string;
  website: string | null;
  description: string;
  open_openings: number;
  created_at: string;
}

export interface Eligibility {
  branches: string[];
  min_cgpa: number;
  batch_year: number;
}

export interface RequiredSkill {
  skill: string;
  weight: number;
}

export interface Opening {
  id: string;
  company_id: string;
  company_name: string;
  title: string;
  employment_type: EmploymentType;
  location: string;
  ctc_lpa: number | null;
  jd_text: string;
  eligibility: Eligibility;
  required_skills: RequiredSkill[];
  status: OpeningStatus;
  created_at: string;
  updated_at: string;
}

export interface OpeningInput {
  company_id: string;
  title: string;
  employment_type: EmploymentType;
  location: string;
  ctc_lpa: number | null;
  jd_text: string;
  eligibility: Eligibility;
}

export interface Overview {
  companies: number;
  open_openings: number;
  closed_openings: number;
  students: number;
  students_with_resume: number;
  recruiters: number;
  students_by_batch: Record<string, number>;
}

export interface StaffUser extends SessionUser {
  created_at: string;
}

export interface CompanyInput {
  name: string;
  industry: string;
  website?: string;
  description: string;
}

export const api = {
  overview: () => request<Overview>("/coordinator/overview"),
  companies: () => request<Company[]>("/companies"),
  createCompany: (data: CompanyInput) => request<Company>("/companies", { method: "POST", json: data }),
  deleteCompany: (id: string) => request<void>(`/companies/${id}`, { method: "DELETE" }),
  openings: (params: { company_id?: string; status?: OpeningStatus } = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
    return request<Opening[]>(`/openings${q ? `?${q}` : ""}`);
  },
  opening: (id: string) => request<Opening>(`/openings/${id}`),
  createOpening: (data: OpeningInput) => request<Opening>("/openings", { method: "POST", json: data }),
  setOpeningStatus: (id: string, status: OpeningStatus) =>
    request<Opening>(`/openings/${id}`, { method: "PATCH", json: { status } }),
  deleteOpening: (id: string) => request<void>(`/openings/${id}`, { method: "DELETE" }),
  previewSkills: (jd_text: string) => request<RequiredSkill[]>("/skills/preview", { method: "POST", json: { jd_text } }),
  staff: () => request<StaffUser[]>("/auth/staff"),
  createStaff: (data: { name: string; email: string; password: string; role: Role; company_id?: string }) =>
    request<StaffUser>("/auth/staff", { method: "POST", json: data }),
};

/** "CSE, IT · CGPA ≥ 7 · 2027" ; empty branch list means all branches. */
export function eligibilitySummary(e: Eligibility): string {
  const branches = e.branches.length ? e.branches.join(", ") : "All branches";
  const cgpa = e.min_cgpa > 0 ? ` · CGPA ≥ ${e.min_cgpa}` : "";
  return `${branches}${cgpa} · ${e.batch_year}`;
}

/** "₹18 LPA" or "—". */
export function formatCtc(ctc: number | null): string {
  return ctc == null ? "—" : `₹${Number.isInteger(ctc) ? ctc : ctc.toFixed(1)} LPA`;
}

export interface CompanyGroup {
  company_id: string;
  company_name: string;
  openings: Opening[];
}

/** Group openings by company, companies A-Z, roles A-Z inside each. */
export function groupByCompany(openings: Opening[]): CompanyGroup[] {
  const groups = new Map<string, CompanyGroup>();
  for (const o of openings) {
    const g = groups.get(o.company_id) ?? { company_id: o.company_id, company_name: o.company_name, openings: [] };
    g.openings.push(o);
    groups.set(o.company_id, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, openings: [...g.openings].sort((a, b) => a.title.localeCompare(b.title)) }))
    .sort((a, b) => a.company_name.localeCompare(b.company_name));
}

/** The most roles one comparison may include (matches the backend's CompareRequest). */
export const MAX_COMPARE = 8;

/** Add or remove `id`; adding is ignored once `max` ids are selected. */
export function toggleSelection(ids: string[], id: string, max = MAX_COMPARE): string[] {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  return ids.length >= max ? ids : [...ids, id];
}
