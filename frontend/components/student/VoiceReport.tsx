"use client";

import Panel from "@/components/mc/Panel";
import StatTile, { StatRow } from "@/components/mc/StatTile";
import { Button } from "@/components/mc/Button";
import type { VoiceReport } from "@/lib/voice/api";
import { PACE_RANGE, fillerRate, formatSeconds, ownershipReading, paceReading, topItems, totals, wordStyle } from "@/lib/voice/summary";
import { cn } from "@/lib/utils";
import { EXPRESSIONS, TIMELINE_SECONDS, bodyReadings, combine } from "@/lib/video/body";
import { BarChart, ChartCard, Donut, StackedBars, Timeline } from "./InterviewCharts";

const TONE_TEXT = { assured: "Assured", neutral: "Neutral", hesitant: "Hesitant", negative: "Negative" } as const;

const list = (counts: Record<string, number>) =>
  topItems(counts)
    .map(([w, n]) => (n > 1 ? `"${w}" ×${n}` : `"${w}"`))
    .join(", ");

/** End-of-interview report: AI review of content next to measured delivery. */
export default function VoiceReportView({ report, onRestart }: { report: VoiceReport; onRestart: () => void }) {
  const t = totals(report.answers);
  const scored = report.answers.map((a) => a.review.content_score).filter((s): s is number => s !== null);
  const avg = scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 10) / 10 : null;
  const pace = paceReading(t.avgWpm);
  const buzz = list(t.buzzwords);
  const body = combine(report.answers.map((a) => a.body));
  const firstAnswer = body ? 5 : 4;
  const style = report.answers.map((a) => wordStyle(a.transcript));
  const ownership = ownershipReading({
    self: style.reduce((x, w) => x + w.self, 0),
    team: style.reduce((x, w) => x + w.team, 0),
    numbers: style.reduce((x, w) => x + w.numbers, 0),
  });
  const numbersSaid = style.reduce((x, w) => x + w.numbers, 0);

  return (
    <div className="space-y-4">
      <Panel index="01" title="Interview report" aside={<span className="num">{t.answers} answers · {formatSeconds(t.speakingSeconds)} spoken</span>}>
        <StatRow className="grid-cols-2 lg:grid-cols-4">
          <StatTile label="Answer quality" value={avg === null ? undefined : `${avg}/5`} note="AI review of what you said" accent />
          <StatTile label="Pace" value={t.avgWpm || undefined} note="words per minute" />
          <StatTile label="Fillers" value={t.fillerRate} note="per 100 words (um, uh, like…)" />
          <StatTile label="Long pauses" value={t.longPauses} note="2 seconds or more" />
        </StatRow>
        {report.overall.summary && <p className="mt-6 max-w-3xl text-sm leading-relaxed text-ink">{report.overall.summary}</p>}
        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <Bullets title="Went well" items={report.overall.strengths} tone="good" />
          <Bullets title="Practise next" items={report.overall.focus_next} tone="warn" />
        </div>
      </Panel>

      <Panel index="02" title="Your interview in charts" aside="tap a bar for its value">
        <InterviewCharts report={report} style={style} />
      </Panel>

      <Panel index="03" title="How you sounded" aside="measured, no AI">
        <ul className="space-y-4 text-sm leading-relaxed">
          <Line label="Pace" warn={pace.reading === "warn"}>
            {t.avgWpm ? `${t.avgWpm} words a minute on average. ` : ""}
            {pace.text}
          </Line>
          <Line label="Filler words" warn={t.fillerRate > 5}>
            {t.fillers} in {t.words} words ({t.fillerRate} per 100).{" "}
            {t.fillers ? "Pausing silently instead of saying \"um\" sounds more composed." : "Clean delivery."}
          </Line>
          <Line label="Hedging" warn={t.hedges > t.answers}>
            {t.hedges ? `${t.hedges} hedge${t.hedges === 1 ? "" : "s"} such as "I think" or "maybe". State what you did directly.` : "You spoke directly, without hedging."}
          </Line>
          <Line label="Buzzwords" warn={!!buzz}>
            {buzz ? `${buzz}. Back each one with an example, or drop it.` : "No empty buzzwords."}
          </Line>
          {ownership && (
            <Line label="Ownership" warn={ownership.warn}>
              {ownership.text}
            </Line>
          )}
          <Line label="Specifics" warn={numbersSaid < t.answers}>
            {numbersSaid
              ? `You gave ${numbersSaid} number${numbersSaid === 1 ? "" : "s"} (results, sizes, time). Concrete numbers make answers believable.`
              : "You didn't give any numbers. Add a result, a size or a time (\"cut load time by 40%\") to make answers concrete."}
          </Line>
          {t.liveliest !== null && t.flattest !== null && t.liveliest !== t.flattest && (
            <Line label="Voice">
              Your voice was most varied in answer {t.liveliest + 1} and flattest in answer {t.flattest + 1}. A flat voice can sound unsure or bored; aim
              for the energy of answer {t.liveliest + 1}.
            </Line>
          )}
        </ul>
        <p className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-faint">
          These are measurements of your recording, not a judgement of you. Speech-to-text can miss some &quot;um&quot;s, so the filler count
          is a floor, not an exact figure.
        </p>
      </Panel>

      {body && (
        <Panel index="04" title="How you came across on camera" aside="measured on your device">
          <ul className="space-y-4 text-sm leading-relaxed">
            {bodyReadings(body).map((r) => (
              <Line key={r.label} label={r.label} warn={r.warn}>
                {r.text}
              </Line>
            ))}
          </ul>
          <p className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-faint">
            Measured from {formatSeconds(body.seconds_analysed)} of camera time by MediaPipe on your device; the video was never uploaded or
            recorded. &quot;Facing the screen&quot; means your head and eyes pointed at it within about 15°. The cut-offs are coaching rules of
            thumb, not a judgement of you.
          </p>
        </Panel>
      )}

      {report.answers.map((a, i) => {
        const r = a.review;
        return (
          <Panel
            key={i}
            index={String(i + firstAnswer).padStart(2, "0")}
            title={`Answer ${i + 1}`}
            aside={r.content_score !== null ? <span className="num text-accent">{r.content_score}/5</span> : "not scored"}
          >
            <p className="text-base text-ink">{a.question}</p>
            {r.verdict && <p className="mt-3 text-sm text-dim">{r.verdict}</p>}
            <dl className="num mt-4 flex flex-wrap gap-x-6 gap-y-1 text-xs text-dim">
              <div>
                <dt className="inline text-faint">time </dt>
                <dd className="inline text-ink">{formatSeconds(a.metrics.duration_seconds)}</dd>
              </div>
              <div>
                <dt className="inline text-faint">pace </dt>
                <dd className="inline text-ink">{Math.round(a.metrics.words_per_minute)} wpm</dd>
              </div>
              <div>
                <dt className="inline text-faint">fillers </dt>
                <dd className="inline text-ink">{fillerRate(a.metrics)}/100 words</dd>
              </div>
              {r.tone && (
                <div>
                  <dt className="inline text-faint">tone of words </dt>
                  <dd className="inline text-ink">{TONE_TEXT[r.tone]}</dd>
                </div>
              )}
              {a.body?.eye_contact_ratio != null && (
                <div>
                  <dt className="inline text-faint">facing screen </dt>
                  <dd className="inline text-ink">{Math.round(a.body.eye_contact_ratio * 100)}%</dd>
                </div>
              )}
              {a.body?.smile_ratio != null && (
                <div>
                  <dt className="inline text-faint">smiling </dt>
                  <dd className="inline text-ink">{Math.round(a.body.smile_ratio * 100)}%</dd>
                </div>
              )}
              {a.voice?.pitch_variation_semitones != null && (
                <div>
                  <dt className="inline text-faint">pitch variation </dt>
                  <dd className="inline text-ink">{a.voice.pitch_variation_semitones} semitones</dd>
                </div>
              )}
            </dl>
            {(Object.keys(a.metrics.fillers).length > 0 || a.metrics.repetitions.length > 0) && (
              <p className="mt-2 text-xs text-dim">
                {Object.keys(a.metrics.fillers).length > 0 && <>Fillers: {list(a.metrics.fillers)}. </>}
                {a.metrics.repetitions.length > 0 && <>Stumbles: {a.metrics.repetitions.map((w) => `"${w} ${w}"`).join(", ")}.</>}
              </p>
            )}
            <div className="mt-5 grid gap-6 sm:grid-cols-2">
              <Bullets title="Strong" items={r.strengths} tone="good" />
              <Bullets title="Improve" items={r.improvements} tone="warn" />
            </div>
            <details className="mt-5 border-t border-line pt-4">
              <summary className="cursor-pointer text-xs text-dim hover:text-ink">What you said</summary>
              <p className="mt-3 text-sm leading-relaxed text-ink">{a.transcript}</p>
            </details>
            {r.better_answer && (
              <details className="mt-3">
                <summary className="cursor-pointer text-xs text-dim hover:text-ink">A stronger answer</summary>
                <p className="mt-3 border-l-2 border-accent pl-4 text-sm leading-relaxed text-ink">{r.better_answer}</p>
              </details>
            )}
          </Panel>
        );
      })}

      <div className="flex flex-wrap items-center gap-4">
        <Button onClick={onRestart}>New voice interview</Button>
        <p className="text-xs text-faint">{report.llm_used === "none" ? "AI review unavailable; delivery numbers are complete." : "Content reviewed by AI."}</p>
      </div>
    </div>
  );
}

