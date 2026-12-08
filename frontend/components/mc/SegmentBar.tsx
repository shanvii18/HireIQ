import { cn } from "@/lib/utils";

export interface Segment {
  label: string;
  value: number;
  /** Tailwind background class, e.g. "bg-accent". */
  fill: string;
  /** Text colour that is readable on that fill. */
  ink: string;
}

/**
 * One whole split into a few parts, read at a glance (used instead of a 2-slice
 * pie). Parts sit on one line with a 2px gap; a count is printed on a block only
 * when the block is wide enough, and a legend always names the parts.
 */
export default function SegmentBar({ segments, height = "h-10" }: { segments: Segment[]; height?: string }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  if (total === 0) {
    return <div className={cn("flex items-center justify-center border border-dashed border-line text-xs text-dim", height)}>No data</div>;
  }
  return (
    <div>
      <div className={cn("flex w-full gap-0.5", height)}>
        {segments
          .filter((s) => s.value > 0)
          .map((s) => {
            const pct = (s.value / total) * 100;
            return (
              <div
                key={s.label}
                className={cn("flex items-center px-2 first:rounded-l-[2px] last:rounded-r-[2px]", s.fill)}
                style={{ width: `${pct}%` }}
                title={`${s.label}: ${s.value} (${Math.round(pct)}%)`}
              >
                {pct >= 12 && <span className={cn("num text-sm font-semibold", s.ink)}>{s.value}</span>}
              </div>
            );
          })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-dim">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span aria-hidden className={cn("h-2.5 w-2.5", s.fill)} />
            {s.label}
            <span className="num text-ink">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
