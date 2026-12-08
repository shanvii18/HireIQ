"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { checkHealth } from "@/lib/api";
import { cn } from "@/lib/utils";

type ApiState = "checking" | "online" | "offline";

const HEALTH_POLL_MS = 30_000;

const clockFormat = new Intl.DateTimeFormat("en-IN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "Asia/Kolkata",
});

/** Live backend status from GET /health, re-checked every 30 s. */
function useApiState(): ApiState {
  const [state, setState] = useState<ApiState>("checking");
  useEffect(() => {
    let alive = true;
    const run = async () => {
      const ok = await checkHealth();
      if (alive) setState(ok ? "online" : "offline");
    };
    void run();
    const id = setInterval(run, HEALTH_POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return state;
}

/** Clock rendered only after mount, so server and client HTML always match. */
function useClock(): string | null {
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setNow(clockFormat.format(new Date()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const apiStyle: Record<ApiState, { dot: string; text: string }> = {
  checking: { dot: "bg-dim animate-blink", text: "API · checking" },
  online: { dot: "bg-accent", text: "API · online" },
  offline: { dot: "bg-bad animate-blink", text: "API · offline" },
};

export default function TopBar() {
  const pathname = usePathname();
  const api = useApiState();
  const clock = useClock();
  const crumb = pathname === "/" ? "~" : `~${pathname}`;

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur-sm">
      <div className="mx-auto flex h-11 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/" className="flex items-center gap-2" aria-label="HireIQ home">
            <span aria-hidden className="h-3 w-3 bg-accent" />
            <span className="font-display text-[15px] font-extrabold uppercase tracking-wide [font-stretch:80%]">
              HireIQ
            </span>
          </Link>
          <span className="hidden truncate font-mono text-xs text-faint sm:block">{crumb}</span>
        </div>

        <div className="flex items-center gap-5 font-mono text-[11px] uppercase tracking-[0.12em] text-dim">
          <span className="flex items-center gap-2" role="status" aria-live="polite">
            <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", apiStyle[api].dot)} />
            {apiStyle[api].text}
          </span>
          <span className="num hidden w-[8.5ch] text-right text-ink sm:block" suppressHydrationWarning>
            {clock ?? "--:--:--"}
          </span>
          <span className="hidden text-faint md:block">IST</span>
        </div>
      </div>
    </header>
  );
}
