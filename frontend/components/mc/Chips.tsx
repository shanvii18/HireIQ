import { cn } from "@/lib/utils";

/** Multi-select as a row of toggle buttons (each one announces its pressed state). */
export default function Chips({
  label,
  options,
  value,
  onChange,
  hint,
  disabled = false,
}: {
  label: string;
  options: readonly string[];
  value: string[];
  onChange: (next: string[]) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const toggle = (opt: string) =>
    onChange(value.includes(opt) ? value.filter((v) => v !== opt) : options.filter((o) => o === opt || value.includes(o)));

  return (
    <fieldset disabled={disabled}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <legend className="label">{label}</legend>
        {hint && <span className="font-mono text-[10px] text-faint">{hint}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const on = value.includes(opt);
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(opt)}
              className={cn(
                "h-8 border px-3 font-mono text-[11px] uppercase tracking-[0.1em] transition-colors",
                on ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-dim hover:border-dim hover:text-ink",
              )}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
