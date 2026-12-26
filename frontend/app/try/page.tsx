"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Info, Search } from "lucide-react";
import Panel from "@/components/mc/Panel";
import { Arrow, Button } from "@/components/mc/Button";
import { ApiError, guest, guestCheck, type GuestTarget, type LibraryCompany } from "@/lib/api";
import { searchCompanies } from "@/lib/ask";
import { RESULT_STORAGE_KEY, serializeReport } from "@/lib/report";
import { useApi } from "@/lib/useApi";
import { MAX_JD_CHARS, MIN_JD_CHARS } from "@/lib/validation";
import { cn } from "@/lib/utils";

type ResumeInput = { kind: "file"; file: File } | { kind: "text"; name: string; text: string } | null;

const field =
  "w-full border border-line-strong bg-bg p-3 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none";

/** Guest check: score a resume against a company role or a pasted JD, no account, no AI. */
export default function TryPage() {
  const router = useRouter();
  const library = useApi(guest.jobLibrary, "guest-library");
  const [resume, setResume] = useState<ResumeInput>(null);
  const [company, setCompany] = useState<LibraryCompany | null>(null);
  const [role, setRole] = useState<{ key: string; title: string } | null>(null);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"library" | "jd">("library");
  const [jd, setJd] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matches = useMemo(() => searchCompanies(library.data?.companies ?? [], query, 6), [library.data, query]);

  const loadSample = async () => {
    setError(null);
    try {
      const s = await guest.sampleResume();
      setResume({ kind: "text", name: "Sample resume (synthetic)", text: s.text });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load the sample resume.");
    }
  };

  const target: GuestTarget | null =
    mode === "jd"
      ? jd.trim().length >= MIN_JD_CHARS && jd.length <= MAX_JD_CHARS
        ? { jd_text: jd.trim() }
        : null
      : role
        ? { company: company?.name ?? null, role: role.key }
        : null;

  const check = async () => {
    if (!resume || !target) return;
    setBusy(true);
    setError(null);
    try {
      const result = await guestCheck(resume.kind === "file" ? resume.file : resume.text, target);
      const title =
        "jd_text" in target
          ? "Pasted job description"
          : `${role?.title}${company ? ` · ${company.name}` : ""} (sample JD)`;
      localStorage.setItem(
        RESULT_STORAGE_KEY,
        serializeReport({
          result,
          fileName: resume.kind === "file" ? resume.file.name : resume.name,
          analyzedAt: new Date().toISOString(),
          title,
        }),
      );
      router.push("/try/report");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <p className="label">
        Guest <span className="px-1.5 text-faint">/</span>
        <span className="text-accent">No account needed</span>
      </p>
      <h1 className="display mt-4 text-[clamp(2.75rem,6vw,5rem)]">Check your resume</h1>
      <p className="mt-4 max-w-2xl text-dim">
        Pick a company and role, or paste a job description. You get your score, matched and missing skills, ATS
        keywords and a resume health check. Your resume is not saved.
      </p>

      <div className="mt-10 grid gap-4 lg:grid-cols-2">
        <Panel index="01" title="Your resume">
          {resume ? (
            <div className="flex items-center justify-between gap-3 border border-line px-4 py-3">
              <span className="flex min-w-0 items-center gap-2 text-sm text-ink">
                <FileText aria-hidden className="h-4 w-4 shrink-0 text-accent" />
                <span className="truncate">{resume.kind === "file" ? resume.file.name : resume.name}</span>
              </span>
              <button type="button" onClick={() => setResume(null)} className="label hover:text-ink">
                Change
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex cursor-pointer flex-col items-center gap-2 border border-dashed border-line-strong px-4 py-8 text-center hover:border-accent">
                <span className="text-sm text-ink">Choose your resume PDF</span>
                <span className="text-xs text-faint">Up to 25 MB, 10 pages. Read for this check only.</span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setResume({ kind: "file", file: f });
                  }}
                />
              </label>
              <button type="button" onClick={() => void loadSample()} className="label w-full text-center hover:text-accent">
                No resume handy? Use a sample resume →
              </button>
            </div>
          )}
        </Panel>

        <Panel
          index="02"
          title="The job"
          aside={
            <div className="flex gap-1">
              {(["library", "jd"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  aria-pressed={mode === m}
                  className={cn("px-2 py-0.5 font-mono text-[10px] uppercase", mode === m ? "bg-accent text-accent-ink" : "text-dim")}
                >
                  {m === "library" ? "Company" : "Paste JD"}
                </button>
              ))}
            </div>
          }
        >
          {mode === "jd" ? (
            <textarea
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              rows={9}
              aria-label="Job description"
              placeholder="Paste the full job description. A real JD always gives the most accurate match."
              className={cn(field, "resize-y font-mono text-[12px]")}
            />
          ) : company ? (
            <div>
              <button type="button" onClick={() => { setCompany(null); setRole(null); }} className="label hover:text-ink">
                ← {company.name}
              </button>
              <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {company.roles.map((r) => (
                  <li key={r.key}>
                    <button
                      type="button"
                      onClick={() => setRole(r)}
                      aria-pressed={role?.key === r.key}
                      className={cn(
                        "w-full border px-3 py-2 text-left text-sm transition-colors",
                        role?.key === r.key ? "border-accent text-accent" : "border-line text-ink hover:border-dim",
                      )}
                    >
                      {r.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2 border border-line-strong px-3 focus-within:border-accent">
                <Search aria-hidden className="h-4 w-4 text-faint" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search companies"
                  placeholder="Search: Google, TCS, Goldman…"
                  className="h-10 flex-1 bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none"
                />
              </div>
              {library.loading ? (
                <p className="label mt-3">Loading companies…</p>
              ) : (
                <ul className="mt-2 divide-y divide-line">
                  {matches.map((c) => (
                    <li key={c.name}>
                      <button type="button" onClick={() => setCompany(c)} className="flex w-full justify-between py-2.5 text-left text-sm text-ink hover:text-accent">
                        {c.name}
                        <span className="label">{c.roles.length} roles</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {mode === "library" && (
            <p className="mt-4 flex gap-2 text-[11px] leading-relaxed text-faint">
              <Info aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Company roles use sample JDs written by HireIQ, not the official posting. Pasting the real JD always gives
              a more accurate match.
            </p>
          )}
        </Panel>
      </div>

      <div className="mt-4 flex flex-col items-end gap-3">
        {error && (
          <p role="alert" className="border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">
            {error}
          </p>
        )}
        <Button onClick={() => void check()} disabled={busy || !resume || !target} className="h-14 w-full sm:w-80">
          {busy ? "Checking…" : <>Check my resume <Arrow /></>}
        </Button>
        <p className="text-xs text-faint">
          Want SWOT, interview questions and AI advice?{" "}
          <Link href="/signup" className="text-accent hover:underline">
            Create a free account
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
