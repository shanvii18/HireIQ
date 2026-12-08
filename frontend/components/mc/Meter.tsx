import { clampScore } from "@/lib/report";
import { cn } from "@/lib/utils";

interface MeterProps {
  label: string;
  value: number;
  /** Extra text after the label, e.g. the weight "× 0.6". */
  hint?: string;
  /** A vertical marker, e.g. the shortlist line at 50. */
  marker?: { at: number; label: string };
  /** Show 0 / 25 / 50 / 75 / 100 under the track. */
  ticks?: boolean;
  size?: "sm" | "lg";
}

/**
 * A single ratio against 0-100. A meter instead of a gauge or a pie: one bar on
 * a fixed scale is read faster and more exactly than an arc.
 */
export default function Meter({ label, value, hint, marker, ticks = false, size = "sm" }: MeterProps) {
  const v = clampScore(value);
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-sm text-ink">
          {label}
          {hint && <span className="ml-2 font-mono text-xs text-faint">{hint}</span>}
        </span>
        <span className={cn("num text-ink", size === "lg" ? "text-base" : "text-sm")}>{v.toFixed(1)}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
        className={cn("relative w-full bg-raised", size === "lg" ? "h-3" : "h-1.5")}
      >
        <div className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${v}%` }} />
        {marker && (
          <div className="absolute -inset-y-1.5 w-px bg-ink" style={{ left: `${marker.at}%` }} title={marker.label} />
        )}
      </div>
      {(ticks || marker) && (
        <div className="relative mt-1.5 h-4 font-mono text-[10px] text-faint">
          {ticks &&
            [0, 25, 50, 75, 100].map((t) => (
              <span
                key={t}
                className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full"
                style={{ left: `${t}%` }}
              >
                {t}
              </span>
            ))}
          {marker && !ticks && (
            <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${marker.at}%` }}>
              {marker.label}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
