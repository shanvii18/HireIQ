"use client";

import { useState } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import Dropzone from "@/components/mc/Dropzone";
import { Arrow, Button } from "@/components/mc/Button";
import { FormError } from "@/components/mc/Field";
import Meter from "@/components/mc/Meter";
import Panel from "@/components/mc/Panel";
import { ApiError, student, type ResumeMeta } from "@/lib/api";
import { validateAnalysisInput } from "@/lib/validation";

const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** The student's resume on file: upload, replace, delete, and a quick readout. */
export default function ResumeCard({ resume, onChange }: { resume: ResumeMeta | null; onChange: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setFile(null);
      setReplacing(false);
      onChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    // Reuse the upload checks; the JD argument is irrelevant here, so pass a valid dummy.
    const problem = validateAnalysisInput(file, "x".repeat(20));
    if (problem || !file) return setError(problem);
    void act(() => student.uploadResume(file));
  };

  const showUpload = !resume || replacing;

  return (
    <Panel
      index="00"
      title="Your resume on file"
      aside={
        resume && !replacing ? (
          <span className="flex items-center gap-4">
            <button type="button" onClick={() => setReplacing(true)} className="text-ink hover:text-accent">
              Replace
            </button>
            <button
              type="button"
              onClick={() => window.confirm("Delete your saved resume? Recruiters will no longer see it.") && act(student.deleteResume)}
              className="flex items-center gap-1 text-dim hover:text-bad"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          </span>
        ) : resume ? (
          <button type="button" onClick={() => setReplacing(false)} className="text-dim hover:text-ink">
            Cancel
          </button>
        ) : (
          "empty"
        )
      }
    >
      {showUpload ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_18rem] lg:items-end">
          <Dropzone
            file={file}
            onFile={(f) => {
              setFile(f);
              if (f) setError(null);
            }}
            onError={setError}
            disabled={busy}
          />
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-dim">
              Save one resume and reuse it for every comparison. Recruiters see it only for roles you are eligible for, and you
              can delete it any time. Details on the <Link href="/privacy" className="text-ink underline decoration-faint underline-offset-2 hover:text-accent">privacy page</Link>.
            </p>
            <FormError>{error}</FormError>
            <Button onClick={save} disabled={busy || !file} className="w-full">
              {busy ? "Reading PDF…" : <>Save resume <Arrow /></>}
            </Button>
          </div>
        </div>
      ) : (
        resume && (
          <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
            <div>
              <p className="truncate text-lg text-ink">{resume.file_name}</p>
              <p className="num mt-1 text-xs text-dim">
                {resume.page_count} page{resume.page_count === 1 ? "" : "s"} · {resume.word_count} words · saved{" "}
                {dateFormat.format(new Date(resume.uploaded_at))}
              </p>
              <p className="mt-1 text-xs text-faint">
                {resume.pdf_stored ? "Text and original PDF stored (private)." : "Only the text is stored, not the PDF."}
              </p>
              <div className="mt-6">
                <Meter label="Resume health" hint="structure checks" value={resume.health_score} ticks />
              </div>
              <FormError>{error}</FormError>
            </div>
            <div>
              <p className="label mb-3">
                Skills detected <span className="num text-ink">· {resume.skills.length}</span>
              </p>
              {resume.skills.length ? (
                <ul className="flex flex-wrap gap-1.5">
                  {resume.skills.map((s) => (
                    <li key={s} className="border border-line-strong px-2 py-0.5 font-mono text-[11px] text-ink">
                      {s}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-warn">No known skills found. Add a clear Skills section.</p>
              )}
            </div>
          </div>
        )
      )}
    </Panel>
  );
}
