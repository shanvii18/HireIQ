import { cn } from "@/lib/utils";

/** One headline number with a mono label: the KPI row of a console. */
export default function StatTile({
  label,
  value,
  note,
  accent = false,
}: {
  label: string;
  value: number | string | undefined;
  note?: string;
  accent?: boolean;
}) {
  return (
    <div className="bg-panel p-5">
      <p className="label">{label}</p>
      <p className={cn("num mt-4 text-5xl font-semibold leading-none tracking-tight", accent ? "text-accent" : "text-ink")}>
        {value ?? <span className="text-faint">--</span>}
      </p>
      {note && <p className="mt-3 text-xs text-faint">{note}</p>}
    </div>
  );
}

/** Tiles in a row separated by hairlines. */
export function StatRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("grid gap-px border border-line bg-line", className)}>{children}</div>;
}
