import { Check, TriangleAlert, X } from "lucide-react";
import type { Tone } from "@/lib/report";
import { cn } from "@/lib/utils";

const toneStyle: Record<Tone, { cls: string; Icon: typeof Check }> = {
  good: { cls: "text-accent border-accent/40 bg-accent/10", Icon: Check },
  warn: { cls: "text-warn border-warn/40 bg-warn/10", Icon: TriangleAlert },
  bad: { cls: "text-bad border-bad/40 bg-bad/10", Icon: X },
};

/** Status is never colour alone: every tag carries an icon and a text label. */
export default function StatusTag({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  const { cls, Icon } = toneStyle[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.12em]",
        cls,
        className,
      )}
    >
      <Icon aria-hidden className="h-3 w-3" strokeWidth={2.5} />
      {children}
    </span>
  );
}
