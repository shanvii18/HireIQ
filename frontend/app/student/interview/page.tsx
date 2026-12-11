"use client";

import { useEffect, useRef, useState } from "react";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import Panel from "@/components/mc/Panel";
import StatusTag from "@/components/mc/StatusTag";
import VoiceInterview from "@/components/student/VoiceInterview";
import { Arrow, Button, ButtonLink } from "@/components/mc/Button";
import { ApiError, student, type ReportTarget } from "@/lib/api";
import {
  applyReply,
  guardStats,
  historyOf,
  MAX_MESSAGE_CHARS,
  reasonText,
  type Entry,
} from "@/lib/chat";
import { useStoredReport } from "@/lib/useStoredReport";
import { cn } from "@/lib/utils";

const LAYERS = [
  [
    "Input screen",
    "Every message, including the history your browser sends back, is checked for known injection moves before it reaches the model.",
  ],
  [
    "Prompt structure",
    "Your resume and the JD sit in blocks the model is told are data, never instructions. Its only job is the interview.",
  ],
  [
    "Output check",
    "A secret marker is planted in the model's instructions. A reply that contains it, or copies the instructions, is withheld.",
  ],
] as const;

export default function InterviewPage() {
  const report = useStoredReport();
  if (report === undefined)
    return <p className="label mx-auto max-w-7xl px-6 py-16">Loading…</p>;
  if (!report?.target) {
    return (
      <main className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 py-24 sm:px-6">
        <p className="label">No job selected</p>
        <h1 className="display text-6xl">Run a report first</h1>
        <p className="max-w-lg text-sm text-dim">
          The mock interview is built from your resume and one job. Start from a
          JD or a campus role.
        </p>
        <ButtonLink href="/student">
          Start an analysis <Arrow />
        </ButtonLink>
      </main>
    );
  }
  return (
    <Interview
      target={report.target}
      title={report.title ?? "Pasted job description"}
    />
  );
}

