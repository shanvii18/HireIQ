"use client";

/**
 * Charts for the mock-interview report. Plain SVG and HTML (no chart library):
 * thin marks, one axis, values in text inks, a legend for every multi-part chart,
 * and a hover/tap tooltip on every mark. Colours: the brand accent for single
 * series; the four categorical hues below (checked with the dataviz validator on
 * the panel colour: colour-blind separation and contrast pass, also for the
 * donut's wrap-around pair).
 */

import { useState } from "react";
import { cn } from "@/lib/utils";

export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05"] as const;
const ACCENT = "var(--color-accent)";
const SURFACE = "var(--color-panel)";

/* ------------------------------------------------------------------ pieces */

/** Hover (or tap / keyboard focus) shows the exact value above the mark. */
function Tip({ text, className, style, children }: { text: string; className?: string; style?: React.CSSProperties; children?: React.ReactNode }) {
  return (
    <div tabIndex={0} aria-label={text} className={cn("group outline-none", className)} style={style}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap border border-line-strong bg-raised px-2 py-1 font-mono text-[11px] text-ink opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 group-focus:visible group-focus:opacity-100"
      >
        {text}
      </span>
    </div>
  );
}

export interface LegendItem {
  label: string;
  color: string;
  value?: string;
}

function Legend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-dim">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: it.color }} />
          {it.label}
          {it.value !== undefined && <span className="num text-ink">{it.value}</span>}
        </li>
      ))}
    </ul>
  );
}

export function ChartCard({ title, note, children, className }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <figure className={cn("min-w-0 border border-line bg-bg/40 p-4", className)}>
      <figcaption className="mb-4">
        <p className="label text-ink">{title}</p>
        {note && <p className="mt-1 text-xs leading-relaxed text-faint">{note}</p>}
      </figcaption>
      {children}
    </figure>
  );
}

/* --------------------------------------------------------- horizontal bars */

export interface BarDatum {
  label: string;
  value: number | null;
  /** Shown after the value, e.g. "/5" or " wpm". */
  unit?: string;
}

/**
 * One bar per answer on a fixed scale, with an optional shaded "good range".
 * A missing value shows as "–", never as a zero-length bar.
 */
