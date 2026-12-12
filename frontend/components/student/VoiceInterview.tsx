"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Mic, RotateCcw, Square, Volume2 } from "lucide-react";
import Panel from "@/components/mc/Panel";
import { Arrow, Button } from "@/components/mc/Button";
import { FormError } from "@/components/mc/Field";
import VoiceReportView from "@/components/student/VoiceReport";
import { ApiError, type ReportTarget } from "@/lib/api";
import { voice, type Transcription, type VoiceAnswer, type VoiceQuestion, type VoiceReport } from "@/lib/voice/api";
import { analyzeRecording } from "@/lib/voice/features";
import { MAX_ANSWER_SECONDS, MicError, recordingSupported, startRecording, type Recording } from "@/lib/voice/recorder";
import { ensureMic, openMedia, stopMedia } from "@/lib/voice/media";
import { pushLevel, quietSeconds, tooQuiet } from "@/lib/voice/levels";
import { canSpeak, speak, stopSpeaking } from "@/lib/voice/speak";
import { formatSeconds } from "@/lib/voice/summary";
import { cn } from "@/lib/utils";
import { summarize } from "@/lib/video/body";
import { CameraError, createTracker, type Tracker } from "@/lib/video/tracker";
import { progressOf, type LoadProgress } from "@/lib/video/assets";

type Phase = "intro" | "loading" | "asking" | "recording" | "processing" | "review" | "reporting" | "report";
const COUNTS = [3, 5, 8] as const;

const message = (err: unknown) =>
  err instanceof MicError || err instanceof CameraError || err instanceof ApiError ? err.message : "Something went wrong. Please try again.";

/**
 * Spoken mock interview: the browser reads each question, the student answers aloud.
 * With `video`, the camera is on and MediaPipe measures body language on the device.
 */
