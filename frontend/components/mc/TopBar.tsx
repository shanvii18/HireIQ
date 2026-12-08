"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { checkHealth } from "@/lib/api";
import { clearSession, ROLE_HOME, ROLE_LABEL } from "@/lib/session";
import { useSession } from "@/lib/useSession";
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

/** Signed-in user (name, role, sign out) or a sign-in link. Renders nothing until known. */
function Account() {
  const session = useSession();
  const router = useRouter();
  if (session === undefined) return null;
  if (session === null) {
    return (
      <Link href="/login" className="border border-line-strong px-3 py-1 text-ink transition-colors hover:border-accent hover:text-accent">
        Sign in
      </Link>
    );
  }
  const { user } = session;
  return (
    <div className="flex items-center gap-3">
      <Link href={ROLE_HOME[user.role]} className="flex items-center gap-2 text-ink hover:text-accent">
        <span className="hidden max-w-[14ch] truncate normal-case tracking-normal lg:inline">{user.name}</span>
        <span className="border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-accent">{ROLE_LABEL[user.role]}</span>
      </Link>
      <button
        type="button"
        onClick={() => {
          clearSession();
          router.push("/");
        }}
        className="text-dim transition-colors hover:text-bad"
      >
        Sign out
      </button>
    </div>
  );
}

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
          <span className="hidden items-center gap-2 sm:flex" role="status" aria-live="polite">
            <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", apiStyle[api].dot)} />
            {apiStyle[api].text}
          </span>
          <span className="num hidden w-[8.5ch] text-right text-ink sm:block" suppressHydrationWarning>
            {clock ?? "--:--:--"}
          </span>
          <span className="hidden text-faint md:block">IST</span>
          <span aria-hidden className="hidden h-4 w-px bg-line sm:block" />
          <Account />
        </div>
      </div>
    </header>
  );
}
