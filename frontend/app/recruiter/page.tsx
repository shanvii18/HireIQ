"use client";

import { useState } from "react";
import { ChevronDown, FileText, Search } from "lucide-react";
import Panel from "@/components/mc/Panel";
import RequireRole from "@/components/mc/RequireRole";
import StatTile, { StatRow } from "@/components/mc/StatTile";
import StatusTag from "@/components/mc/StatusTag";
import { Button } from "@/components/mc/Button";
import { ApiError } from "@/lib/api";
import { api, eligibilitySummary, type Opening } from "@/lib/placement";
import {
  binLabel,
  countAtOrAbove,
  rankText,
  recruiter,
  resumeCoverage,
  TOP_CHOICES,
  type Candidate,
  type CandidateQuestions,
  type Shortlist,
} from "@/lib/recruiter";
import { clampScore, SHORTLIST_LINE } from "@/lib/report";
import { useApi } from "@/lib/useApi";
import { useSession } from "@/lib/useSession";
import { cn } from "@/lib/utils";

export default function RecruiterPage() {
  return <RequireRole roles={["recruiter", "coordinator"]}>{() => <Console />}</RequireRole>;
}

function Console() {
  const session = useSession();
  const openings = useApi(() => api.openings(), "openings");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const list = openings.data ?? [];
  const current = list.find((o) => o.id === openingId) ?? list.find((o) => o.status === "open") ?? list[0];

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <p className="label">
        Mode <span className="text-accent">02</span>
        <span className="px-1.5 text-faint">/</span>Recruiter
        {current && (
          <>
            <span className="px-1.5 text-faint">/</span>
            <span className="text-ink">{current.company_name}</span>
          </>
        )}
      </p>
      <h1 className="display mt-4 text-[clamp(3rem,7vw,6rem)]">Your shortlist</h1>

      {openings.loading ? (
        <p className="label mt-10">Loading roles…</p>
      ) : openings.error ? (
        <p role="alert" className="mt-10 text-sm text-bad">{openings.error}</p>
      ) : !current ? (
        <Panel index="01" title="Roles" className="mt-10">
          <p className="text-sm text-dim">
            {session?.user.role === "recruiter"
              ? "Your company has no roles posted yet. The placement cell adds them; they appear here as soon as they are saved."
              : "No roles posted yet. Add one in the coordinator console."}
          </p>
        </Panel>
      ) : (
        <>
          <OpeningTabs openings={list} current={current} onPick={setOpeningId} />
          <Board key={current.id} opening={current} />
        </>
      )}
    </main>
  );
}

function OpeningTabs({ openings, current, onPick }: { openings: Opening[]; current: Opening; onPick: (id: string) => void }) {
  return (
    <div role="tablist" aria-label="Role" className="mt-10 flex gap-px overflow-x-auto border border-line bg-line">
      {openings.map((o) => {
        const on = o.id === current.id;
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onPick(o.id)}
            className={cn(
              "min-w-56 flex-1 border-t-2 px-5 py-4 text-left transition-colors",
              on ? "border-accent bg-raised" : "border-transparent bg-panel hover:bg-raised/60",
            )}
          >
            <span className="block truncate text-[15px] text-ink">{o.title}</span>
            <span className="label mt-1 block truncate">
              {o.status === "open" ? o.company_name : <span className="text-warn">closed · {o.company_name}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Board({ opening }: { opening: Opening }) {
  const [top, setTop] = useState<number>(10);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const data = useApi(() => recruiter.shortlist(opening.id, top, query), `${opening.id}|${top}|${query}`);
  const s = data.data;

  return (
    <>
      <p className="mt-4 text-sm text-dim">
        {eligibilitySummary(opening.eligibility)}
        <span className="px-2 text-faint">·</span>
        scored on <span className="font-mono text-xs text-ink">{opening.required_skills.map((r) => r.skill).join(", ") || "text similarity only"}</span>
      </p>

      <StatRow className="mt-6 grid-cols-2 md:grid-cols-4">
        <StatTile label="Batch students" value={s?.batch_students} note={`batch of ${opening.eligibility.batch_year}`} />
        <StatTile label="Eligible" value={s?.eligible} note="branch, CGPA and batch" />
        <StatTile label="Ranked" value={s?.ranked} note={s ? `${resumeCoverage(s)}% of eligible have a resume` : undefined} />
        <StatTile label={`At or above ${SHORTLIST_LINE}`} value={s ? countAtOrAbove(s.score_bins, SHORTLIST_LINE) : undefined} accent note="ATS shortlist line" />
      </StatRow>
      {data.error && <p role="alert" className="mt-4 text-sm text-bad">{data.error}</p>}

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_24rem]">
        <Distribution shortlist={s} />
        <Panel index="02" title="Find a student" aside="eligible only">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(draft.trim());
            }}
            className="flex gap-2"
          >
            <label htmlFor="q" className="sr-only">Name or roll number</label>
            <div className="relative flex-1">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
              <input
                id="q"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Name or roll no."
                className="h-11 w-full border border-line-strong bg-bg pl-9 pr-3 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none"
              />
            </div>
            <Button type="submit" className="h-11 px-4">Find</Button>
          </form>
          <SearchResult shortlist={s} />
        </Panel>
      </div>

      <Panel
        index="03"
        title={`Top ${top}`}
        aside={
          <span className="flex items-center gap-1" role="group" aria-label="How many to show">
            {TOP_CHOICES.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={top === n}
                onClick={() => setTop(n)}
                className={cn("num px-2 py-0.5", top === n ? "bg-accent text-accent-ink" : "text-dim hover:text-ink")}
              >
                {n}
              </button>
            ))}
          </span>
        }
        className="mt-4"
        flush
      >
        {!s ? (
          <p className="label p-6">Ranking…</p>
        ) : s.top.length === 0 ? (
          <p className="p-6 text-sm text-dim">
            No eligible student has a resume on file yet. Rankings appear as students upload theirs.
          </p>
        ) : (
          <ol className="divide-y divide-line">
            {s.top.map((c) => (
              <CandidateRow key={c.student_id} c={c} openingId={opening.id} ranked={s.ranked} highlight={s.matches.some((m) => m.student_id === c.student_id)} />
            ))}
          </ol>
        )}
      </Panel>
      <p className="mt-3 text-xs text-faint">
        Ranked by ATS score (0.6 × weighted skill match + 0.4 × text similarity), ties by CGPA. A score is a starting point
        for a human read of the resume, not a decision.
      </p>
    </>
  );
}

