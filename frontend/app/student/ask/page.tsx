"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardPaste, Info, Search, ShieldAlert } from "lucide-react";
import Panel from "@/components/mc/Panel";
import StatusTag from "@/components/mc/StatusTag";
import { Arrow, Button } from "@/components/mc/Button";
import { ApiError, student, type AskReply, type AskTarget, type LibraryCompany, type ResumeMeta } from "@/lib/api";
import { askHistory, MAX_ASK_CHARS, pickerMessage, reportTitle, searchCompanies, type AskEntry } from "@/lib/ask";
import { reasonText } from "@/lib/chat";
import { clampScore, RESULT_STORAGE_KEY, scoreBand, serializeReport } from "@/lib/report";
import { useApi } from "@/lib/useApi";
import { MAX_JD_CHARS, MIN_JD_CHARS } from "@/lib/validation";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  "Is my resume relevant for Google SDE-1? Will I get selected?",
  "Mera resume Amazon data scientist ke liye theek hai?",
  "What am I missing for a Deloitte business analyst role?",
];

/** null = no resume yet (404), undefined = still loading. */
async function loadResume(): Promise<ResumeMeta | null> {
  try {
    return await student.resume();
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export default function AskPage() {
  const router = useRouter();
  const resume = useApi(loadResume, "resume");
  const library = useApi(student.jobLibrary, "job-library");

  const [entries, setEntries] = useState<AskEntry[]>([]);
  const [target, setTarget] = useState<AskTarget | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [jd, setJd] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), [entries, busy]);

  const hasResume = Boolean(resume.data);
  const lastOk = [...entries].reverse().find((e): e is Extract<AskEntry, { kind: "reply" }> => e.kind === "reply" && e.reply.status === "ok");

  const send = async (message: string, nextTarget: AskTarget | null = target) => {
    const text = message.trim();
    if (!text || busy || text.length > MAX_ASK_CHARS) return;
    const before = entries;
    setEntries([...before, { kind: "user", content: text }]);
    setDraft("");
    setBusy(true);
    try {
      const res = await student.ask(text, askHistory(before), nextTarget);
      setEntries((cur) => [...cur, { kind: "reply", reply: res }]);
      setTarget(res.target);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Something went wrong. Please try again.";
      setEntries((cur) => [...cur, { kind: "notice", content: msg }]);
    } finally {
      setBusy(false);
    }
  };

  const usePastedJd = () => {
    const text = jd.trim();
    if (text.length < MIN_JD_CHARS || text.length > MAX_JD_CHARS) return;
    setPasteOpen(false);
    void send("How well does my resume match this job description?", { company: null, role: null, jd_text: text });
  };

  const fullReport = async (reply: AskReply) => {
    if (!reply.jd_text) return;
    setReportBusy(true);
    try {
      const [result, meta] = await Promise.all([student.analyzeJd(reply.jd_text), student.resume()]);
      localStorage.setItem(
        RESULT_STORAGE_KEY,
        serializeReport({
          result,
          fileName: meta.file_name,
          analyzedAt: new Date().toISOString(),
          title: reportTitle(reply),
          target: { kind: "jd", jd_text: reply.jd_text },
        }),
      );
      router.push("/student/report");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Could not build the report.";
      setEntries((cur) => [...cur, { kind: "notice", content: msg }]);
      setReportBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <p className="label">
        Student <span className="px-1.5 text-faint">/</span>
        <span className="text-accent">C</span> Ask HireIQ
      </p>
      <h1 className="display mt-4 text-[clamp(2.75rem,6vw,5rem)]">Ask about any job</h1>
      <p className="mt-4 max-w-2xl text-dim">
        Ask the way you would ask a senior: &ldquo;Is my resume good for Google SDE-1?&rdquo; English, Hindi or
        Hinglish. The score comes from the same code as every report; the AI only explains it.
      </p>

      {resume.loading ? (
        <p className="label mt-10">Loading your resume…</p>
      ) : !hasResume ? (
        <Panel index="!" title="Resume needed" className="mt-10">
          <p className="text-sm text-dim">
            Save your resume on the Student page first, then come back and ask.
          </p>
          <Link href="/student" className="mt-4 inline-block font-mono text-xs uppercase tracking-[0.14em] text-accent">
            Go to my resume →
          </Link>
        </Panel>
      ) : (
        <div className="mt-10 grid gap-4 lg:grid-cols-[1fr_22rem]">
          <Panel
            index="01"
            title="Chat"
            aside={<span className="truncate normal-case tracking-normal">{resume.data?.file_name}</span>}
            flush
          >
            <div className="flex h-[min(70vh,40rem)] flex-col">
              <ol className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6" aria-live="polite">
                {entries.length === 0 && (
                  <li className="space-y-4">
                    <p className="max-w-lg text-sm leading-relaxed text-dim">
                      Name a company and a role, or pick one from the list. Try one of these:
                    </p>
                    <div className="flex flex-col items-start gap-2">
                      {EXAMPLES.map((ex) => (
                        <button
                          key={ex}
                          type="button"
                          onClick={() => void send(ex)}
                          className="border border-line-strong px-3 py-2 text-left text-sm text-ink transition-colors hover:border-accent hover:text-accent"
                        >
                          {ex}
                        </button>
                      ))}
                    </div>
                  </li>
                )}
                {entries.map((e, i) => (
                  <EntryRow
                    key={i}
                    entry={e}
                    onSuggest={(s) => void send(s)}
                    onPaste={() => setPasteOpen(true)}
                    onReport={(r) => void fullReport(r)}
                    reportBusy={reportBusy}
                    isLatest={e.kind === "reply" && e === lastOk}
                  />
                ))}
                {busy && (
                  <li className="max-w-xl">
                    <p className="label text-accent">HireIQ</p>
                    <p className="mt-2 text-xs text-faint">Scoring your resume and writing a reply…</p>
                    <div aria-hidden className="relative mt-3 h-px w-48 overflow-hidden bg-line">
                      <div className="absolute inset-y-0 w-1/3 animate-scan bg-accent" />
                    </div>
                  </li>
                )}
                <div ref={endRef} />
              </ol>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(draft);
                }}
                className="border-t border-line p-4"
              >
                {target && (target.company || target.role || target.jd_text) && (
                  <p className="mb-2 flex items-center justify-between gap-3 text-xs text-faint">
                    <span className="truncate">
                      Talking about:{" "}
                      <span className="text-dim">
                        {target.jd_text ? "the JD you pasted" : [target.company, lastOk?.reply.label?.split(" · ")[1] ?? target.role].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <button type="button" onClick={() => setTarget(null)} className="shrink-0 text-dim hover:text-ink">
                      Change
                    </button>
                  </p>
                )}
                <label htmlFor="ask" className="sr-only">
                  Your question
                </label>
                <div className="flex items-end gap-3">
                  <textarea
                    id="ask"
                    value={draft}
                    disabled={busy}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void send(draft);
                      }
                    }}
                    rows={2}
                    placeholder="e.g. Is my resume good for Microsoft SDE-1? What should I add?"
                    className="min-h-14 flex-1 resize-none border border-line-strong bg-bg p-3 text-sm leading-relaxed text-ink placeholder:text-faint focus:border-accent focus:outline-none disabled:opacity-50"
                  />
                  <Button type="submit" disabled={busy || !draft.trim() || draft.length > MAX_ASK_CHARS} className="h-14">
                    Send <Arrow />
                  </Button>
                </div>
              </form>
            </div>
          </Panel>

          <div className="space-y-4">
            <Picker
              loading={library.loading}
              error={library.error}
              companies={library.data?.companies ?? []}
              disabled={busy}
              onPick={(company, role) =>
                void send(pickerMessage(company, role.title), { company, role: role.key, jd_text: null })
              }
            />

            <Panel index="03" title="Have the real JD?">
              <p className="text-xs leading-relaxed text-dim">
                Pasting the company&apos;s real job description always gives a more accurate match than a sample JD.
              </p>
              {pasteOpen ? (
                <div className="mt-3 space-y-3">
                  <label htmlFor="paste-jd" className="sr-only">
                    Job description
                  </label>
                  <textarea
                    id="paste-jd"
                    value={jd}
                    onChange={(e) => setJd(e.target.value)}
                    rows={8}
                    autoFocus
                    placeholder="Paste the full job description here."
                    className="w-full resize-y border border-line-strong bg-bg p-3 font-mono text-[12px] leading-relaxed text-ink placeholder:text-faint focus:border-accent focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <Button onClick={usePastedJd} disabled={busy || jd.trim().length < MIN_JD_CHARS || jd.length > MAX_JD_CHARS}>
                      Check this JD <Arrow />
                    </Button>
                    <Button variant="ghost" onClick={() => setPasteOpen(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="ghost" onClick={() => setPasteOpen(true)} className="mt-3 w-full">
                  <ClipboardPaste aria-hidden className="h-4 w-4" /> Paste job description
                </Button>
              )}
            </Panel>
          </div>
        </div>
      )}
    </main>
  );
}