export default function VoiceInterview({ target, video = false }: { target: ReportTarget; video?: boolean }) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [count, setCount] = useState<number>(5);
  const [questions, setQuestions] = useState<VoiceQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<VoiceAnswer[]>([]);
  const [current, setCurrent] = useState<VoiceAnswer | null>(null);
  const [report, setReport] = useState<VoiceReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [wave, setWave] = useState<number[]>([]);
  const [quiet, setQuiet] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const [load, setLoad] = useState<LoadProgress | null>(null);
  const recording = useRef<Recording | null>(null);
  const [camera, setCamera] = useState<MediaStream | null>(null);
  const [cameraNote, setCameraNote] = useState<string | null>(null);
  const preview = useRef<HTMLVideoElement | null>(null);
  const tracker = useRef<Tracker | null>(null);
  const title = video ? "Video interview" : "Voice interview";

  /** The one camera + mic stream for the whole interview (lib/voice/media.ts). */
  const media = useRef<MediaStream | null>(null);
  /** Bumped on quit/restart, so a camera model that finishes loading late is thrown away. */
  const generation = useRef(0);
  const phaseRef = useRef<Phase>(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const stopMediaAll = () => {
    generation.current++;
    tracker.current?.close();
    tracker.current = null;
    stopMedia(media.current);
    media.current = null;
    setCamera(null);
    setLoad(null);
  };

  // Stop the mic, camera and voice if the student leaves the page mid-interview.
  useEffect(
    () => () => {
      generation.current++;
      recording.current?.cancel();
      stopSpeaking();
      tracker.current?.close();
      stopMedia(media.current);
    },
    [],
  );

  /** Load the camera models in the background; the interview does not wait for them. */
  const loadTracker = () => {
    const gen = generation.current;
    setLoad(progressOf({}, 0));
    createTracker(() => preview.current, (p) => gen === generation.current && setLoad(p))
      .then((t) => {
        if (gen !== generation.current) return t.close();
        tracker.current = t;
        setLoad(null);
        if (phaseRef.current === "recording") t.begin(); // ready mid-answer: measure the rest of it
      })
      .catch(() => {
        if (gen !== generation.current) return;
        setLoad(null);
        setCameraNote("Camera analysis could not load on this device, so the report covers your answers and voice only.");
      });
  };

  // Show the camera in the preview box once both exist.
  useEffect(() => {
    if (preview.current && camera && preview.current.srcObject !== camera) {
      preview.current.srcObject = camera;
      void preview.current.play().catch(() => {});
    }
  });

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
      if (!media.current) {
        // One permission prompt for camera and mic together; the same mic is reused for every answer.
        const opened = await openMedia(video);
        media.current = opened.stream;
        setCameraNote(opened.cameraProblem);
        setMicNote(null);
        if (video && opened.stream.getVideoTracks().length) {
          setCamera(opened.stream);
          if (!tracker.current) loadTracker();
        }
      }
      const res = await voice.questions(target, count);
      setQuestions(res.questions);
      setAnswers([]);
      await ask(res.questions, 0);
    } catch (err) {
      stopMediaAll();
      setError(message(err));
      setPhase("intro");
    }
  };

  const startAnswer = async () => {
    setError(null);
    stopSpeaking();
    try {
      if (!media.current) media.current = (await openMedia(false)).stream;
      if (await ensureMic(media.current)) setMicNote("Your microphone dropped out and was reconnected.");
      recording.current = await startRecording(media.current);
      tracker.current?.begin();
      setSeconds(0);
      setWave([]);
      setQuiet(false);
      setPhase("recording");
    } catch (err) {
      setError(message(err));
    }
  };

  const finishAnswer = async () => {
    const rec = recording.current;
    if (!rec) return;
    recording.current = null;
    const frames = tracker.current?.end() ?? [];
    setPhase("processing");
    try {
      const blob = await rec.stop();
      const [text, features] = await Promise.all([voice.transcribe(blob), analyzeRecording(blob)]);
      if (!text.transcript.trim()) {
        setError("We couldn't hear an answer in that recording. Check your microphone and try again.");
        setPhase("asking");
        return;
      }
      setCurrent({ ...toAnswer(questions[index].question, text, features), body: frames.length ? summarize(frames) : null });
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
    let last = started;
    let silent = 0;
    const tick = () => {
      const now = Date.now();
      const s = (now - started) / 1000;
      setSeconds(s);
      if (now - last >= 60) {
        // About 16 bars a second: smooth enough to see speech, light on a phone.
        const level = recording.current?.level() ?? 0;
        silent = quietSeconds(silent, level, (now - last) / 1000);
        last = now;
        setWave((w) => pushLevel(w, level));
        setQuiet(tooQuiet(silent));
      }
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
    stopMediaAll();
    setReport(null);
    setAnswers([]);
    setError(null);
    setPhase("intro");
  };

  if (phase === "report" && report) return <VoiceReportView report={report} onRestart={restart} />;

  if (phase === "intro" || phase === "loading") {
    return (
      <Panel index="01" title={title} aside={video ? "camera + audio" : "audio"}>
        <div className="max-w-2xl space-y-5">
          {video && (
            <p className="text-sm leading-relaxed text-dim">
              Like a real video interview: your camera stays on while you answer. On your own device, the camera view is measured for eye
              contact, head movement, smiling, posture and whether you use your hands. <span className="text-ink">The video never leaves your
              device and is never recorded</span>; only the numbers go into your report.
            </p>
          )}
          <p className="text-sm leading-relaxed text-dim">
            The interviewer reads each question aloud. Tap <span className="text-ink">Answer</span>, speak as you would in a real interview, then
            tap <span className="text-ink">Done</span>. At the end you get a report on what you said and how you said it: pace, filler words,
            pauses, hedging, buzzwords, and how varied your voice was.
          </p>
          <p className="text-xs leading-relaxed text-faint">
            Your browser asks once for the {video ? "camera and microphone" : "microphone"}; they stay on until the interview ends. Your
            recording is turned into text and then discarded; it is never stored. Only you see the report. Use headphones if you can, so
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
          {video && (
            <p className="text-xs text-faint">
              <Camera aria-hidden className="mr-1.5 inline h-3.5 w-3.5" />
              Sit facing a light, with your head and shoulders in view. The first start downloads the camera models (about 30 MB).
            </p>
          )}
          <FormError>{error}</FormError>
          <Button onClick={begin} disabled={phase === "loading" || !recordingSupported()}>
            {phase === "loading" ? (
              video ? (
                "Starting camera…"
              ) : (
                "Preparing questions…"
              )
            ) : (
              <>
                Start {video ? "video" : "voice"} interview <Arrow />
              </>
            )}
          </Button>
        </div>
      </Panel>
    );
  }

  const q = questions[index];
  return (
    <Panel index="01" title={title} aside={<span className="num">question {index + 1} of {questions.length}</span>}>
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

        {video && camera && (
          <div className="relative mx-auto aspect-[4/3] w-full max-w-[15rem] sm:max-w-sm overflow-hidden border border-line-strong bg-raised">
            <video ref={preview} muted playsInline autoPlay className="h-full w-full -scale-x-100 object-cover" aria-label="Your camera" />
            {phase === "recording" && (
              <span className="absolute left-2 top-2 flex items-center gap-1.5 bg-bg/80 px-2 py-1 font-mono text-[10px] uppercase tracking-widest text-ink">
                <span className="h-2 w-2 rounded-full bg-bad" /> {cameraNote || load ? "rec" : "measuring"}
              </span>
            )}
            {load && <ModelLoading p={load} />}
          </div>
        )}
        {micNote && <p className="text-xs text-dim">{micNote}</p>}
        {cameraNote && <p className="text-xs text-warn">{cameraNote}</p>}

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
              <Waveform levels={wave} />
            </div>
            <p className={cn("text-xs", quiet ? "text-warn" : "text-faint")} aria-live="polite">
              {quiet ? "We can't hear you. Check that your mic isn't muted, or speak a little louder." : "Listening: the bars move when we hear you."}
            </p>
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

/** Live microphone waveform: one bar per recent level reading, newest on the right. */
function Waveform({ levels }: { levels: number[] }) {
  const last = levels[levels.length - 1] ?? 0;
  return (
    <div
      className="flex h-8 flex-1 items-center gap-[2px]"
      role="meter"
      aria-label="Microphone level"
      aria-valuenow={Math.round(last * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {Array.from({ length: 32 }, (_, i) => {
        const v = levels[levels.length - 32 + i] ?? 0;
        return <span key={i} className="flex-1 rounded-[1px] bg-accent" style={{ height: `${Math.max(8, Math.min(100, v * 140))}%`, opacity: v > 0.03 ? 1 : 0.35 }} />;
      })}
    </div>
  );
}

/** Non-blocking download progress over the camera preview. */
function ModelLoading({ p }: { p: LoadProgress }) {
  return (
    <div className="absolute inset-x-0 bottom-0 bg-bg/85 px-3 py-2" role="status" aria-live="polite">
      <div className="flex items-baseline justify-between gap-2 font-mono text-[10px] text-ink">
        <span>{p.percent >= 99 ? "Starting camera AI…" : "Loading camera AI…"}</span>
        <span className="num">{p.percent}%</span>
      </div>
      <div className="mt-1.5 h-1 w-full bg-raised">
        <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${p.percent}%` }} />
      </div>
      <p className="mt-1 text-[10px] leading-tight text-dim">
        {p.loadedMB} of {p.totalMB} MB. You can answer now; body language is measured once this finishes.
      </p>
    </div>
  );
}
