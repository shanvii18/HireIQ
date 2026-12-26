"use client";

import { useState } from "react";
import Panel from "@/components/mc/Panel";
import Meter from "@/components/mc/Meter";
import SegmentBar from "@/components/mc/SegmentBar";
import StatusTag from "@/components/mc/StatusTag";
import { Arrow, ButtonLink } from "@/components/mc/Button";
import { CategoryPanel, HealthPanel, KeywordPanel } from "@/components/student/DeepSections";
import { Lock } from "lucide-react";
import { AI_LOCKED, type AnalyzeResponse } from "@/lib/api";
import {
  clampScore,
  filterQuestions,
  questionCounts,
  scoreBand,
  scoreBreakdown,
  SHORTLIST_LINE,
  SKILL_WEIGHT,
  skillCoverage,
  TEXT_WEIGHT,
  type QuestionFilter,
  type StoredReport,
} from "@/lib/report";
import { useStoredReport } from "@/lib/useStoredReport";
import { cn } from "@/lib/utils";

const FILTERS: QuestionFilter[] = ["All", "Technical", "Project-based", "Skill-gap", "General"];

const SWOT = [
  { key: "strengths", letter: "S", label: "Strengths" },
  { key: "weaknesses", letter: "W", label: "Weaknesses" },
  { key: "opportunities", letter: "O", label: "Opportunities" },
  { key: "threats", letter: "T", label: "Threats" },
] as const;

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Asia/Kolkata",
});

export default function ResultPage() {
  const report = useStoredReport();

  if (report === undefined) {
    return <p className="label mx-auto max-w-7xl px-6 py-16">Loading report…</p>;
  }
  if (report === null) {
    return (
      <main className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 py-24 sm:px-6">
        <p className="label">No report</p>
        <h1 className="display text-6xl">Nothing analysed yet</h1>
        <ButtonLink href="/student">
          Start an analysis <Arrow />
        </ButtonLink>
      </main>
    );
  }
  return <Report report={report} />;
}

