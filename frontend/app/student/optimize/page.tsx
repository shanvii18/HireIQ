"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import Panel from "@/components/mc/Panel";
import StatusTag from "@/components/mc/StatusTag";
import { Arrow, Button, ButtonLink } from "@/components/mc/Button";
import { FormError } from "@/components/mc/Field";
import { ApiError, student, type OptimizeResponse, type ReportTarget, type Rewrite } from "@/lib/api";
import { useStoredReport } from "@/lib/useStoredReport";

const RULES = [
  "Only lines that really are on your resume are rewritten. Anything else the AI returns is thrown away.",
  "A rewrite that adds a skill or a number you never wrote is flagged for review, not hidden.",
  "[X] marks a number only you know. Fill it in or drop it. Never guess one.",
];

export default function OptimizePage() {
  const report = useStoredReport();

  if (report === undefined) return <p className="label mx-auto max-w-7xl px-6 py-16">Loading…</p>;
  if (!report?.target) {
    return (
      <main className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 py-24 sm:px-6">
        <p className="label">Nothing to optimise against</p>
        <h1 className="display text-6xl">Run a report first</h1>
        <p className="max-w-lg text-sm text-dim">The optimiser rewrites your resume for one job. Start from a JD or a campus role, then come back here.</p>
        <ButtonLink href="/student">
          Start an analysis <Arrow />
        </ButtonLink>
      </main>
    );
  }
  return <Optimizer target={report.target} title={report.title ?? "Pasted job description"} />;
}

function Optimizer({ target, title }: { target: ReportTarget; title: string }) {
  const [result, setResult] = useState<OptimizeResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await student.optimize(target));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The optimiser failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <p className="label truncate">
        Student <span className="px-1.5 text-faint">/</span>Optimise <span className="px-1.5 text-faint">/</span>
        <span className="normal-case tracking-normal text-ink">{title}</span>
      </p>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
        <h1 className="display text-[clamp(2.75rem,6vw,5rem)]">
          Sharpen
          <br />
          every line
        </h1>
        <div className="flex gap-3">
          <ButtonLink href="/student/report" variant="ghost">
            Back to report
          </ButtonLink>
          <Button onClick={run} disabled={busy}>
            {busy ? "Rewriting…" : result ? <>Run again <Arrow /></> : <>Generate rewrites <Arrow /></>}
          </Button>
        </div>
      </div>

      {error && (
        <div className="mt-6">
          <FormError>{error}</FormError>
        </div>
      )}

      {!result ? (
        <Panel index="01" title="Guardrails" aside="before you start" className="mt-10">
          <ol className="grid gap-4 md:grid-cols-3">
            {RULES.map((r, i) => (
              <li key={r} className="border-t border-line-strong pt-4">
                <span className="num text-xs text-accent">{String(i + 1).padStart(2, "0")}</span>
                <p className="mt-2 text-sm leading-relaxed text-dim">{r}</p>
              </li>
            ))}
          </ol>
          {busy && (
            <div aria-hidden className="relative mt-6 h-px overflow-hidden bg-line">
              <div className="absolute inset-y-0 w-1/4 animate-scan bg-accent" />
            </div>
          )}
          <p className="mt-6 text-xs text-faint">One LLM call. Counts toward your hourly analysis limit.</p>
        </Panel>
      ) : (
        <Result result={result} />
      )}
    </main>
  );
}

function Result({ result }: { result: OptimizeResponse }) {
  const flagged = result.rewrites.filter((r) => r.needs_review).length;
  if (result.llm_used === "none") {
    return (
      <p role="status" className="mt-10 border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">
        The AI layer is unavailable right now, so no rewrites were made. Your report is still complete. Try again later.
      </p>
    );
  }
  return (
    <>
      {result.headline && (
        <Panel index="01" title="Suggested headline" aside={`AI · ${result.llm_used}`} className="mt-10">
          <p className="text-[clamp(1.25rem,2.4vw,1.75rem)] font-medium leading-snug tracking-tight text-ink">{result.headline}</p>
        </Panel>
      )}

      <Panel
        index="02"
        title="Line rewrites"
        aside={
          <span className="num">
            {result.rewrites.length} kept{flagged > 0 && <span className="text-warn"> · {flagged} to review</span>}
            {result.dropped > 0 && <span className="text-faint"> · {result.dropped} dropped</span>}
          </span>
        }
        className="mt-4"
        flush
      >
        {result.rewrites.length ? (
          <ol className="divide-y divide-line">
            {result.rewrites.map((r, i) => (
              <RewriteRow key={i} n={i + 1} r={r} />
            ))}
          </ol>
        ) : (
          <p className="p-6 text-sm text-dim">No safe rewrites came back. Your bullets may already be in good shape.</p>
        )}
        {result.dropped > 0 && (
          <p className="border-t border-line px-6 py-3 text-xs text-faint">
            {result.dropped} suggestion{result.dropped === 1 ? " was" : "s were"} dropped because the original line was not on your resume.
          </p>
        )}
      </Panel>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel index="03" title="Keywords to work in" aside={<span className="num">{result.keywords_to_add.length}</span>}>
          {result.keywords_to_add.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {result.keywords_to_add.map((k) => (
                <li key={k} className="border border-dashed border-line-strong px-2 py-0.5 font-mono text-[11px] text-ink">
                  {k}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-dim">None suggested.</p>
          )}
          <p className="mt-4 text-xs text-faint">Only add a keyword where it is true. Recruiters ask about everything on the page.</p>
        </Panel>
        <Panel index="04" title="Tips" aside={<span className="num">{result.tips.length}</span>}>
          {result.tips.length ? (
            <ul className="space-y-2.5">
              {result.tips.map((t, i) => (
                <li key={i} className="flex gap-3 text-sm leading-relaxed text-dim">
                  <span aria-hidden className="text-accent">→</span>
                  {t}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-dim">None returned.</p>
          )}
        </Panel>
      </div>
    </>
  );
}

function RewriteRow({ n, r }: { n: number; r: Rewrite }) {
  return (
    <li className="grid gap-4 p-5 sm:p-6 lg:grid-cols-[2.5rem_1fr_1fr]">
      <span className="num text-xs text-accent">R{String(n).padStart(2, "0")}</span>
      <div>
        <p className="label mb-2">Before</p>
        <p className="text-sm leading-relaxed text-dim line-through decoration-faint/60">{r.original}</p>
      </div>
      <div>
        <div className="mb-2 flex items-center gap-2">
          <p className="label">After</p>
          {r.needs_review && <StatusTag tone="warn">Review</StatusTag>}
        </div>
        <p className="text-sm leading-relaxed text-ink">{r.improved}</p>
        {r.reason && <p className="mt-2 text-xs text-faint">{r.reason}</p>}
        {r.needs_review && (
          <p className="mt-3 flex gap-2 border border-warn/30 bg-warn/5 px-3 py-2 text-xs text-warn">
            <TriangleAlert aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />
            <span>
              Adds something not on your resume
              {r.new_skills.length > 0 && <> · skills: {r.new_skills.join(", ")}</>}
              {r.new_numbers.length > 0 && <> · numbers: {r.new_numbers.join(", ")}</>}. Keep it only if it is true.
            </span>
          </p>
        )}
      </div>
    </li>
  );
}
