"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Panel from "@/components/mc/Panel";
import { Button } from "@/components/mc/Button";
import { ApiError, request } from "@/lib/api";
import { clearSession } from "@/lib/session";
import { useSession } from "@/lib/useSession";

// Every statement here describes what the code does; keep it in sync with
// backend/routes/*.py and docs/DECISIONS.md when behaviour changes.
const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: "What is stored",
    items: [
      "Your account: name, email, branch, graduating year, CGPA and (optional) roll number. Your password is stored only as an Argon2id hash.",
      "Your resume's text, the skills found in it and its health score. The original PDF is kept only if the deployment has private file storage switched on; your Student page says which.",
      "A log of each AI analysis you run: its type, score and time. No resume or JD text.",
      "Reports and mock-interview transcripts stay in your browser. The interview history is sent with each message and not saved on the server.",
      "Guest checks (no account): the resume is read for that one check and not saved. Only a counter goes up.",
      "Visitor count: your browser gets a random id, kept in its local storage, used only to count unique visitors, guest checks and demo visits. No name, email, IP address or resume is stored with it. Clearing site data resets it.",
    ],
  },
  {
    title: "Who can see it",
    items: [
      "Recruiters see your name, branch, CGPA, roll number, scores and resume only for their company's roles you are eligible for. Students who are not eligible are counted, never listed.",
      "Placement coordinators can see all students and roles, as the people who run the placement season.",
      "Other students never see your data.",
    ],
  },
  {
    title: "Services that process it",
    items: [
      "MongoDB Atlas stores the database. If file storage is on, PDFs go to a private bucket; recruiters get a link that expires after 5 minutes.",
      "AI features send your resume text and the job description to an LLM provider (Groq, with Google Gemini as a fallback) to write the SWOT, advice, questions, rewrites and interview replies. Scores never use AI.",
    ],
  },
  {
    title: "Your controls",
    items: [
      "Delete your saved resume any time from your Student page; recruiters then no longer see it.",
      "Delete your whole account below: profile, resume text, stored PDF and analysis log are removed.",
    ],
  },
];

export default function PrivacyPage() {
  const session = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deleteAccount = async () => {
    if (!window.confirm("Delete your HireIQ account and everything stored about you? This cannot be undone.")) return;
    setBusy(true);
    setError(null);
    try {
      await request<void>("/auth/me", { method: "DELETE" });
      clearSession();
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete the account.");
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <p className="label">Privacy</p>
      <h1 className="display mt-4 text-[clamp(2.75rem,6vw,5rem)]">Your data, plainly</h1>
      <p className="mt-5 max-w-2xl text-sm leading-relaxed text-dim">
        HireIQ is a student-built project for campus placements, not a commercial service or an official college system. This page
        lists exactly what it keeps and who can see it.
      </p>

      <div className="mt-10 space-y-4">
        {SECTIONS.map((s, i) => (
          <Panel key={s.title} index={String(i + 1).padStart(2, "0")} title={s.title}>
            <ul className="space-y-3">
              {s.items.map((item) => (
                <li key={item} className="flex gap-3 text-sm leading-relaxed text-dim">
                  <span aria-hidden className="text-accent">→</span>
                  {item}
                </li>
              ))}
            </ul>
          </Panel>
        ))}

        {session?.user.role === "student" && (
          <Panel index="05" title="Delete my account" aside="permanent">
            <p className="text-sm text-dim">Signed in as {session.user.email}.</p>
            {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
            <Button variant="ghost" onClick={deleteAccount} disabled={busy} className="mt-4 border-bad/60 text-bad hover:border-bad hover:bg-bad/10 hover:text-bad">
              {busy ? "Deleting…" : "Delete account and data"}
            </Button>
          </Panel>
        )}
      </div>
    </main>
  );
}