function Report({ report }: { report: StoredReport }) {
  const data = report.result;
  const band = scoreBand(data.ats_score);
  const parts = scoreBreakdown(data);
  const coverage = skillCoverage(data);
  const aiDown = data.llm_used === "none";
  // Guest and demo checks skip the AI on purpose: blur those sections and ask to sign in.
  const locked = data.llm_used === AI_LOCKED;

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="label truncate">
            Report <span className="px-1.5 text-faint">/</span>
            <span className="text-ink normal-case tracking-normal">{report.fileName}</span>
            <span className="px-1.5 text-faint">/</span>
            <span className="num">{dateFormat.format(new Date(report.analyzedAt))} IST</span>
          </p>
          <ReportTitle title={report.title ?? "Analysis report"} />
        </div>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={locked ? "/try" : "/student"} variant="ghost">
            {locked ? "New check" : "New analysis"}
          </ButtonLink>
          {locked && (
            <ButtonLink href="/signup">
              Get the full analysis <Arrow />
            </ButtonLink>
          )}
          {report.target && !locked && (
            <>
              <ButtonLink href="/student/interview" variant="ghost">
                Mock interview
              </ButtonLink>
              <ButtonLink href="/student/optimize">
                Optimize my resume <Arrow />
              </ButtonLink>
            </>
          )}
        </div>
      </div>

      {aiDown && (
        <p role="status" className="mt-6 border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">
          The AI layer was unavailable, so SWOT, advice and questions are placeholders. The scores below do not use AI
          and are complete.
        </p>
      )}

      {/* Row 1: the headline number and how it was computed */}
      <div className="mt-10 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Panel index="01" title="ATS score" aside={<StatusTag tone={band.tone}>{band.label}</StatusTag>}>
          <div className="flex items-end gap-3">
            <span className="num text-[clamp(5.5rem,14vw,10rem)] font-semibold leading-[0.8] tracking-tighter text-ink">
              {Math.trunc(clampScore(data.ats_score))}
              <span className="text-[0.4em] text-dim">.{clampScore(data.ats_score).toFixed(1).split(".")[1]}</span>
            </span>
            <span className="num mb-2 text-xl text-faint">/100</span>
          </div>
          <p className="mt-5 text-sm text-dim">{band.note}</p>
          <div className="mt-8">
            <Meter
              label="Score on 0-100"
              value={data.ats_score}
              marker={{ at: SHORTLIST_LINE, label: `shortlist ${SHORTLIST_LINE}` }}
              ticks
              size="lg"
            />
          </div>
        </Panel>

        <Panel index="02" title="How it was built" aside="no AI involved">
          <div className="space-y-6">
            <Meter label="Skill match" hint={`× ${SKILL_WEIGHT}`} value={data.skill_match_percent} />
            <Meter label="Text similarity" hint={`× ${TEXT_WEIGHT}`} value={data.cosine_score} />
          </div>
          <div className="num mt-8 border-t border-line pt-5 text-sm">
            {parts.usesSkills ? (
              <table className="w-full">
                <tbody className="[&_td]:py-1">
                  <tr>
                    <td className="text-dim">{SKILL_WEIGHT} × {data.skill_match_percent.toFixed(1)}</td>
                    <td className="text-right text-ink">{parts.skillPart.toFixed(1)}</td>
                  </tr>
                  <tr>
                    <td className="text-dim">{TEXT_WEIGHT} × {data.cosine_score.toFixed(1)}</td>
                    <td className="text-right text-ink">+ {parts.textPart.toFixed(1)}</td>
                  </tr>
                  <tr className="border-t border-line-strong">
                    <td className="pt-2 text-ink">ATS score</td>
                    <td className="pt-2 text-right text-accent">= {parts.total.toFixed(1)}</td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p className="font-sans text-dim">
                The job description named no skills HireIQ recognises, so the score is text similarity alone (
                <span className="num text-ink">{parts.total.toFixed(1)}</span>).
              </p>
            )}
          </div>
        </Panel>
      </div>

      {/* Row 2: skills */}
      <Panel
        index="03"
        title="Skill coverage"
        aside={<span className="num">{coverage.matched}/{coverage.total} found</span>}
        className="mt-4"
      >
        <SegmentBar
          segments={[
            { label: "Matched", value: coverage.matched, fill: "bg-accent", ink: "text-accent-ink" },
            { label: "Missing", value: coverage.missing, fill: "bg-bad", ink: "text-accent-ink" },
          ]}
        />
        <div className="mt-8 grid gap-8 md:grid-cols-2">
          <SkillList
            title="Matched"
            skills={data.matched_skills}
            evidence={data.inferred_skills}
            tone="good"
            empty="None of the JD's skills were found."
          />
          <SkillList title="Missing" skills={data.missing_skills} tone="bad" empty="Nothing missing. Every skill the JD names is on your resume." />
        </div>
        <EvidenceTip evidence={data.inferred_skills} />
        <p className="mt-6 text-xs text-faint">
          Coverage counts skills. Skill match ({data.skill_match_percent.toFixed(1)}) weighs them: skills on a
          must-have line count double, so the two can differ.
        </p>
      </Panel>

      {data.report && (
        <>
          {/* Row 3: deterministic deep report */}
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <CategoryPanel report={data.report} index="04" />
            <KeywordPanel report={data.report} index="05" />
          </div>
          <div className="mt-4">
            <HealthPanel report={data.report} index="06" />
          </div>
        </>
      )}

      {locked ? (
        <LockedAi />
      ) : (
        <>
      {/* Row 4: SWOT */}
      <Panel index="07" title="SWOT" aside={`AI · ${data.llm_used}`} className="mt-4" flush>
        <div className="grid gap-px bg-line sm:grid-cols-2">
          {SWOT.map(({ key, letter, label }) => (
            <SwotCell key={key} letter={letter} label={label} items={data[key]} />
          ))}
        </div>
      </Panel>

      {/* Row 5: questions + advice */}
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Questions data={data} />
        <Panel index="09" title="Summary & advice" aside={`AI · ${data.llm_used}`}>
          {data.summary && <p className="text-[15px] leading-relaxed text-ink">{data.summary}</p>}
          <div className={cn(data.summary && "mt-6 border-t border-line pt-5")}>
            <p className="label mb-2">Next move</p>
            <p className="text-sm leading-relaxed text-dim">{data.advice || "No advice returned."}</p>
          </div>
        </Panel>
      </div>
        </>
      )}
    </main>
  );
}

/** The AI sections, blurred: placeholder shapes only, never real or invented text. */
function LockedAi() {
  return (
    <Panel index="07" title="Deeper analysis" aside="AI · sign in" className="mt-4" flush>
      <div className="relative">
        <div aria-hidden className="grid select-none gap-px bg-line blur-[6px] sm:grid-cols-3">
          {["SWOT analysis", "Interview questions", "Advice for this role"].map((t) => (
            <div key={t} className="space-y-3 bg-panel p-6">
              <p className="label">{t}</p>
              {[92, 78, 85, 64, 88].map((w, i) => (
                <div key={i} className="h-2.5 bg-line-strong" style={{ width: `${w}%` }} />
              ))}
            </div>
          ))}
        </div>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-bg/40 p-6 text-center">
          <Lock aria-hidden className="h-6 w-6 text-accent" />
          <p className="max-w-md text-sm text-ink">
            For a deeper analysis (SWOT, interview questions for this role and personal advice), please sign in.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <ButtonLink href="/login">Sign in</ButtonLink>
            <ButtonLink href="/signup" variant="ghost">
              Create a free account
            </ButtonLink>
          </div>
        </div>
      </div>
    </Panel>
  );
}

