import Link from "next/link";
import { cn } from "@/lib/utils";

type Variant = "primary" | "ghost";

const styles: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-ink hover:bg-ink disabled:bg-line-strong disabled:text-dim",
  ghost:
    "border border-line-strong text-ink hover:border-accent hover:text-accent disabled:text-faint disabled:hover:border-line-strong",
};

const base =
  "group inline-flex h-11 items-center justify-center gap-3 px-5 font-mono text-xs font-semibold uppercase tracking-[0.14em] transition-colors disabled:cursor-not-allowed";

interface CommonProps {
  variant?: Variant;
  className?: string;
  children: React.ReactNode;
}

/** Arrow that nudges right on hover. */
export function Arrow() {
  return (
    <span aria-hidden className="transition-transform group-hover:translate-x-1 group-disabled:translate-x-0">
      →
    </span>
  );
}

export function ButtonLink({ href, variant = "primary", className, children }: CommonProps & { href: string }) {
  return (
    <Link href={href} className={cn(base, styles[variant], className)}>
      {children}
    </Link>
  );
}

export function Button({
  variant = "primary",
  className,
  children,
  ...rest
}: CommonProps & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={cn(base, styles[variant], className)} {...rest}>
      {children}
    </button>
  );
}
