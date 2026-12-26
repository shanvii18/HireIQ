"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { recordVisit } from "@/lib/api";
import { clearSession } from "@/lib/session";
import { useSession } from "@/lib/useSession";
import { firstVisitThisSession } from "@/lib/visitor";

/** Counts one visit per browser session (random id only) and shows the demo banner. */
export default function SiteNotices() {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (firstVisitThisSession()) recordVisit(pathname).catch(() => undefined);
    // Only the first page of a session is counted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!session?.user.demo) return null;
  return (
    <div role="status" className="border-b border-warn/40 bg-warn/10">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-warn">
          Demo: sample data · read-only · nothing you see is a real student or company
        </p>
        <button
          type="button"
          onClick={() => {
            clearSession();
            router.push("/");
          }}
          className="border border-warn/60 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-warn hover:bg-warn hover:text-bg"
        >
          Exit demo
        </button>
      </div>
    </div>
  );
}
