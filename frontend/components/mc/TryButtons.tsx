"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, demoLogin, demoStatus, type DemoRole } from "@/lib/api";
import { makeSession, ROLE_HOME, saveSession } from "@/lib/session";
import { cn } from "@/lib/utils";

const ROLES: { role: DemoRole; label: string }[] = [
  { role: "recruiter", label: "Try as Recruiter" },
  { role: "coordinator", label: "Try as Coordinator" },
];

const btn =
  "inline-flex h-10 items-center justify-center border border-line-strong px-4 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-50";

/**
 * Try without an account. Student: score your own resume as a guest (no AI).
 * Recruiter / coordinator: a read-only demo with sample data, shown only when
 * the API says the demo is switched on.
 */
export default function TryButtons({ className }: { className?: string }) {
  const router = useRouter();
  const [demoOn, setDemoOn] = useState(false);
  const [busy, setBusy] = useState<DemoRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    demoStatus().then(
      (s) => alive && setDemoOn(s.enabled),
      () => alive && setDemoOn(false),
    );
    return () => {
      alive = false;
    };
  }, []);

  const start = async (role: DemoRole) => {
    setBusy(role);
    setError(null);
    try {
      const res = await demoLogin(role);
      saveSession(makeSession(res.access_token, res.user, res.expires_in));
      router.push(ROLE_HOME[res.user.role]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The demo could not start. Please try again.");
      setBusy(null);
    }
  };

  return (
    <div className={className}>
      <p className="label mb-3">Try it without an account</p>
      <div className="flex flex-wrap gap-2">
        <Link href="/try" className={cn(btn, "border-accent text-accent")}>
          Try as Student
        </Link>
        {demoOn &&
          ROLES.map(({ role, label }) => (
            <button key={role} type="button" disabled={busy !== null} onClick={() => void start(role)} className={btn}>
              {busy === role ? "Opening…" : label}
            </button>
          ))}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
