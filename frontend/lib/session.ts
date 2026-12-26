/**
 * The signed-in user, kept in localStorage so a refresh does not log you out.
 *
 * Trade-off (docs/DECISIONS.md): a token in localStorage is readable by any
 * script on the page, so XSS would leak it. We accept that because the
 * frontend (Vercel) and API (Hugging Face) live on different domains, where
 * cookies need extra cross-site setup; tokens are short-lived (8 h) and React
 * escapes all rendered text, which is the main XSS defence.
 */

export type Role = "student" | "recruiter" | "coordinator";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  branch?: string | null;
  batch_year?: number | null;
  cgpa?: number | null;
  roll_no?: string | null;
  company_id?: string | null;
  /** A read-only demo account with sample data. */
  demo?: boolean;
}

export interface Session {
  token: string;
  user: SessionUser;
  /** Epoch milliseconds. */
  expiresAt: number;
}

export const SESSION_KEY = "hireiq_session";
const CHANGE_EVENT = "hireiq:session";
const ROLES: Role[] = ["student", "recruiter", "coordinator"];

export const ROLE_HOME: Record<Role, string> = {
  student: "/student",
  recruiter: "/recruiter",
  coordinator: "/coordinator",
};

export const ROLE_LABEL: Record<Role, string> = {
  student: "Student",
  recruiter: "Recruiter",
  coordinator: "Coordinator",
};

export function makeSession(token: string, user: SessionUser, expiresInSeconds: number, now = Date.now()): Session {
  return { token, user, expiresAt: now + expiresInSeconds * 1000 };
}

/** Parse stored JSON; null if missing, corrupt, of an unknown role, or expired. */
export function parseSession(raw: string | null, now = Date.now()): Session | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<Session>;
    if (
      typeof v.token !== "string" ||
      typeof v.expiresAt !== "number" ||
      !v.user ||
      typeof v.user.id !== "string" ||
      !ROLES.includes(v.user.role as Role)
    ) {
      return null;
    }
    return v.expiresAt > now ? (v as Session) : null;
  } catch {
    return null;
  }
}

/** Only allow redirects to our own pages ("/x"), never "//evil.com" or "https://...". */
export function safeNext(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

// ---- browser-only helpers ----

export function saveSession(session: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function readSessionRaw(): string | null {
  return localStorage.getItem(SESSION_KEY);
}

export function currentToken(): string | null {
  return parseSession(readSessionRaw())?.token ?? null;
}

/** For useSyncExternalStore: fires on login/logout in this tab and in other tabs. */
export function subscribeSession(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