/** "Role · Company": the role is the headline, the company sits under it. */
function ReportTitle({ title }: { title: string }) {
  const [role, ...rest] = title.split(" · ");
  return (
    <>
      <h1 className="display mt-4 max-w-4xl text-[clamp(2.5rem,5.5vw,4.75rem)]">{role}</h1>
      {rest.length > 0 && <p className="mt-3 text-xl text-dim">{rest.join(" · ")}</p>}
    </>
  );
}

/** Skills credited from tools: say so, and suggest writing the phrase for literal ATS filters. */
function EvidenceTip({ evidence }: { evidence?: Record<string, string[]> }) {
  const shown = Object.keys(evidence ?? {});
  if (!shown.length) return null;
  return (
    <p className="mt-6 border-l-2 border-accent pl-4 text-sm leading-relaxed text-dim">
      <span className="text-ink">{shown.join(", ")}</span> {shown.length === 1 ? "was" : "were"} credited from the tools and
      projects on your resume, not from the exact words. Many company ATS filters match exact words, so also write{" "}
      {shown.length === 1 ? "this phrase" : "these phrases"} on your resume where true.
    </p>
  );
}

function SkillList({
  title,
  skills,
  tone,
  empty,
  evidence,
}: {
  title: string;
  skills: string[];
  tone: "good" | "bad";
  empty: string;
  evidence?: Record<string, string[]>;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <StatusTag tone={tone}>{title}</StatusTag>
        <span className="num text-xs text-dim">{skills.length}</span>
      </div>
      {skills.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {skills.map((s, i) => (
            <li key={s} className="flex items-baseline gap-4 py-2 text-sm">
              <span className="num w-6 shrink-0 text-xs text-faint">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0">
                <span className="text-ink">{s}</span>
                {evidence?.[s] && (
                  <span className="mt-0.5 block font-mono text-[11px] text-dim">shown by {evidence[s].join(", ")}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-dim">{empty}</p>
      )}
    </div>
  );
}

function SwotCell({ letter, label, items }: { letter: string; label: string; items: string[] }) {
  return (
    <div className="bg-panel p-5 sm:p-6">
      <div className="flex items-baseline gap-3">
        <span aria-hidden className="display text-5xl text-line-strong">{letter}</span>
        <h3 className="label text-ink">{label}</h3>
      </div>
      {items.length ? (
        <ul className="mt-4 space-y-2">
          {items.map((item, i) => (
            <li key={i} className="flex gap-3 text-sm leading-relaxed text-dim">
              <span aria-hidden className="text-faint">—</span>
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-faint">Nothing returned.</p>
      )}
    </div>
  );
}

function Questions({ data }: { data: AnalyzeResponse }) {
  const [filter, setFilter] = useState<QuestionFilter>("All");
  const counts = questionCounts(data.questions);
  const shown = filterQuestions(data.questions, filter);
  const tabs = FILTERS.filter((f) => f === "All" || counts[f] > 0);

  return (
    <Panel index="08" title="Interview questions" aside={<span className="num">{data.questions.length} total</span>}>
      <div role="tablist" aria-label="Question type" className="flex flex-wrap gap-1.5">
        {tabs.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "border px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors",
              filter === f ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-dim hover:text-ink",
            )}
          >
            {f} <span className="num opacity-70">{counts[f]}</span>
          </button>
        ))}
      </div>
      {shown.length ? (
        <ol className="mt-5 divide-y divide-line border-y border-line">
          {shown.map((q, i) => (
            <li key={`${q.type}-${i}`} className="grid grid-cols-[2.5rem_1fr] gap-2 py-3.5">
              <span className="num pt-0.5 text-xs text-accent">Q{String(i + 1).padStart(2, "0")}</span>
              <div>
                <p className="text-sm leading-relaxed text-ink">{q.question}</p>
                <p className="label mt-1.5">
                  {q.type}
                  {q.level && <span className="text-faint"> · {q.level}</span>}
                </p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-5 text-sm text-dim">No questions returned.</p>
      )}
    </Panel>
  );
}