/** Histogram of the ranked pool in 10-point bands, with the shortlist line drawn in. */
function Distribution({ shortlist }: { shortlist?: Shortlist }) {
  const bins = shortlist?.score_bins ?? Array<number>(10).fill(0);
  const peak = Math.max(1, ...bins);
  return (
    <Panel index="01" title="Score distribution" aside={shortlist ? <span className="num">{shortlist.ranked} ranked</span> : "…"}>
      <div className="relative">
        <div className="grid h-48 grid-cols-10 items-end gap-0.5 border-b border-line-strong" role="img" aria-label={`ATS scores of ranked candidates: ${bins.map((n, i) => `${binLabel(i)}: ${n}`).join(", ")}`}>
          {bins.map((n, i) => (
            <div key={i} className="group relative flex h-full flex-col justify-end" title={`${binLabel(i)}: ${n} candidate${n === 1 ? "" : "s"}`}>
              {n > 0 && <span className="num mb-1 text-center text-xs text-ink">{n}</span>}
              <div
                className={cn("w-full transition-opacity group-hover:opacity-80", i * 10 >= SHORTLIST_LINE ? "bg-accent" : "bg-line-strong")}
                style={{ height: `${(n / peak) * 82}%`, minHeight: n ? 2 : 0 }}
              />
            </div>
          ))}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ink/50" style={{ left: `${SHORTLIST_LINE}%` }}>
          <span className="label absolute -top-1 left-2 whitespace-nowrap text-ink">shortlist {SHORTLIST_LINE}</span>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-10 gap-0.5">
        {bins.map((_, i) => (
          <span key={i} className="num text-center text-[10px] text-faint">{i * 10}</span>
        ))}
      </div>
      <p className="mt-4 text-xs text-faint">Candidates per 10-point ATS band. Bands at or above the shortlist line are lime.</p>
    </Panel>
  );
}

