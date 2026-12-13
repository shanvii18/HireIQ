/**
 * Pure helpers for "Ask HireIQ" (unit-tested in ask.test.ts).
 */

import type { AskReply, ChatTurn, LibraryCompany } from "./api";

export const MAX_ASK_CHARS = 1500; // mirrors ai_engine/guardrails.py MAX_MESSAGE_CHARS
export const MAX_ASK_HISTORY = 12;

/** One row of the conversation as shown on screen. */
export type AskEntry =
  | { kind: "user"; content: string }
  | { kind: "reply"; reply: AskReply }
  | { kind: "notice"; content: string };

/** Turns sent back to the server: what was said, never the score cards. */
export function askHistory(entries: AskEntry[]): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (const e of entries) {
    if (e.kind === "user") turns.push({ role: "user", content: e.content });
    else if (e.kind === "reply" && e.reply.status === "ok") turns.push({ role: "assistant", content: e.reply.reply });
  }
  return turns.slice(-MAX_ASK_HISTORY);
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9&+]+/g, " ").trim();

/**
 * Companies whose name starts with, or contains, the query. Starts-with first,
 * then the library order (well-known product companies first).
 */
export function searchCompanies(companies: LibraryCompany[], query: string, limit = 8): LibraryCompany[] {
  const q = norm(query);
  if (!q) return companies.slice(0, limit);
  const starts = companies.filter((c) => norm(c.name).startsWith(q));
  const contains = companies.filter((c) => !starts.includes(c) && norm(c.name).includes(q));
  return [...starts, ...contains].slice(0, limit);
}

/** The message a picker choice sends, e.g. "Is my resume a good fit for Google SDE-1?". */
export function pickerMessage(company: string, roleTitle: string): string {
  const short = roleTitle.split(" / ")[0].replace(/ \(.*\)$/, "");
  return `Is my resume a good fit for ${company} ${short}?`;
}

/** Title shown on the full report page. */
export function reportTitle(reply: AskReply): string {
  if (!reply.label) return "Ask HireIQ";
  return reply.sample_jd ? `${reply.label} (sample JD)` : `Pasted JD`;
}
