import Link from "next/link";
import { Arrow } from "@/components/mc/Button";
import { cn } from "@/lib/utils";

const OPTIONS = [
  {
    code: "A",
    title: "Against a job description",
    body: "Upload your resume, paste any JD. Get your score, matched and missing skills, a SWOT and interview questions.",
    input: "PDF resume + JD text",
    href: "/student/analyze",
  },
  {
    code: "B",
    title: "By company and role",
    body: "Pick a company visiting campus, choose one or more of its roles, upload once and compare across all of them.",
    input: "PDF resume + company roles",
    href: null,
  },
] as const;

export default function StudentPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <p className="label">
        Mode <span className="text-accent">01</span>
        <span className="px-1.5 text-faint">/</span>Student
      </p>
      <h1 className="display mt-5 text-[clamp(3rem,8vw,6.5rem)]">What are you
        <br />
        matching against?
      </h1>

      <div className="mt-14 grid gap-4 md:grid-cols-2">
        {OPTIONS.map((o) => {
          const content = (
            <>
              <div className="flex items-start justify-between">
                <span className="display text-8xl text-line-strong transition-colors group-hover:text-accent">{o.code}</span>
                {!o.href && (
                  <span className="border border-line-strong px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.12em] text-dim">
                    Needs coordinator data
                  </span>
                )}
              </div>
              <h2 className="mt-8 text-2xl font-semibold tracking-tight">{o.title}</h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-dim">{o.body}</p>
              <div className="mt-auto flex items-center justify-between border-t border-line pt-5">
                <span className="label">{o.input}</span>
                {o.href ? (
                  <span className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-accent">
                    Start <Arrow />
                  </span>
                ) : (
                  <span className="font-mono text-xs uppercase tracking-[0.14em] text-faint">Coming soon</span>
                )}
              </div>
            </>
          );
          const frame = "group flex min-h-80 flex-col border border-line bg-panel/85 p-7";
          return o.href ? (
            <Link key={o.code} href={o.href} className={cn(frame, "transition-colors hover:border-accent hover:bg-raised")}>
              {content}
            </Link>
          ) : (
            <div key={o.code} className={cn(frame, "opacity-70")} aria-disabled>
              {content}
            </div>
          );
        })}
      </div>

      <p className="mt-6 text-sm text-faint">
        Option B opens once placement coordinators can add companies and their roles.
      </p>
    </main>
  );
}
