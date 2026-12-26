import Link from "next/link";
import Panel from "@/components/mc/Panel";
import { Arrow, ButtonLink } from "@/components/mc/Button";
import StatusTag from "@/components/mc/StatusTag";
import TryButtons from "@/components/mc/TryButtons";
import { SHORTLIST_LINE, SKILL_WEIGHT, TEXT_WEIGHT } from "@/lib/report";
import { cn } from "@/lib/utils";

interface Capability {
  text: string;
  live: boolean;
}

interface Mode {
  code: string;
  name: string;
  who: string;
  href: string | null;
  status: string;
  capabilities: Capability[];
}

// What each mode does. `live: false` items are planned and labelled as such:
// the landing page never advertises a feature that does not exist yet.
const MODES: Mode[] = [
  {
    code: "01",
    name: "Student",
    who: "Know where you stand before you apply.",
    href: "/student",
    status: "Live",
    capabilities: [
      { text: "Resume vs any job description", live: true },
      { text: "Matched and missing skills, SWOT, interview questions", live: true },
      { text: "Pick a visiting company and compare its roles", live: true },
      { text: "ATS keyword audit, resume health check, optimizer", live: true },
    ],
  },
  {
    code: "02",
    name: "Recruiter",
    who: "Find your shortlist in the batch in seconds.",
    href: "/recruiter",
    status: "Live",
    capabilities: [
      { text: "How many students are eligible for your role", live: true },
      { text: "Top-N candidates ranked by fit", live: true },
      { text: "Search a student, see their rank", live: true },
      { text: "Personalised interview questions per candidate", live: true },
    ],
  },
  {
    code: "03",
    name: "Coordinator",
    who: "Run the placement season from one place.",
    href: "/coordinator",
    status: "Live",
    capabilities: [
      { text: "Add visiting companies", live: true },
      { text: "Post roles with eligibility (branch, CGPA, batch)", live: true },
      { text: "Preview the skills each JD will be scored on", live: true },
      { text: "Create recruiter logins per company", live: true },
    ],
  },
];

const FLOW = [
  { step: "A", who: "Coordinator", what: "posts a company, its roles and JDs" },
  { step: "B", who: "Students", what: "check their fit and close skill gaps" },
  { step: "C", who: "Recruiter", what: "ranks the batch and prepares interviews" },
];

