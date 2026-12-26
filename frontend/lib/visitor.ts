/**
 * A random id for this browser, used only to count unique visitors
 * (backend/routes/public.py). It holds no name, email or resume.
 */

export const VISITOR_KEY = "hireiq_visitor";
const VISITED_KEY = "hireiq_visited"; // sessionStorage: one page view per browser session
const VALID = /^[A-Za-z0-9-]{16,64}$/;

export function isValidVisitorId(id: string | null | undefined): id is string {
  return typeof id === "string" && VALID.test(id);
}

/** The stored id, or a new one. Returns null where storage is unavailable (server, private mode). */
export function visitorId(): string | null {
  try {
    const saved = localStorage.getItem(VISITOR_KEY);
    if (isValidVisitorId(saved)) return saved;
    const fresh = crypto.randomUUID();
    localStorage.setItem(VISITOR_KEY, fresh);
    return fresh;
  } catch {
    return null;
  }
}

/** True the first time it is called in this browser session (so a visit is counted once). */
export function firstVisitThisSession(): boolean {
  try {
    if (sessionStorage.getItem(VISITED_KEY)) return false;
    sessionStorage.setItem(VISITED_KEY, "1");
    return true;
  } catch {
    return false;
  }
}
