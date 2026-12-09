/**
 * Pure helpers for the mock-interview transcript (unit-tested in chat.test.ts).
 */

import type { ChatTurn, InterviewReply } from "./api";

export const MAX_MESSAGE_CHARS = 1500; // mirrors ai_engine/guardrails.py
export const MAX_HISTORY = 30; // turns sent back to the server

export type Entry =
  | { kind: "turn"; role: ChatTurn["role"]; content: string }
  | { kind: "blocked"; content: string; reasons: string[] }
  | { kind: "notice"; content: string };

/** Plain-English names for guardrail codes. */
const REASON_LABEL: Record<string, string> = {
  override: "tries to override the interviewer's rules",
  reveal_prompt: "asks for the hidden instructions",
  role_switch: "tries to change the interviewer's role",
  fake_delimiter: "contains fake system or data tags",
  exfiltration: "asks to send data somewhere",
  too_long: "is too long",
  empty: "is empty",
  canary_leak: "reply would have leaked internal data",
  prompt_leak: "reply would have leaked internal instructions",
};

export function reasonText(codes: string[]): string {
  return codes.map((c) => REASON_LABEL[c] ?? c).join("; ");
}

/**
 * The history the server sees: real turns only. Blocked messages and notices
 * stay on screen but are never sent back, or every later turn would be blocked
 * again by the server's history re-check.
 */
export function historyOf(entries: Entry[]): ChatTurn[] {
  return entries
    .filter((e): e is Extract<Entry, { kind: "turn" }> => e.kind === "turn")
    .map(({ role, content }) => ({ role, content }))
    .slice(-MAX_HISTORY);
}

/** Append the outcome of one send. `message` is "" for the opening turn. */
export function applyReply(entries: Entry[], message: string, res: InterviewReply): Entry[] {
  const mine: Entry[] = message ? [{ kind: "turn", role: "user", content: message }] : [];
  switch (res.status) {
    case "ok":
      return [...entries, ...mine, { kind: "turn", role: "assistant", content: res.reply }];
    case "blocked":
      return [...entries, { kind: "blocked", content: message, reasons: res.reasons }, { kind: "notice", content: res.reply }];
    case "withheld":
      return [...entries, ...mine, { kind: "notice", content: `Reply withheld: ${reasonText(res.reasons)}. ${res.reply}` }];
    default:
      return [...entries, { kind: "notice", content: res.reply }];
  }
}

export function guardStats(entries: Entry[]): { questions: number; answers: number; blocked: number } {
  let questions = 0;
  let answers = 0;
  let blocked = 0;
  for (const e of entries) {
    if (e.kind === "blocked") blocked++;
    else if (e.kind === "turn" && e.role === "assistant") questions++;
    else if (e.kind === "turn") answers++;
  }
  return { questions, answers, blocked };
}
