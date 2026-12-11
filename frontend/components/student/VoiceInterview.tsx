"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, RotateCcw, Square, Volume2 } from "lucide-react";
import Panel from "@/components/mc/Panel";
import { Arrow, Button } from "@/components/mc/Button";
import { FormError } from "@/components/mc/Field";
import VoiceReportView from "@/components/student/VoiceReport";
import { ApiError, type ReportTarget } from "@/lib/api";
import { voice, type Transcription, type VoiceAnswer, type VoiceQuestion, type VoiceReport } from "@/lib/voice/api";
import { analyzeRecording } from "@/lib/voice/features";
import { MAX_ANSWER_SECONDS, MicError, recordingSupported, startRecording, type Recording } from "@/lib/voice/recorder";
import { canSpeak, speak, stopSpeaking } from "@/lib/voice/speak";
import { formatSeconds } from "@/lib/voice/summary";
import { cn } from "@/lib/utils";

type Phase = "intro" | "loading" | "asking" | "recording" | "processing" | "review" | "reporting" | "report";
const COUNTS = [3, 5, 8] as const;

const message = (err: unknown) =>
  err instanceof MicError || err instanceof ApiError ? err.message : "Something went wrong. Please try again.";

/** Spoken mock interview: the browser reads each question, the student answers aloud. */
export default function VoiceInterview({ target }: { target: ReportTarget }) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [count, setCount] = useState<number>(5);
  const [questions, setQuestions] = useState<VoiceQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<VoiceAnswer[]>([]);
  const [current, setCurrent] = useState<VoiceAnswer | null>(null);
  const [report, setReport] = useState<VoiceReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const recording = useRef<Recording | null>(null);

  // Stop the mic and the voice if the student leaves the page mid-answer.
  useEffect(
    () => () => {
      recording.current?.cancel();
      stopSpeaking();
    },
    [],
  );

  const ask = async (qs: VoiceQuestion[], i: number) => {
    setIndex(i);
    setCurrent(null);
    setPhase("asking");
    await speak(qs[i].question);
  };

  const begin = async () => {
    setError(null);
    setPhase("loading");
    try {
      const res = await voice.questions(target, count);
      setQuestions(res.questions);
      setAnswers([]);
      await ask(res.questions, 0);
    } catch (err) {
      setError(message(err));
      setPhase("intro");
    }
  };

  const startAnswer = async () => {
    setError(null);
    stopSpeaking();
    try {
      recording.current = await startRecording();
      setSeconds(0);
      setPhase("recording");
    } catch (err) {
      setError(message(err));
    }
  };

  const finishAnswer = async () => {
    const rec = recording.current;
    if (!rec) return;
    recording.current = null;
    setPhase("processing");
    try {
      const blob = await rec.stop();
      const [text, features] = await Promise.all([voice.transcribe(blob), analyzeRecording(blob)]);
      if (!text.transcript.trim()) {
        setError("We couldn't hear an answer in that recording. Check your microphone and try again.");
        setPhase("asking");
        return;
      }
      setCurrent(toAnswer(questions[index].question, text, features));
      setPhase("review");
    } catch (err) {
      setError(message(err));
      setPhase("asking");
    }
  };

  // Timer + level meter while recording; auto-stop at the cap.
  useEffect(() => {
    if (phase !== "recording") return;
    const started = Date.now();
    let frame = 0;
    const tick = () => {
      const s = (Date.now() - started) / 1000;
      setSeconds(s);
      setLevel(recording.current?.level() ?? 0);
      if (s >= MAX_ANSWER_SECONDS) void finishAnswer();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const next = async () => {
    if (!current) return;
    const all = [...answers, current];
    setAnswers(all);
    if (index + 1 < questions.length) return ask(questions, index + 1);
    setPhase("reporting");
    try {
      setReport(await voice.report(target, all));
      setPhase("report");
    } catch (err) {
      setError(message(err));
      setPhase("review");
      setAnswers(answers); // let them press "Finish" again without duplicating the answer
    }
  };

  const restart = () => {
    recording.current?.cancel();
    stopSpeaking();
    setReport(null);
    setAnswers([]);
    setError(null);
    setPhase("intro");
  };

  if (phase === "report" && report) return <VoiceReportView report={report} onRestart={restart} />;

  if (phase === "intro" || phase === "loading") {
    return (
      <Panel index="01" title="Voice interview" aside="audio">
        <div className="max-w-2xl space-y-5">
          <p className="text-sm leading-relaxed text-dim">
            The interviewer reads each question aloud. Tap <span className="text-ink">Answer</span>, speak as you would in a real interview, then
            tap <span className="text-ink">Done</span>. At the end you get a report on what you said and how you said it: pace, filler words,
            pauses, hedging, buzzwords, and how varied your voice was.
          </p>
          <p className="text-xs leading-relaxed text-faint">
            Your recording is turned into text and then discarded; it is never stored. Only you see the report. Use headphones if you can, so
            the mic does not pick up the question.
          </p>
          {!recordingSupported() && (
            <p className="text-sm text-warn">This browser can&apos;t record audio. Please use an up-to-date Chrome, Edge or Safari.</p>
          )}
          <fieldset>
            <legend className="label mb-2">Questions</legend>
            <div className="flex gap-2">
              {COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={count === n}
                  onClick={() => setCount(n)}
                  className={cn(
                    "num h-10 w-14 border text-sm",
                    count === n ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-dim hover:text-ink",
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
          <FormError>{error}</FormError>
          <Button onClick={begin} disabled={phase === "loading" || !recordingSupported()}>
            {phase === "loading" ? "Preparing questions…" : <>Start voice interview <Arrow /></>}
          </Button>
        </div>
      </Panel>
    );
  }

  const q = questions[index];
  return (
    <Panel index="01" title="Voice interview" aside={<span className="num">question {index + 1} of {questions.length}</span>}>
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <div aria-hidden className="flex gap-1">
          {questions.map((_, i) => (
            <span key={i} className={cn("h-1 flex-1", i < index ? "bg-accent" : i === index ? "bg-accent/50" : "bg-line")} />
          ))}
        </div>
        <div>
          <p className="label text-accent">{q.type} question</p>
          <p className="mt-3 text-xl leading-snug text-ink sm:text-2xl" aria-live="polite">
            {q.question}
          </p>
          {canSpeak() && (
            <button
              type="button"
              onClick={() => void speak(q.question)}
              disabled={phase === "recording" || phase === "processing"}
              className="mt-3 flex items-center gap-2 text-xs text-dim hover:text-ink disabled:opacity-40"
            >
              <Volume2 className="h-4 w-4" /> Hear it again
            </button>
          )}
        </div>

        {phase === "asking" && (
          <div className="space-y-3">
            <FormError>{error}</FormError>
            <Button onClick={startAnswer} className="h-14 w-full sm:w-auto">
              <Mic className="h-4 w-4" /> Answer
            </Button>
          </div>
        )}

        {phase === "recording" && (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <span className="relative flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bad opacity-60" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-bad" />
              </span>
              <span className="num text-sm text-ink">{formatSeconds(seconds)}</span>
              <div className="h-1.5 flex-1 bg-raised" role="meter" aria-label="Microphone level" aria-valuenow={Math.round(level * 100)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-accent transition-[width] duration-75" style={{ width: `${Math.round(level * 100)}%` }} />
              </div>
            </div>
            <Button onClick={() => void finishAnswer()} className="h-14 w-full sm:w-auto">
              <Square className="h-4 w-4" /> Done
            </Button>
            <p className="text-xs text-faint">Stops by itself after {MAX_ANSWER_SECONDS / 60} minutes.</p>
          </div>
        )}

        {(phase === "processing" || phase === "reporting") && (
          <div className="space-y-3" role="status">
            <p className="text-sm text-dim">{phase === "processing" ? "Listening to your answer…" : "Writing your interview report…"}</p>
            <div aria-hidden className="relative h-px w-48 overflow-hidden bg-line">
              <div className="absolute inset-y-0 w-1/3 animate-scan bg-accent" />
            </div>
          </div>
        )}

        {phase === "review" && current && (
          <div className="space-y-5">
            <div className="border-l-2 border-line-strong pl-4">
              <p className="label">What we heard</p>
              <p className="mt-2 text-sm leading-relaxed text-ink">{current.transcript}</p>
              <p className="num mt-3 text-xs text-dim">
                {formatSeconds(current.metrics.duration_seconds)} · {Math.round(current.metrics.words_per_minute)} words/min ·{" "}
                {current.metrics.filler_count} filler{current.metrics.filler_count === 1 ? "" : "s"}
              </p>
            </div>
            <FormError>{error}</FormError>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => void next()}>
                {index + 1 < questions.length ? (
                  <>
                    Next question <Arrow />
                  </>
                ) : (
                  <>
                    Finish and get report <Arrow />
                  </>
                )}
              </Button>
              <Button variant="ghost" onClick={startAnswer}>
                <RotateCcw className="h-4 w-4" /> Answer again
              </Button>
            </div>
          </div>
        )}

        <button type="button" onClick={restart} className="self-start text-xs text-faint hover:text-dim">
          Quit and start over
        </button>
      </div>
    </Panel>
  );
}

function toAnswer(question: string, t: Transcription, features: VoiceAnswer["voice"]): VoiceAnswer {
  return { question, transcript: t.transcript, metrics: t.metrics, voice: features };
}