function SearchResult({ shortlist }: { shortlist?: Shortlist }) {
  if (!shortlist?.query) {
    return <p className="mt-5 text-sm text-dim">See where any eligible student ranks for this role, even outside the top list.</p>;
  }
  if (!shortlist.matches.length) {
    return (
      <p className="mt-5 text-sm text-dim">
        No eligible candidate matches <span className="text-ink">“{shortlist.query}”</span>. Students who are not eligible, or
        have no resume on file, are never shown.
      </p>
    );
  }
  return (
    <ul className="mt-5 divide-y divide-line border-y border-line">
      {shortlist.matches.map((m) => (
        <li key={m.student_id} className="flex items-center gap-4 py-3">
          <span className="display text-4xl text-accent">#{m.rank}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-ink">{m.name}</span>
            <span className="num block text-xs text-dim">
              {rankText(m.rank, shortlist.ranked)} · ATS {clampScore(m.ats_score).toFixed(1)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function CandidateRow({ c, openingId, ranked, highlight }: { c: Candidate; openingId: string; ranked: number; highlight: boolean }) {
  const [open, setOpen] = useState(false);
  const [qs, setQs] = useState<CandidateQuestions | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const score = clampScore(c.ats_score);
  const total = c.matched_skills.length + c.missing_skills.length;

  const toggle = async () => {
    setOpen((v) => !v);
    if (qs || busy) return;
    setBusy(true);
    setError(null);
    try {
      setQs(await recruiter.questions(openingId, c.student_id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not generate questions.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={cn(highlight && "bg-accent/5 shadow-[inset_2px_0_0_var(--color-accent)]")}>
      <div className="grid items-center gap-4 p-5 sm:px-6 lg:grid-cols-[4rem_1.3fr_1fr_1.2fr_auto]">
        <span className={cn("display text-5xl", c.rank <= 3 ? "text-accent" : "text-line-strong")} aria-label={`Rank ${c.rank} of ${ranked}`}>
          {String(c.rank).padStart(2, "0")}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-medium text-ink">{c.name}</p>
          <p className="num mt-0.5 text-xs text-dim">
            {c.branch} · CGPA {c.cgpa.toFixed(2)}
            {c.roll_no && <> · {c.roll_no}</>} · {c.batch_year}
          </p>
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <span className="num text-2xl font-semibold text-ink">{score.toFixed(1)}</span>
            <span className="label">ATS</span>
          </div>
          <div className="relative mt-1.5 h-1.5 bg-raised" role="meter" aria-label="ATS score" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}>
            <div className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${score}%` }} />
            <div className="absolute -inset-y-1 w-px bg-ink/60" style={{ left: `${SHORTLIST_LINE}%` }} />
          </div>
        </div>
        <div className="min-w-0 text-xs">
          <p className="text-dim">
            Skills <span className="num text-ink">{c.matched_skills.length}/{total}</span>
            <span className="px-1.5 text-faint">·</span>
            Resume health <span className="num text-ink">{c.resume_health}</span>
          </p>
          <p className="mt-1 truncate">
            {c.missing_skills.length ? (
              <>
                <span className="text-faint">missing </span>
                <span className="text-bad">{c.missing_skills.join(", ")}</span>
              </>
            ) : (
              <span className="text-accent">every required skill present</span>
            )}
          </p>
        </div>
        <span className="flex gap-2">
          {c.has_pdf && <PdfButton openingId={openingId} studentId={c.student_id} />}
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            className="flex h-10 items-center gap-2 border border-line-strong px-3 font-mono text-[11px] uppercase tracking-[0.12em] text-ink transition-colors hover:border-accent"
          >
            Questions <ChevronDown aria-hidden className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
          </button>
        </span>
      </div>
      {open && (
        <div className="border-t border-line bg-bg/60 px-5 py-5 sm:px-6 lg:pl-[6.5rem]">
          {busy ? (
            <div>
              <p className="label">Writing questions for {c.name}…</p>
              <div aria-hidden className="relative mt-3 h-px max-w-md overflow-hidden bg-line">
                <div className="absolute inset-y-0 w-1/4 animate-scan bg-accent" />
              </div>
            </div>
          ) : error ? (
            <p role="alert" className="text-sm text-bad">{error}</p>
          ) : qs && qs.llm_used === "none" ? (
            <p className="text-sm text-warn">The AI layer is unavailable right now. Try again in a minute.</p>
          ) : qs ? (
            <>
              <div className="mb-3 flex items-center gap-3">
                <StatusTag tone="good">Personalised</StatusTag>
                <span className="label">from this resume and this role&apos;s gaps · AI · {qs.llm_used}</span>
              </div>
              <ol className="grid gap-x-8 gap-y-3 md:grid-cols-2">
                {qs.questions.map((q, i) => (
                  <li key={i} className="grid grid-cols-[2.25rem_1fr] text-sm">
                    <span className="num text-xs text-accent">Q{String(i + 1).padStart(2, "0")}</span>
                    <span>
                      <span className="leading-relaxed text-ink">{q.question}</span>
                      <span className="label mt-1 block">
                        {q.type}
                        {q.level && <span className="text-faint"> · {q.level}</span>}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </div>
      )}
    </li>
  );
}

/** Fetch a fresh 5-minute signed link and open the PDF in a new tab. */
function PdfButton({ openingId, studentId }: { openingId: string; studentId: string }) {
  const [busy, setBusy] = useState(false);
  const open = async () => {
    // Open the tab synchronously (pop-up blockers allow it), then point it at the signed URL.
    const tab = window.open("", "_blank");
    setBusy(true);
    try {
      const { url } = await recruiter.resumeLink(openingId, studentId);
      if (tab) tab.location.href = url;
    } catch {
      tab?.close();
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={open}
      disabled={busy}
      className="flex h-10 items-center gap-2 border border-line-strong px-3 font-mono text-[11px] uppercase tracking-[0.12em] text-ink transition-colors hover:border-accent disabled:opacity-50"
    >
      <FileText aria-hidden className="h-3.5 w-3.5" /> PDF
    </button>
  );
}