function Bullets({ title, items, tone }: { title: string; items: string[]; tone: "good" | "warn" }) {
  if (!items.length) return null;
  return (
    <div>
      <p className={cn("label", tone === "good" ? "text-accent" : "text-warn")}>{title}</p>
      <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-ink">
        {items.map((s, i) => (
          <li key={i} className="flex gap-2">
            <span aria-hidden className="text-faint">–</span>
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Line({ label, warn = false, children }: { label: string; warn?: boolean; children: React.ReactNode }) {
  return (
    <li className="grid gap-1 sm:grid-cols-[9rem_1fr]">
      <span className={cn("label", warn ? "text-warn" : "text-dim")}>{label}</span>
      <span className="text-ink">{children}</span>
    </li>
  );
}

const TONES = ["assured", "neutral", "hesitant", "negative"] as const;

/** The report's numbers drawn several ways; every value is also written out in the answer panels below. */
function InterviewCharts({ report, style }: { report: VoiceReport; style: ReturnType<typeof wordStyle>[] }) {
  const q = (i: number) => `Q${i + 1}`;
  const a = report.answers;
  const toned = a.map((x) => x.review.tone).filter((x): x is (typeof TONES)[number] => !!x);
  const body = combine(a.map((x) => x.body));
  const mix = body?.expression_mix;
  const timeline = a.map((x, i) => ({ label: q(i), points: x.body?.eye_contact_timeline ?? [] })).filter((s) => s.points.length > 0);
  const maxWpm = Math.max(220, ...a.map((x) => Math.round(x.metrics.words_per_minute)));
  const slips = a.map((x, i) => ({
    label: q(i),
    parts: [x.metrics.filler_count, Object.values(x.metrics.hedges).reduce((m, n) => m + n, 0), x.metrics.long_pauses, x.metrics.repetitions.length],
  }));

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ChartCard title="Answer quality" note="AI score for each answer, out of 5">
        <BarChart data={a.map((x, i) => ({ label: q(i), value: x.review.content_score, unit: "/5" }))} max={5} ticks={[0, 1, 2, 3, 4, 5]} />
      </ChartCard>

      <ChartCard title="Speaking pace" note={`Words per minute; the shaded band is conversational pace (${PACE_RANGE[0]}-${PACE_RANGE[1]})`}>
        <BarChart
          data={a.map((x, i) => ({ label: q(i), value: x.metrics.word_count ? Math.round(x.metrics.words_per_minute) : null, unit: "" }))}
          max={maxWpm}
          band={PACE_RANGE}
          ticks={[0, PACE_RANGE[0], PACE_RANGE[1], maxWpm]}
        />
      </ChartCard>

      <ChartCard title="Slips per answer" note="Fillers, hedges, pauses of 2s+ and repeated words. Fewer is smoother.">
        <StackedBars rows={slips} parts={["Fillers", "Hedges", "Long pauses", "Stumbles"]} />
      </ChartCard>

      <ChartCard title="Tone of your words" note="How each answer's wording came across, read by AI from the transcript">
        {toned.length ? (
          <Donut
            slices={TONES.map((t) => ({ label: TONE_TEXT[t], value: toned.filter((x) => x === t).length }))}
            centre={String(toned.length)}
            centreNote={toned.length === 1 ? "answer rated" : "answers rated"}
            format={(v) => String(v)}
          />
        ) : (
          <p className="text-xs text-dim">The AI review was unavailable, so tone wasn&apos;t rated.</p>
        )}
      </ChartCard>

      <ChartCard title="Ownership" note={'How often you said "I" versus "we" in each answer. Interviewers want to hear your part.'}>
        <StackedBars rows={style.map((w, i) => ({ label: q(i), parts: [w.self, w.team] }))} parts={['"I" / "my"', '"we" / "our"']} />
      </ChartCard>

      {mix && body && (
        <ChartCard title="Your face on camera" note="Share of camera time. Facial movements, not feelings.">
          <Donut
            slices={EXPRESSIONS.map((e) => ({ label: e.label, value: mix[e.key] }))}
            centre={formatSeconds(body.seconds_analysed)}
            centreNote="on camera"
          />
        </ChartCard>
      )}

      {timeline.length > 0 && (
        <ChartCard title="Eye contact through the interview" note="Share of each 5-second stretch spent facing the screen" className="md:col-span-2">
          <Timeline segments={timeline} secondsPerPoint={TIMELINE_SECONDS} />
        </ChartCard>
      )}
    </div>
  );
}
