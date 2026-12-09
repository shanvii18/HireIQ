"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import Panel from "@/components/mc/Panel";
import StatusTag from "@/components/mc/StatusTag";
import { Arrow, Button } from "@/components/mc/Button";
import { FormError } from "@/components/mc/Field";
import { ApiError, student, type OpeningFit } from "@/lib/api";
import { api, eligibilitySummary, formatCtc, groupByCompany, MAX_COMPARE, toggleSelection, type Company, type Opening } from "@/lib/placement";
import { clampScore, RESULT_STORAGE_KEY, scoreBand, serializeReport, SHORTLIST_LINE } from "@/lib/report";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/utils";

async function loadBoard(): Promise<{ companies: Company[]; openings: Opening[] }> {
  const [companies, openings] = await Promise.all([api.companies(), api.openings({ status: "open" })]);
  return { companies, openings };
}

export default function CompaniesPage() {
  const router = useRouter();
  const board = useApi(loadBoard, "board");
  const groups = useMemo(() => groupByCompany(board.data?.openings ?? []), [board.data]);
  const industry = useMemo(() => new Map(board.data?.companies.map((c) => [c.id, c.industry])), [board.data]);

  const [active, setActive] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [fits, setFits] = useState<OpeningFit[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const current = groups.find((g) => g.company_id === active) ?? groups[0];

  const compare = async () => {
    setBusy("compare");
    setError(null);
    try {
      setFits(await student.compare(selected));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Comparison failed.");
    } finally {
      setBusy(null);
    }
  };

  const fullReport = async (fit: OpeningFit) => {
    setBusy(fit.opening_id);
    setError(null);
    try {
      const [result, resume] = await Promise.all([student.openingReport(fit.opening_id), student.resume()]);
      localStorage.setItem(
        RESULT_STORAGE_KEY,
        serializeReport({
          result,
          fileName: resume.file_name,
          analyzedAt: new Date().toISOString(),
          title: `${fit.title} · ${fit.company_name}`,
          target: { kind: "opening", opening_id: fit.opening_id },
        }),
      );
      router.push("/student/report");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not build the report.");
      setBusy(null);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <p className="label">
        Student <span className="px-1.5 text-faint">/</span>
        <span className="text-accent">B</span> By company and role
      </p>
      <h1 className="display mt-4 text-[clamp(2.75rem,6vw,5rem)]">Who is hiring?</h1>

      {board.loading ? (
        <p className="label mt-10">Loading openings…</p>
      ) : board.error ? (
        <p role="alert" className="mt-10 text-sm text-bad">{board.error}</p>
      ) : groups.length === 0 ? (
        <Panel index="01" title="Openings" className="mt-10">
          <p className="text-sm text-dim">No open roles yet. Your placement cell adds them as companies confirm.</p>
        </Panel>
      ) : (
        <div className="mt-10 grid gap-4 lg:grid-cols-[20rem_1fr]">
          <Panel index="01" title="Companies" aside={<span className="num">{groups.length}</span>} flush>
            <ul className="divide-y divide-line">
              {groups.map((g) => {
                const on = g.company_id === current?.company_id;
                const picked = g.openings.filter((o) => selected.includes(o.id)).length;
                return (
                  <li key={g.company_id}>
                    <button
                      type="button"
                      onClick={() => setActive(g.company_id)}
                      aria-current={on}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 border-l-2 px-5 py-4 text-left transition-colors",
                        on ? "border-accent bg-raised" : "border-transparent hover:bg-raised/60",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] text-ink">{g.company_name}</span>
                        <span className="label mt-1 block truncate">{industry.get(g.company_id) ?? "—"}</span>
                      </span>
                      <span className="num shrink-0 text-xs text-dim">
                        {picked > 0 && <span className="text-accent">{picked}/</span>}
                        {g.openings.length}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel
            index="02"
            title={current ? `Roles at ${current.company_name}` : "Roles"}
            aside={<span className="num">{selected.length}/{MAX_COMPARE} picked</span>}
          >
            <ul className="grid gap-2">
              {current?.openings.map((o) => {
                const on = selected.includes(o.id);
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSelected((ids) => toggleSelection(ids, o.id))}
                      className={cn(
                        "grid w-full grid-cols-[1.5rem_1fr_auto] items-start gap-4 border p-4 text-left transition-colors",
                        on ? "border-accent bg-accent/5" : "border-line hover:border-line-strong",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex h-5 w-5 items-center justify-center border",
                          on ? "border-accent bg-accent text-accent-ink" : "border-line-strong",
                        )}
                      >
                        {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-medium text-ink">{o.title}</span>
                        <span className="mt-1 block text-xs text-dim">
                          {o.employment_type} · {o.location} · {eligibilitySummary(o.eligibility)}
                        </span>
                        <span className="mt-2 block truncate font-mono text-[11px] text-faint">
                          {o.required_skills.slice(0, 8).map((s) => s.skill).join(" · ")}
                        </span>
                      </span>
                      <span className="num text-sm text-ink">{formatCtc(o.ctc_lpa)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
              <p className="text-xs text-faint">Pick roles from one or more companies. Comparing uses no AI and does not count toward your limit.</p>
              <Button onClick={compare} disabled={!selected.length || busy !== null}>
                {busy === "compare" ? "Comparing…" : <>Compare {selected.length || ""} <Arrow /></>}
              </Button>
            </div>
          </Panel>
        </div>
      )}

      {error && (
        <div className="mt-4">
          <FormError>{error}</FormError>
        </div>
      )}
      {fits && <FitTable fits={fits} busy={busy} onReport={fullReport} />}
    </main>
  );
}

function FitTable({ fits, busy, onReport }: { fits: OpeningFit[]; busy: string | null; onReport: (f: OpeningFit) => void }) {
  return (
    <Panel index="03" title="Where you fit" aside={`ranked · shortlist line ${SHORTLIST_LINE}`} className="mt-4" flush>
      <ol className="divide-y divide-line">
        {fits.map((f, i) => {
          const band = scoreBand(f.ats_score);
          const score = clampScore(f.ats_score);
          return (
            <li key={f.opening_id} className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[3rem_1.2fr_1fr_auto] lg:items-center">
              <span className={cn("display text-4xl", i === 0 ? "text-accent" : "text-line-strong")}>{String(i + 1).padStart(2, "0")}</span>
              <div className="min-w-0">
                <p className="text-lg font-medium text-ink">{f.title}</p>
                <p className="mt-0.5 text-sm text-dim">
                  {f.company_name} · {f.employment_type} · <span className="num">{formatCtc(f.ctc_lpa)}</span>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <StatusTag tone={band.tone}>{band.label}</StatusTag>
                  {f.eligibility.eligible ? (
                    <StatusTag tone="good">Eligible</StatusTag>
                  ) : (
                    <StatusTag tone="bad">Not eligible</StatusTag>
                  )}
                </div>
                {!f.eligibility.eligible && <p className="mt-2 text-xs text-bad">{f.eligibility.reasons.join(" · ")}</p>}
              </div>
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="num text-4xl font-semibold tracking-tight text-ink">{score.toFixed(1)}</span>
                  <span className="num text-xs text-faint">ATS</span>
                </div>
                <div className="relative mt-2 h-1.5 bg-raised" role="meter" aria-label="ATS score" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}>
                  <div className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${score}%` }} />
                  <div className="absolute -inset-y-1 w-px bg-ink/60" style={{ left: `${SHORTLIST_LINE}%` }} />
                </div>
                <p className="mt-3 text-xs text-dim">
                  {f.missing_skills.length ? (
                    <>
                      Missing <span className="text-bad">{f.missing_skills.slice(0, 5).join(", ")}</span>
                      {f.missing_skills.length > 5 && <span className="num text-faint"> +{f.missing_skills.length - 5}</span>}
                    </>
                  ) : (
                    <span className="text-accent">No required skill missing</span>
                  )}
                </p>
              </div>
              <Button variant="ghost" onClick={() => onReport(f)} disabled={busy !== null}>
                {busy === f.opening_id ? "Building…" : <>Full report <Arrow /></>}
              </Button>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
