"use client";

import Panel from "@/components/mc/Panel";
import StatTile, { StatRow } from "@/components/mc/StatTile";
import { usageStats } from "@/lib/api";
import { useApi } from "@/lib/useApi";

/** How many people used HireIQ. Real numbers only: demo accounts are left out by the API. */
export default function UsagePanel() {
  const stats = useApi(usageStats, "usage-stats");
  const s = stats.data;
  return (
    <Panel index="00" title="Usage" aside="real visitors only" className="mt-4" flush>
      <StatRow className="grid-cols-2 border-0 md:grid-cols-4">
        <StatTile label="Unique visitors" value={s?.unique_visitors} accent note={s ? `${s.visitors_last_7_days} in the last 7 days` : undefined} />
        <StatTile label="Guest checks" value={s?.guest_checks} note={s ? `by ${s.guest_visitors} visitors, no account` : undefined} />
        <StatTile label="Student sign-ups" value={s?.student_accounts} note={s ? `${s.students_with_resume} saved a resume` : undefined} />
        <StatTile label="Demo visitors" value={s?.demo_visitors} note={s ? `${s.analyses_by_students} full analyses by students` : undefined} />
      </StatRow>
      {stats.error && <p className="p-4 text-xs text-faint">{stats.error}</p>}
      <p className="border-t border-line px-4 py-3 text-[11px] text-faint">
        Visitors are counted by a random browser id (no name, email or IP), so one person on two devices counts twice.
      </p>
    </Panel>
  );
}