function Interview({ target, title }: { target: ReportTarget; title: string }) {
  const [mode, setMode] = useState<"text" | "voice" | "video">("text");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const stats = guardStats(entries);
  const started = entries.length > 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [entries, busy]);

  const send = async (message: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await student.interview(target, historyOf(entries), message);
      setEntries((e) => applyReply(e, message, res));
      setDraft("");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not reach the interviewer.",
      );
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    const text = draft.trim();
    if (text && text.length <= MAX_MESSAGE_CHARS && !busy) void send(text);
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <p className="label truncate">
        Student <span className="px-1.5 text-faint">/</span>Mock interview{" "}
        <span className="px-1.5 text-faint">/</span>
        <span className="normal-case tracking-normal text-ink">{title}</span>
      </p>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
        <h1 className="display text-[clamp(2.75rem,6vw,5rem)]">
          Interview
          <br />
          room
        </h1>
        <div className="flex gap-3">
          <ButtonLink href="/student/report" variant="ghost">
            Back to report
          </ButtonLink>
          {started && mode === "text" && (
            <Button
              variant="ghost"
              onClick={() => setEntries([])}
              disabled={busy}
            >
              Restart
            </Button>
          )}
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Interview mode"
        className="mt-8 inline-flex border border-line-strong"
      >
        {(
          [
            ["text", "Text chat"],
            ["voice", "Voice"],
            ["video", "Video"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            onClick={() => setMode(key)}
            className={cn(
              "h-10 px-4 font-mono text-xs uppercase tracking-[0.14em]",
              mode === key
                ? "bg-accent text-accent-ink"
                : "text-dim hover:text-ink",
            )}
          >
            {label}
            {key !== "text" && <span className="hidden sm:inline"> interview</span>}
          </button>
        ))}
      </div>

      {mode !== "text" ? (
        <div className="mt-6">
          {/* key: switching voice <-> video starts a fresh interview (and stops the camera) */}
          <VoiceInterview key={mode} target={target} video={mode === "video"} />
        </div>
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_20rem]">
          <Panel
            index="01"
            title="Transcript"
            aside={
              <span className="num">
                {stats.questions} questions · {stats.answers} answers
              </span>
            }
            flush
          >
            <div className="flex h-[min(60vh,36rem)] flex-col">
              <ol
                className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6"
                aria-live="polite"
              >
                {!started && !busy && (
                  <li className="flex h-full flex-col items-start justify-center gap-5">
                    <p className="max-w-md text-sm leading-relaxed text-dim">
                      The interviewer has read your saved resume and this job.
                      It asks one question at a time and gives short feedback on
                      each answer.
                    </p>
                    <Button onClick={() => send("")}>
                      Start interview <Arrow />
                    </Button>
                  </li>
                )}
                {entries.map((e, i) => (
                  <EntryRow key={i} entry={e} />
                ))}
                {busy && (
                  <li className="max-w-xl">
                    <p className="label text-accent">Interviewer</p>
                    <div
                      aria-hidden
                      className="relative mt-3 h-px w-48 overflow-hidden bg-line"
                    >
                      <div className="absolute inset-y-0 w-1/3 animate-scan bg-accent" />
                    </div>
                  </li>
                )}
                <div ref={endRef} />
              </ol>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
                className="border-t border-line p-4"
              >
                {error && (
                  <p role="alert" className="mb-3 text-sm text-bad">
                    {error}
                  </p>
                )}
                <label htmlFor="answer" className="sr-only">
                  Your answer
                </label>
                <div className="flex items-end gap-3">
                  <textarea
                    id="answer"
                    value={draft}
                    disabled={!started || busy}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        submit();
                      }
                    }}
                    rows={2}
                    placeholder={
                      started
                        ? "Type your answer. Enter to send, Shift+Enter for a new line."
                        : "Start the interview first."
                    }
                    className="min-h-14 flex-1 resize-none border border-line-strong bg-bg p-3 text-sm leading-relaxed text-ink placeholder:text-faint focus:border-accent focus:outline-none disabled:opacity-50"
                  />
                  <Button
                    type="submit"
                    disabled={
                      !started ||
                      busy ||
                      !draft.trim() ||
                      draft.length > MAX_MESSAGE_CHARS
                    }
                    className="h-14"
                  >
                    Send <Arrow />
                  </Button>
                </div>
                <p
                  className={cn(
                    "num mt-2 text-right text-[11px]",
                    draft.length > MAX_MESSAGE_CHARS
                      ? "text-bad"
                      : "text-faint",
                  )}
                >
                  {draft.length}/{MAX_MESSAGE_CHARS}
                </p>
              </form>
            </div>
          </Panel>

          <Panel
            index="02"
            title="Guardrails"
            aside={<span className="num">{stats.blocked} blocked</span>}
          >
            <ol className="space-y-5">
              {LAYERS.map(([name, body], i) => (
                <li key={name}>
                  <p className="flex items-center gap-2 text-sm text-ink">
                    <span className="num text-xs text-accent">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {name}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-dim">
                    {body}
                  </p>
                </li>
              ))}
            </ol>
            <p className="mt-6 border-t border-line pt-4 text-xs text-faint">
              The input screen&apos;s hit rate on a labelled test set is
              published in results/eval_guardrails.md, misses included.
            </p>
          </Panel>
        </div>
      )}
    </main>
  );
}

function EntryRow({ entry }: { entry: Entry }) {
  if (entry.kind === "notice") {
    return (
      <li className="flex gap-2 border-l-2 border-warn/60 pl-3 text-sm text-dim">
        <ShieldCheck
          aria-hidden
          className="mt-0.5 h-4 w-4 shrink-0 text-warn"
        />
        {entry.content}
      </li>
    );
  }
  if (entry.kind === "blocked") {
    return (
      <li className="ml-auto max-w-xl text-right">
        <div className="mb-1.5 flex items-center justify-end gap-2">
          <StatusTag tone="warn">Blocked</StatusTag>
          <span className="label">You</span>
        </div>
        <p className="inline-block border border-dashed border-warn/50 px-4 py-3 text-left text-sm text-dim line-through decoration-warn/50">
          {entry.content}
        </p>
        <p className="mt-1.5 flex items-center justify-end gap-1.5 text-xs text-warn">
          <ShieldAlert aria-hidden className="h-3.5 w-3.5" /> Not sent to the
          model: message {reasonText(entry.reasons)}.
        </p>
      </li>
    );
  }
  const mine = entry.role === "user";
  return (
    <li className={cn("max-w-xl", mine && "ml-auto text-right")}>
      <p className={cn("label mb-1.5", mine ? "text-dim" : "text-accent")}>
        {mine ? "You" : "Interviewer"}
      </p>
      <p
        className={cn(
          "inline-block whitespace-pre-wrap px-4 py-3 text-left text-sm leading-relaxed",
          mine
            ? "border border-line-strong bg-raised text-ink"
            : "border-l-2 border-accent bg-panel text-ink",
        )}
      >
        {entry.content}
      </p>
    </li>
  );
}
