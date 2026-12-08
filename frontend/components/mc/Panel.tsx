import { cn } from "@/lib/utils";

/** Four small corner brackets that frame a panel like an instrument readout. */
function Corners() {
  const base = "pointer-events-none absolute h-2 w-2 border-line-strong";
  return (
    <>
      <span aria-hidden className={cn(base, "-left-px -top-px border-l border-t")} />
      <span aria-hidden className={cn(base, "-right-px -top-px border-r border-t")} />
      <span aria-hidden className={cn(base, "-bottom-px -left-px border-b border-l")} />
      <span aria-hidden className={cn(base, "-bottom-px -right-px border-b border-r")} />
    </>
  );
}

interface PanelProps {
  /** Short code shown in the accent colour, e.g. "01". */
  index?: string;
  title?: string;
  /** Right side of the header: a count, a status tag, a control. */
  aside?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  /** No inner padding: for lists and grids that run edge to edge. */
  flush?: boolean;
  children: React.ReactNode;
}

/** The basic container of the console: hairline border, mono header, corner brackets. */
export default function Panel({ index, title, aside, className, bodyClassName, flush = false, children }: PanelProps) {
  return (
    <section className={cn("relative border border-line bg-panel/85", className)}>
      <Corners />
      {(title || aside) && (
        <header className="flex min-h-10 items-center justify-between gap-4 border-b border-line px-4 py-2">
          {title && (
            <h2 className="label">
              {index && <span className="text-accent">{index}</span>}
              {index && <span className="px-1.5 text-faint">/</span>}
              {title}
            </h2>
          )}
          {aside && <div className="label flex items-center gap-2">{aside}</div>}
        </header>
      )}
      <div className={cn(!flush && "p-4 sm:p-5", bodyClassName)}>{children}</div>
    </section>
  );
}