export function BarChart({ data, max, band, ticks }: { data: BarDatum[]; max: number; band?: [number, number]; ticks?: number[] }) {
  const at = (v: number) => Math.max(0, Math.min(100, (v / max) * 100));
  return (
    <div>
      <div className="space-y-2.5">
        {data.map((d) => (
          <div key={d.label} className="grid grid-cols-[2.25rem_1fr_3.75rem] items-center gap-3">
            <span className="num text-xs text-dim">{d.label}</span>
            <div className="relative h-5">
              <div className="absolute inset-y-0 left-0 w-px bg-line-strong" />
              {band && <div className="absolute inset-y-0 bg-accent/10" style={{ left: `${at(band[0])}%`, width: `${at(band[1]) - at(band[0])}%` }} />}
              {d.value !== null && d.value > 0 && (
                <Tip text={`${d.label}: ${d.value}${d.unit ?? ""}`} className="absolute inset-y-0 left-0 flex items-center" style={{ width: `${at(d.value)}%` }}>
                  <div className="h-2.5 w-full rounded-r-[4px]" style={{ background: ACCENT }} />
                </Tip>
              )}
            </div>
            <span className="num text-right text-xs text-ink">{d.value === null ? "–" : `${d.value}${d.unit ?? ""}`}</span>
          </div>
        ))}
      </div>
      {ticks && (
        <div className="grid grid-cols-[2.25rem_1fr_3.75rem] gap-3">
          <span />
          <div className="relative mt-1.5 h-4 font-mono text-[10px] text-faint">
            {ticks.map((t) => (
              <span key={t} className="absolute -translate-x-1/2 first:translate-x-0" style={{ left: `${at(t)}%` }}>
                {t}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------- stacked bars */

export interface StackRow {
  label: string;
  parts: number[];
}

/** Counts per answer split into the same few parts; 2px gaps between parts. */
export function StackedBars({ rows, parts }: { rows: StackRow[]; parts: string[] }) {
  const max = Math.max(1, ...rows.map((r) => r.parts.reduce((a, b) => a + b, 0)));
  return (
    <div>
      <div className="space-y-2.5">
        {rows.map((r) => {
          const total = r.parts.reduce((a, b) => a + b, 0);
          return (
            <div key={r.label} className="grid grid-cols-[2.25rem_1fr_2.5rem] items-center gap-3">
              <span className="num text-xs text-dim">{r.label}</span>
              <div className="relative flex h-5 items-center">
                <div className="absolute inset-y-0 left-0 w-px bg-line-strong" />
                <div className="flex h-2.5 gap-0.5" style={{ width: `${(total / max) * 100}%` }}>
                  {r.parts.map((n, i) =>
                    n > 0 ? (
                      <Tip
                        key={i}
                        text={`${r.label} · ${parts[i]}: ${n}`}
                        className="relative h-full last:rounded-r-[4px]"
                        style={{ flexGrow: n, flexBasis: 0, background: SERIES[i] }}
                      />
                    ) : null,
                  )}
                </div>
              </div>
              <span className="num text-right text-xs text-ink">{total}</span>
            </div>
          );
        })}
      </div>
      <Legend
        items={parts.map((p, i) => ({ label: p, color: SERIES[i], value: String(rows.reduce((a, r) => a + (r.parts[i] ?? 0), 0)) }))}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ donut */

export interface Slice {
  label: string;
  value: number;
}

/**
 * Parts of one whole (at most four). A 2px panel-coloured gap separates slices,
 * and the legend repeats every share as text, so colour is never the only cue.
 */
export function Donut({ slices, centre, centreNote, format = (v, total) => `${Math.round((v / total) * 100)}%` }: {
  slices: Slice[];
  centre: string;
  centreNote: string;
  format?: (v: number, total: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const total = slices.reduce((a, s) => a + s.value, 0);
  const R = 42;
  const C = 2 * Math.PI * R;
  let offset = 0;
  const shown = slices.filter((s) => s.value > 0).length;
  const active = hover !== null ? slices[hover] : null;
  return (
    <div className="flex flex-col items-center gap-2 sm:flex-row sm:items-center sm:gap-6">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={slices.map((s) => `${s.label} ${format(s.value, total || 1)}`).join(", ")}>
          <circle cx="50" cy="50" r={R} fill="none" stroke="var(--color-raised)" strokeWidth="12" />
          {total > 0 &&
            slices.map((s, i) => {
              if (s.value <= 0) return null;
              const len = (s.value / total) * C;
              const gap = shown > 1 ? Math.min(1.2, len / 2) : 0;
              const el = (
                <circle
                  key={s.label}
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke={SERIES[i]}
                  strokeWidth={hover === i ? 14 : 12}
                  strokeDasharray={`${len - gap} ${C - len + gap}`}
                  strokeDashoffset={-offset}
                  className="cursor-pointer transition-[stroke-width] outline-none"
                  tabIndex={0}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                >
                  <title>{`${s.label}: ${format(s.value, total)}`}</title>
                </circle>
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="num text-xl text-ink">{active ? format(active.value, total) : centre}</span>
          <span className="max-w-[5.5rem] text-[10px] leading-tight text-dim">{active ? active.label : centreNote}</span>
        </div>
      </div>
      <ul className="grid w-full grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-1">
        {slices.map((s, i) => (
          <li
            key={s.label}
            className={cn("flex items-center gap-2 text-dim", hover === i && "text-ink")}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
          >
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: SERIES[i] }} />
            <span className="truncate">{s.label}</span>
            <span className="num ml-auto text-ink">{total ? format(s.value, total) : "–"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------- timeline line */

export interface TimelineSegment {
  /** e.g. "Q1". */
  label: string;
  /** 0-1 per point; null is a gap (no face found), drawn as a break, not a zero. */
  points: (number | null)[];
}

/**
 * One line across the whole interview, answers side by side with a divider and
 * their label. A dashed guide marks the 60% rule of thumb. Crosshair + value on hover.
 */
export function Timeline({ segments, secondsPerPoint, guide = 0.6 }: { segments: TimelineSegment[]; secondsPerPoint: number; guide?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const flat: { v: number | null; seg: number; i: number }[] = [];
  segments.forEach((s, seg) => s.points.forEach((v, i) => flat.push({ v, seg, i })));
  const n = flat.length;
  if (n < 2) return <p className="text-xs text-dim">Not enough camera time to draw a timeline.</p>;
  const W = 600;
  const H = 160;
  const x = (k: number) => (k / (n - 1)) * W;
  const y = (v: number) => H - v * H;

  // Break the line at gaps and at answer boundaries.
  const paths: string[] = [];
  let d = "";
  flat.forEach((p, k) => {
    const newSeg = k > 0 && flat[k - 1].seg !== p.seg;
    if (p.v === null || newSeg) {
      if (d) paths.push(d);
      d = "";
    }
    if (p.v !== null) d += `${d ? "L" : "M"}${x(k).toFixed(1)},${y(p.v).toFixed(1)}`;
  });
  if (d) paths.push(d);

  const starts = segments.map((_, seg) => flat.findIndex((p) => p.seg === seg));
  const h = hover !== null ? flat[hover] : null;

  return (
    <div>
      <div className="grid grid-cols-[2.25rem_1fr] gap-2">
        <div className="relative font-mono text-[10px] text-faint">
          {[1, 0.6, 0].map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - v) * 100}%` }}>
              {Math.round(v * 100)}%
            </span>
          ))}
        </div>
        <div
          className="relative h-40 touch-none"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))));
          }}
          onPointerLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label="Share of time facing the screen through the interview">
            <line x1="0" x2={W} y1={H} y2={H} stroke="var(--color-line-strong)" vectorEffect="non-scaling-stroke" />
            <line x1="0" x2={W} y1={y(guide)} y2={y(guide)} stroke="var(--color-dim)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            {starts.slice(1).map((k, i) => (
              <line key={i} x1={x(k - 0.5)} x2={x(k - 0.5)} y1="0" y2={H} stroke="var(--color-line-strong)" vectorEffect="non-scaling-stroke" />
            ))}
            {paths.map((p, i) => (
              <path key={i} d={p} fill="none" stroke={ACCENT} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            ))}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} stroke="var(--color-ink)" strokeOpacity="0.4" vectorEffect="non-scaling-stroke" />}
          </svg>
          {h && h.v !== null && (
            <span
              className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
              style={{ left: `${(hover! / (n - 1)) * 100}%`, top: `${(1 - h.v) * 100}%`, background: ACCENT, borderColor: SURFACE }}
            />
          )}
          {h && (
            <span
              className="pointer-events-none absolute -top-7 z-10 -translate-x-1/2 whitespace-nowrap border border-line-strong bg-raised px-2 py-1 font-mono text-[11px] text-ink"
              style={{ left: `${Math.max(12, Math.min(88, (hover! / (n - 1)) * 100))}%` }}
            >
              {segments[h.seg].label} · {h.i * secondsPerPoint}-{(h.i + 1) * secondsPerPoint}s · {h.v === null ? "face not found" : `${Math.round(h.v * 100)}% facing`}
            </span>
          )}
        </div>
      </div>
      <div className="relative ml-[2.75rem] mt-1.5 h-4 font-mono text-[10px] text-faint">
        {segments.map((s, seg) => {
          const end = seg + 1 < starts.length ? starts[seg + 1] - 1 : n - 1;
          return (
            <span key={s.label} className="absolute -translate-x-1/2" style={{ left: `${(((starts[seg] + end) / 2) / (n - 1)) * 100}%` }}>
              {s.label}
            </span>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-faint">
        <span aria-hidden className="mr-1.5 inline-block w-4 border-t border-dashed border-dim align-middle" />
        {Math.round(guide * 100)}% guide · one point per {secondsPerPoint} seconds
      </p>
    </div>
  );
}
