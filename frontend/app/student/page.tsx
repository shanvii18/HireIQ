"use client";

import Link from "next/link";
import ResumeCard from "@/components/student/ResumeCard";
import { Arrow } from "@/components/mc/Button";
import { ApiError, student, type ResumeMeta } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/utils";

const OPTIONS = [
  {
    code: "A",
    title: "Against a job description",
    body: "Paste any JD. Get your score with its arithmetic, matched and missing skills, ATS keywords, a resume health check, SWOT and interview questions.",
    input: "Pasted JD",
    href: "/student/analyze",
  },
  {
    code: "B",
    title: "By company and role",
    body: "Pick a company visiting campus, tick one or more of its roles, and see where you fit best, including whether you are eligible.",
    input: "Campus openings",
    href: "/student/companies",
  },
  {
    code: "C",
    title: "Ask about any company",
    body: "Ask in your own words: \"Is my resume good for Google SDE-1?\" Search 50+ well-known companies and their roles, or paste a real JD for the most accurate match.",
    input: "Chat",
    href: "/student/ask",
  },
] as const;

/** null = no resume yet (404), undefined = still loading. */
async function loadResume(): Promise<ResumeMeta | null> {
  try {
    return await student.resume();
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export default function StudentPage() {
  const resume = useApi(loadResume, "resume");
  const hasResume = Boolean(resume.data);

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <p className="label">
        Mode <span className="text-accent">01</span>
        <span className="px-1.5 text-faint">/</span>Student
      </p>
      <h1 className="display mt-4 text-[clamp(3rem,8vw,6.5rem)]">
        What are you
        <br />
        matching against?
      </h1>

      <div className="mt-12">
        {resume.loading ? (
          <p className="label">Loading your resume…</p>
        ) : resume.error ? (
          <p role="alert" className="text-sm text-bad">{resume.error}</p>
        ) : (
          <ResumeCard resume={resume.data ?? null} onChange={resume.reload} />
        )}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {OPTIONS.map((o) => {
          const content = (
            <>
              <span className="display text-8xl text-line-strong transition-colors group-hover:text-accent">{o.code}</span>
              <h2 className="mt-8 text-2xl font-semibold tracking-tight">{o.title}</h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-dim">{o.body}</p>
              <div className="mt-auto flex items-center justify-between border-t border-line pt-5">
                <span className="label">Resume on file + {o.input}</span>
                {hasResume ? (
                  <span className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-accent">
                    Start <Arrow />
                  </span>
                ) : (
                  <span className="font-mono text-xs uppercase tracking-[0.14em] text-faint">Save a resume first</span>
                )}
              </div>
            </>
          );
          const frame = "group flex min-h-80 flex-col border border-line bg-panel/85 p-7";
          return hasResume ? (
            <Link key={o.code} href={o.href} className={cn(frame, "transition-colors hover:border-accent hover:bg-raised")}>
              {content}
            </Link>
          ) : (
            <div key={o.code} className={cn(frame, "opacity-60")} aria-disabled>
              {content}
            </div>
          );
        })}
      </div>
    </main>
  );
}
