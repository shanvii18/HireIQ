import Meter from "@/components/mc/Meter";
import Panel from "@/components/mc/Panel";
import StatusTag from "@/components/mc/StatusTag";
import type { CategoryCoverage, DeepReport } from "@/lib/api";
import { categoryRows, checkTone } from "@/lib/report";
import { cn } from "@/lib/utils";

/**
 * One cell per required skill: filled = on the resume, outlined = missing.
 * A unit chart reads as "3 of 5" at a glance and needs no axis; the numbers
 * next to it carry the exact count, so colour is never the only signal.
 */
function UnitRow({ row }: { row: CategoryCoverage }) {
  const missing = row.required - row.matched;
  return (
    <li className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-4 py-2.5">
      <span className="truncate text-sm text-ink">{row.category}</span>
      <span className="flex flex-wrap gap-0.5" aria-hidden>
        {Array.from({ length: row.required }, (_, i) => (
          <span key={i} className={cn("h-3.5 w-5", i < row.matched ? "bg-accent" : "border border-bad/70 bg-bad/10")} />
        ))}
      </span>
      <span className="num text-right text-xs">
        <span className="text-ink">{row.matched}</span>
        <span className="text-faint">/{row.required}</span>
        {missing > 0 && <span className="ml-2 text-bad">−{missing}</span>}
      </span>
    </li>
  );
}

export function CategoryPanel({ report, index }: { report: DeepReport; index: string }) {
  const { asked, extra } = categoryRows(report.categories);
  return (
    <Panel index={index} title="Skills by category" aside={<span className="num">{asked.length} asked</span>}>
      {asked.length ? (
        <>
          <ul className="divide-y divide-line border-y border-line" aria-label="Required skills per category, matched over required">
            {asked.map((row) => (
              <UnitRow key={row.category} row={row} />
            ))}
          </ul>
          <p className="mt-3 flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.12em] text-faint">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-3.5 bg-accent" /> on resume
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-3.5 border border-bad/70 bg-bad/10" /> missing
            </span>
          </p>
        </>
      ) : (
        <p className="text-sm text-dim">The JD named no skills HireIQ can group.</p>
      )}
      {extra.length > 0 && (
        <div className="mt-6 border-t border-line pt-4">
          <p className="label mb-2">Beyond the JD</p>
          <p className="text-sm text-dim">
            {extra.map((c, i) => (
              <span key={c.category}>
                {i > 0 && <span className="text-faint"> · </span>}
                <span className="text-ink">{c.category}</span> <span className="num text-faint">{c.on_resume}</span>
              </span>
            ))}
          </p>
        </div>
      )}
    </Panel>
  );
}

export function KeywordPanel({ report, index }: { report: DeepReport; index: string }) {
  const { present, missing, coverage } = report.keywords;
  return (
    <Panel index={index} title="ATS keywords" aside={<span className="num">{present.length}/{present.length + missing.length} found</span>}>
      <Meter label="Keyword coverage" hint="top JD terms" value={coverage} />
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        {(
          [
            ["Present", present, "good"],
            ["Absent", missing, "bad"],
          ] as const
        ).map(([title, words, tone]) => (
          <div key={title}>
            <div className="mb-3 flex items-center justify-between">
              <StatusTag tone={tone}>{title}</StatusTag>
              <span className="num text-xs text-dim">{words.length}</span>
            </div>
            {words.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {words.map((w) => (
                  <li
                    key={w}
                    className={cn(
                      "border px-2 py-0.5 font-mono text-[11px]",
                      tone === "good" ? "border-line-strong text-ink" : "border-dashed border-bad/50 text-dim",
                    )}
                  >
                    {w}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-dim">{tone === "good" ? "None of the top terms appear." : "Every top term appears."}</p>
            )}
          </div>
        ))}
      </div>
      <p className="mt-6 text-xs text-faint">
        The most repeated words and two-word phrases in the JD, minus filler. Use the absent ones only where they are true
        for you.
      </p>
    </Panel>
  );
}

export function HealthPanel({ report, index }: { report: DeepReport; index: string }) {
  const h = report.health;
  const stats = [
    ["Words", h.word_count],
    ["Pages", h.page_count ?? "–"],
    ["Bullets", h.bullet_count],
    ["With numbers", h.quantified_bullets],
    ["Action verb first", h.action_verb_bullets],
  ] as const;
  return (
    <Panel index={index} title="Resume health" aside={<span className="num">{h.score}/100</span>} flush>
      <div className="grid lg:grid-cols-[18rem_1fr]">
        <div className="border-b border-line p-5 sm:p-6 lg:border-b-0 lg:border-r">
          <Meter label="Health score" hint="warn = half" value={h.score} ticks size="lg" />
          <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3">
            {stats.map(([label, value]) => (
              <div key={label}>
                <dt className="label">{label}</dt>
                <dd className="num mt-0.5 text-xl text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          {h.sections_missing.length > 0 && (
            <p className="mt-5 text-xs text-dim">
              No <span className="text-warn">{h.sections_missing.join(", ")}</span> section found.
            </p>
          )}
        </div>
        <ul className="divide-y divide-line">
          {h.checks.map((c) => (
            <li key={c.id} className="grid gap-2 px-5 py-3.5 sm:grid-cols-[7rem_1fr] sm:px-6">
              <span>
                <StatusTag tone={checkTone(c.status)}>{c.status}</StatusTag>
              </span>
              <div>
                <p className="text-sm text-ink">{c.label}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-dim">{c.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className="border-t border-line px-5 py-3 text-xs text-faint sm:px-6">
        Rule-based checks, no AI. They look at structure, not at how good your projects are.
      </p>
    </Panel>
  );
}