function Picker({
  loading,
  error,
  companies,
  disabled,
  onPick,
}: {
  loading: boolean;
  error?: string;
  companies: LibraryCompany[];
  disabled: boolean;
  onPick: (company: string, role: { key: string; title: string }) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const matches = useMemo(() => searchCompanies(companies, query, 8), [companies, query]);
  const current = companies.find((c) => c.name === open);

  return (
    <Panel index="02" title="Pick company & role" aside={<span className="num">{companies.length}</span>}>
      {loading ? (
        <p className="label">Loading companies…</p>
      ) : error ? (
        <p role="alert" className="text-sm text-bad">{error}</p>
      ) : current ? (
        <div>
          <button type="button" onClick={() => setOpen(null)} className="label hover:text-ink">
            ← All companies
          </button>
          <p className="mt-3 text-lg text-ink">{current.name}</p>
          <p className="label mt-1">{current.kind_label}</p>
          <ul className="mt-4 space-y-1.5">
            {current.roles.map((r) => (
              <li key={r.key}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick(current.name, r)}
                  className="w-full border border-line px-3 py-2 text-left text-sm text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                >
                  {r.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div>
          <label htmlFor="company-search" className="sr-only">
            Search companies
          </label>
          <div className="flex items-center gap-2 border border-line-strong px-3 focus-within:border-accent">
            <Search aria-hidden className="h-4 w-4 text-faint" />
            <input
              id="company-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search: Google, TCS, Goldman…"
              className="h-10 flex-1 bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none"
            />
          </div>
          <ul className="mt-3 divide-y divide-line">
            {matches.map((c) => (
              <li key={c.name}>
                <button
                  type="button"
                  onClick={() => setOpen(c.name)}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:text-accent"
                >
                  <span className="text-sm text-ink">{c.name}</span>
                  <span className="label shrink-0">{c.roles.length} roles</span>
                </button>
              </li>
            ))}
            {matches.length === 0 && (
              <li className="py-3 text-xs text-dim">Not in the list. Paste its job description below instead.</li>
            )}
          </ul>
        </div>
      )}
      <p className="mt-4 flex gap-2 border-t border-line pt-3 text-[11px] leading-relaxed text-faint">
        <Info aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Roles use sample JDs written by HireIQ from skills common in public postings, not the company&apos;s official
        job description.
      </p>
    </Panel>
  );
}

function EntryRow({
  entry,
  onSuggest,
  onPaste,
  onReport,
  reportBusy,
  isLatest,
}: {
  entry: AskEntry;
  onSuggest: (text: string) => void;
  onPaste: () => void;
  onReport: (reply: AskReply) => void;
  reportBusy: boolean;
  isLatest: boolean;
}) {
  if (entry.kind === "user") {
    return (
      <li className="ml-auto max-w-xl text-right">
        <p className="label mb-1.5 text-dim">You</p>
        <p className="inline-block whitespace-pre-wrap border border-line-strong bg-raised px-4 py-3 text-left text-sm leading-relaxed text-ink">
          {entry.content}
        </p>
      </li>
    );
  }
  if (entry.kind === "notice") {
    return (
      <li role="alert" className="border-l-2 border-bad/60 pl-3 text-sm text-dim">
        {entry.content}
      </li>
    );
  }

  const r = entry.reply;
  if (r.status === "blocked") {
    return (
      <li className="flex gap-2 border-l-2 border-warn/60 pl-3 text-sm text-dim">
        <ShieldAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
        <span>
          {r.reply} <span className="text-faint">(Message {reasonText(r.reasons)}.)</span>
        </span>
      </li>
    );
  }

  const s = r.scores;
  const score = s ? clampScore(s.ats_score) : null;
  const band = score !== null ? scoreBand(score) : null;

  return (
    <li className="max-w-2xl">
      <p className="label mb-1.5 text-accent">HireIQ</p>
      <div className="border-l-2 border-accent bg-panel px-4 py-3">
        {s && score !== null && band && (
          <div className="mb-3 border-b border-line pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="num text-2xl text-ink">
                {Math.round(score)}
                <span className="text-sm text-faint">/100</span>
              </span>
              <StatusTag tone={band.tone}>{band.label}</StatusTag>
              <span className="label">shortlist line {r.shortlist_line}</span>
            </div>
            <p className="mt-1.5 truncate text-xs text-dim">{r.label}</p>
            {s.missing_skills.length > 0 && (
              <p className="mt-2 text-xs text-dim">
                <span className="text-faint">Missing: </span>
                {s.missing_skills.slice(0, 6).join(", ")}
              </p>
            )}
          </div>
        )}
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{r.reply}</p>

        {r.status === "need_target" && r.suggestions.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {r.suggestions.map((sug) => (
              <button
                key={sug}
                type="button"
                onClick={() => onSuggest(sug)}
                className="border border-line-strong px-2.5 py-1 font-mono text-[11px] text-dim transition-colors hover:border-accent hover:text-accent"
              >
                {sug}
              </button>
            ))}
          </div>
        )}

        {r.status === "ok" && (
          <div className="mt-3 space-y-3 border-t border-line pt-3">
            {r.sample_jd && (
              <p className="flex gap-2 text-[11px] leading-relaxed text-faint">
                <Info aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Checked against a sample JD. Pasting the real job description always gives a more accurate match.
              </p>
            )}
            <p className="text-[11px] text-faint">
              Nobody can predict selection from a resume alone: this shows how well your resume matches the JD.
            </p>
            {isLatest && (
              <div className="flex flex-wrap gap-2">
                {r.sample_jd && (
                  <button
                    type="button"
                    onClick={onPaste}
                    className="inline-flex items-center gap-1.5 border border-line-strong px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-ink hover:border-accent hover:text-accent"
                  >
                    <ClipboardPaste aria-hidden className="h-3.5 w-3.5" /> Paste real JD
                  </button>
                )}
                <button
                  type="button"
                  disabled={reportBusy}
                  onClick={() => onReport(r)}
                  className={cn(
                    "inline-flex items-center gap-1.5 border border-accent px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-accent hover:bg-accent hover:text-accent-ink",
                    reportBusy && "opacity-60",
                  )}
                >
                  {reportBusy ? "Building report…" : "Full report →"}
                </button>
              </div>
            )}
            {r.jd_text && r.sample_jd && (
              <details className="text-xs text-dim">
                <summary className="cursor-pointer text-faint hover:text-ink">See the sample JD used</summary>
                <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px] leading-relaxed">{r.jd_text}</pre>
              </details>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
