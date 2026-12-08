"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Panel from "@/components/mc/Panel";
import Dropzone from "@/components/mc/Dropzone";
import { Arrow, Button } from "@/components/mc/Button";
import { analyzeResume, ApiError } from "@/lib/api";
import { RESULT_STORAGE_KEY, serializeReport } from "@/lib/report";
import { MAX_JD_CHARS, validateAnalysisInput } from "@/lib/validation";
import { cn } from "@/lib/utils";

// What the server does while we wait. Shown as a list, not as fake progress:
// the browser cannot see which step the server is on.
const PIPELINE = [
  "Read text from the PDF",
  "Extract the skills the JD asks for",
  "Score skill match + text similarity",
  "Ask the LLM for SWOT, advice, questions",
];

/** Seconds since `running` became true. */
function useElapsed(running: boolean): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 250);
    return () => {
      clearInterval(id);
      setSeconds(0);
    };
  }, [running]);
  return seconds;
}

export default function ManualAnalysisPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [jd, setJd] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const elapsed = useElapsed(loading);

  const handleAnalyze = async () => {
    const problem = validateAnalysisInput(file, jd);
    if (problem || !file) {
      setError(problem);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const result = await analyzeResume(file, jd.trim());
      localStorage.setItem(
        RESULT_STORAGE_KEY,
        serializeReport({ result, fileName: file.name, analyzedAt: new Date().toISOString() }),
      );
      router.push("/student/report");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  const jdChars = jd.trim().length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <p className="label">
        Student <span className="px-1.5 text-faint">/</span>
        <span className="text-accent">A</span> Against a job description
      </p>
      <h1 className="display mt-4 text-[clamp(2.75rem,6vw,5rem)]">Run an analysis</h1>

      <div className="mt-10 grid gap-4 lg:grid-cols-2">
        <Panel index="01" title="Resume" aside={file ? "loaded" : "empty"}>
          <Dropzone
            file={file}
            disabled={loading}
            onFile={(f) => {
              setFile(f);
              setError(null);
            }}
          />
        </Panel>

        <Panel
          index="02"
          title="Job description"
          aside={
            <span className={cn("num", jdChars > MAX_JD_CHARS && "text-bad")}>
              {jdChars.toLocaleString("en-US")} chars
            </span>
          }
        >
          <label htmlFor="jd" className="sr-only">
            Job description
          </label>
          <textarea
            id="jd"
            value={jd}
            disabled={loading}
            onChange={(e) => setJd(e.target.value)}
            placeholder={"Paste the full JD here.\n\nTip: keep the 'Requirements' and 'Nice to have' sections. Lines that say must / required count double."}
            className="min-h-56 w-full resize-y border border-line bg-bg p-4 font-mono text-[13px] leading-relaxed text-ink placeholder:text-faint focus:border-accent focus:outline-none disabled:opacity-60"
          />
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-stretch">
        <Panel index="03" title={loading ? "Running" : "Pipeline"} aside={loading ? <span className="num text-ink">{elapsed}s</span> : `${PIPELINE.length} steps`}>
          <ol className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {PIPELINE.map((step, i) => (
              <li key={step} className="flex gap-3 text-sm text-dim">
                <span className="num text-faint">{String(i + 1).padStart(2, "0")}</span>
                {step}
              </li>
            ))}
          </ol>
          {loading && (
            <div aria-hidden className="relative mt-5 h-px overflow-hidden bg-line">
              <div className="absolute inset-y-0 w-1/4 animate-scan bg-accent" />
            </div>
          )}
        </Panel>

        <div className="flex flex-col justify-end gap-3 lg:w-80">
          {error && (
            <p role="alert" className="border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">
              {error}
            </p>
          )}
          <Button onClick={handleAnalyze} disabled={loading} className="h-14 w-full text-sm">
            {loading ? "Analyzing…" : <>Run analysis <Arrow /></>}
          </Button>
          <p className="text-xs text-faint">Includes two LLM calls (run in parallel), so allow a few seconds. Your resume is processed in memory and not stored.</p>
        </div>
      </div>
    </main>
  );
}