function ModeCard({ mode }: { mode: Mode }) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <span className="label">
          Mode <span className="text-accent">{mode.code}</span>
        </span>
        {mode.href ? (
          <StatusTag tone="good">{mode.status}</StatusTag>
        ) : (
          <span className="border border-line-strong px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.12em] text-dim">
            {mode.status}
          </span>
        )}
      </div>

      <h3 className="display mt-8 text-[clamp(2.75rem,4.4vw,4.25rem)]">{mode.name}</h3>
      <p className="mt-3 text-sm text-dim">{mode.who}</p>

      <ul className="mt-8 space-y-2.5 border-t border-line pt-5">
        {mode.capabilities.map((c) => (
          <li key={c.text} className="flex gap-3 text-sm">
            <span aria-hidden className={cn("num mt-0.5 shrink-0 text-xs", c.live ? "text-accent" : "text-faint")}>
              {c.live ? "[✓]" : "[ ]"}
            </span>
            <span className={c.live ? "text-ink" : "text-dim"}>
              {c.text}
              {!c.live && <span className="sr-only"> (coming soon)</span>}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-10">
        {mode.href ? (
          <span className="inline-flex items-center gap-3 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            Enter {mode.name.toLowerCase()} mode <Arrow />
          </span>
        ) : (
          <span className="font-mono text-xs uppercase tracking-[0.14em] text-faint">Needs sign-in · coming next</span>
        )}
      </div>
    </>
  );

  const frame = "group relative flex h-full flex-col border border-line bg-panel/85 p-6 sm:p-7";
  return mode.href ? (
    <Link href={mode.href} className={cn(frame, "transition-colors hover:border-accent hover:bg-raised")}>
      {body}
    </Link>
  ) : (
    <div className={frame} aria-disabled>
      {body}
    </div>
  );
}

export default function Home() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-24 sm:px-6">
      {/* Hero */}
      <section className="grid gap-10 border-b border-line py-16 lg:grid-cols-[1.35fr_1fr] lg:items-end lg:py-24">
        <div>
          <p className="label">
            <span className="text-accent">■</span> Campus placement console
          </p>
          <h1 className="display mt-6 text-[clamp(3.5rem,11vw,9.5rem)]">
            Placement
            <br />
            season, on
            <br />
            one screen
            <span aria-hidden className="ml-2 inline-block h-[0.72em] w-[0.42em] translate-y-[0.04em] animate-blink bg-accent" />
          </h1>
          <p className="mt-8 max-w-xl text-lg leading-relaxed text-dim">
            HireIQ matches resumes to job descriptions for the three people in a campus drive: the student
            applying, the recruiter shortlisting and the coordinator running it.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <ButtonLink href="/student">
              Analyze my resume <Arrow />
            </ButtonLink>
            <ButtonLink href="#scoring" variant="ghost">
              How scoring works
            </ButtonLink>
          </div>
          <TryButtons className="mt-8 border-t border-line pt-6" />
        </div>

        <div id="scoring" className="scroll-mt-20">
        <Panel index="SYS" title="Scoring model" aside="deterministic" bodyClassName="space-y-5">
          <p className="num text-[15px] leading-relaxed text-ink">
            ATS = <span className="text-accent">{SKILL_WEIGHT.toFixed(2)}</span> × skill match
            <br />
            <span className="invisible">ATS </span>+ <span className="text-accent">{TEXT_WEIGHT.toFixed(2)}</span> × text
            similarity
          </p>
          <dl className="divide-y divide-line border-y border-line text-sm">
            {[
              ["Skill match", "skills the JD asks for, found in your resume; must-haves count double"],
              ["Text similarity", "TF-IDF cosine between resume and JD"],
              ["Shortlist line", `score ≥ ${SHORTLIST_LINE}`],
              ["AI layer", "SWOT, advice and questions from an LLM; scores never depend on it"],
            ].map(([k, v]) => (
              <div key={k} className="grid grid-cols-[8.5rem_1fr] gap-3 py-2.5">
                <dt className="label pt-0.5">{k}</dt>
                <dd className="text-dim">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-faint">
            Same input, same score: the numbers come from code you can read, not from a model guess.
          </p>
        </Panel>
        </div>
      </section>

      {/* Modes */}
      <section className="py-16">
        <div className="mb-8 flex items-end justify-between gap-4">
          <h2 className="label">
            <span className="text-accent">02</span>
            <span className="px-1.5 text-faint">/</span>Choose your mode
          </h2>
          <span className="label hidden sm:block">3 roles · 1 platform</span>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {MODES.map((m) => (
            <ModeCard key={m.code} mode={m} />
          ))}
        </div>
      </section>

      {/* How the modes connect */}
      <section className="border-t border-line pt-16">
        <h2 className="label mb-8">
          <span className="text-accent">03</span>
          <span className="px-1.5 text-faint">/</span>How a drive flows
        </h2>
        <ol className="grid gap-px bg-line md:grid-cols-3">
          {FLOW.map((f, i) => (
            <li key={f.step} className="relative bg-bg p-6">
              <span className="num text-xs text-accent">STEP {f.step}</span>
              <p className="display mt-4 text-4xl">{f.who}</p>
              <p className="mt-2 text-sm text-dim">{f.what}</p>
              {i < FLOW.length - 1 && (
                <span aria-hidden className="num absolute right-5 top-6 hidden text-faint md:block">
                  ──→
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>
      <footer className="mt-20 flex flex-wrap items-center justify-between gap-4 border-t border-line py-6 font-mono text-[11px] uppercase tracking-[0.14em] text-faint">
        <span>HireIQ · student-built campus placement console</span>
        <span className="flex gap-6">
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          <a href="https://github.com/shanvii18/HireIQ" className="hover:text-ink">Source</a>
        </span>
      </footer>
    </main>
  );
}
