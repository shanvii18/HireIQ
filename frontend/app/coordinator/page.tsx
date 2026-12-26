"use client";

import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import OpeningForm, { SkillChips } from "@/components/coordinator/OpeningForm";
import { CompanyForm, RecruiterForm } from "@/components/coordinator/SmallForms";
import UsagePanel from "@/components/coordinator/UsagePanel";
import { Button } from "@/components/mc/Button";
import Panel from "@/components/mc/Panel";
import RequireRole from "@/components/mc/RequireRole";
import StatTile, { StatRow } from "@/components/mc/StatTile";
import StatusTag from "@/components/mc/StatusTag";
import { ApiError } from "@/lib/api";
import { api, eligibilitySummary, formatCtc, type Company, type Opening } from "@/lib/placement";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/utils";

export default function CoordinatorPage() {
  return (
    <RequireRole roles={["coordinator"]}>
      {(session) => <Console demo={Boolean(session.user.demo)} />}
    </RequireRole>
  );
}

function Console({ demo }: { demo: boolean }) {
  const overview = useApi(api.overview, "overview");
  const companies = useApi(api.companies, "companies");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const list = companies.data ?? [];
  const selected = list.find((c) => c.id === selectedId) ?? list[0] ?? null;
  const refreshAll = () => {
    overview.reload();
    companies.reload();
  };
  const o = overview.data;
  const batches = Object.entries(o?.students_by_batch ?? {});

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <p className="label">
        Mode <span className="text-accent">03</span>
        <span className="px-1.5 text-faint">/</span>Coordinator
      </p>
      <h1 className="display mt-4 text-[clamp(3rem,7vw,6rem)]">Placement control</h1>

      <StatRow className="mt-10 grid-cols-2 md:grid-cols-5">
        <StatTile label="Companies" value={o?.companies} />
        <StatTile label="Open roles" value={o?.open_openings} accent note={o ? `${o.closed_openings} closed` : undefined} />
        <StatTile label="Students" value={o?.students} note={batches.map(([b, n]) => `${b}: ${n}`).join(" · ") || undefined} />
        <StatTile label="Resumes on file" value={o?.students_with_resume} note={o && o.students ? `${Math.round((o.students_with_resume / o.students) * 100)}% of students` : undefined} />
        <StatTile label="Recruiters" value={o?.recruiters} />
      </StatRow>
      {!demo && <UsagePanel />}
      {(overview.error || companies.error) && (
        <p role="alert" className="mt-4 text-sm text-bad">{overview.error ?? companies.error}</p>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[20rem_1fr]">
        {/* Company list */}
        <Panel
          index="01"
          title="Companies"
          aside={
            <button type="button" onClick={() => setAdding((a) => !a)} className="flex items-center gap-1 text-accent hover:text-ink">
              {adding ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {adding ? "Cancel" : "Add"}
            </button>
          }
          flush
          className="self-start"
        >
          {adding && (
            <div className="border-b border-line p-4">
              <CompanyForm
                onCreated={() => {
                  setAdding(false);
                  refreshAll();
                }}
              />
            </div>
          )}
          {companies.loading ? (
            <p className="label p-4">Loading…</p>
          ) : list.length === 0 ? (
            <p className="p-4 text-sm text-dim">No companies yet. Add the first one visiting campus.</p>
          ) : (
            <ul className="divide-y divide-line">
              {list.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors",
                      selected?.id === c.id ? "bg-raised" : "hover:bg-raised/60",
                    )}
                  >
                    <span className="min-w-0">
                      <span className={cn("block truncate text-sm", selected?.id === c.id ? "text-accent" : "text-ink")}>{c.name}</span>
                      <span className="block truncate text-xs text-faint">{c.industry || "—"}</span>
                    </span>
                    <span className="num shrink-0 text-xs text-dim">{c.open_openings} open</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {selected ? <CompanyDetail key={selected.id} company={selected} onChanged={refreshAll} /> : <EmptyDetail />}
      </div>
    </main>
  );
}

function EmptyDetail() {
  return (
    <div className="flex min-h-80 items-center justify-center border border-dashed border-line-strong p-10 text-center">
      <div>
        <p className="display text-4xl text-line-strong">No company selected</p>
        <p className="mt-3 text-sm text-dim">Add a company on the left, then post its roles here.</p>
      </div>
    </div>
  );
}

function CompanyDetail({ company, onChanged }: { company: Company; onChanged: () => void }) {
  const openings = useApi(() => api.openings({ company_id: company.id }), `openings-${company.id}`);
  const staff = useApi(api.staff, "staff");
  const [posting, setPosting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const recruiters = (staff.data ?? []).filter((u) => u.role === "recruiter" && u.company_id === company.id);

  const run = async (action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await action();
      openings.reload();
      onChanged();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Action failed.");
    }
  };

  return (
    <div className="min-w-0 space-y-4">
      <Panel
        index="02"
        title={company.name}
        aside={
          <button
            type="button"
            onClick={() => window.confirm(`Delete ${company.name}?`) && run(() => api.deleteCompany(company.id))}
            className="flex items-center gap-1 text-dim hover:text-bad"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
        }
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="display text-5xl">{company.name}</p>
            <p className="mt-2 text-sm text-dim">
              {company.industry || "Industry not set"}
              {company.website && (
                <>
                  {" · "}
                  <a href={company.website} target="_blank" rel="noreferrer noopener" className="text-accent underline-offset-4 hover:underline">
                    {company.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                  </a>
                </>
              )}
            </p>
          </div>
          <Button variant={posting ? "ghost" : "primary"} onClick={() => setPosting((p) => !p)}>
            {posting ? "Close form" : "+ Post a role"}
          </Button>
        </div>
        {actionError && <p role="alert" className="mt-4 text-sm text-bad">{actionError}</p>}
      </Panel>

      {posting && (
        <Panel index="03" title="New opening" aside={company.name}>
          <OpeningForm
            companyId={company.id}
            onCreated={() => {
              setPosting(false);
              openings.reload();
              onChanged();
            }}
          />
        </Panel>
      )}

      <Panel index="04" title="Openings" aside={<span className="num">{openings.data?.length ?? 0}</span>} flush>
        {openings.loading ? (
          <p className="label p-5">Loading…</p>
        ) : openings.data && openings.data.length ? (
          <ul className="divide-y divide-line">
            {openings.data.map((op) => (
              <OpeningRow key={op.id} opening={op} onAction={run} />
            ))}
          </ul>
        ) : (
          <p className="p-5 text-sm text-dim">No roles posted yet.</p>
        )}
      </Panel>

      <Panel index="05" title="Recruiter logins" aside={<span className="num">{recruiters.length}</span>}>
        {recruiters.length > 0 && (
          <ul className="mb-6 divide-y divide-line border-y border-line">
            {recruiters.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                <span className="text-ink">{r.name}</span>
                <span className="num truncate text-xs text-dim">{r.email}</span>
              </li>
            ))}
          </ul>
        )}
        <RecruiterForm companyId={company.id} onCreated={staff.reload} />
      </Panel>
    </div>
  );
}

function OpeningRow({ opening, onAction }: { opening: Opening; onAction: (a: () => Promise<unknown>) => void }) {
  const [open, setOpen] = useState(false);
  const isOpen = opening.status === "open";
  return (
    <li className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <button type="button" onClick={() => setOpen((v) => !v)} className="min-w-0 text-left" aria-expanded={open}>
          <p className="text-lg font-semibold tracking-tight text-ink hover:text-accent">{opening.title}</p>
          <p className="label mt-1.5 normal-case tracking-normal">
            {opening.employment_type} · {opening.location || "Location TBD"} · <span className="num text-ink">{formatCtc(opening.ctc_lpa)}</span>
          </p>
          <p className="mt-1 text-xs text-faint">{eligibilitySummary(opening.eligibility)}</p>
        </button>
        <div className="flex items-center gap-3">
          {isOpen ? <StatusTag tone="good">Open</StatusTag> : <span className="border border-line-strong px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.12em] text-dim">Closed</span>}
          <button
            type="button"
            onClick={() => onAction(() => api.setOpeningStatus(opening.id, isOpen ? "closed" : "open"))}
            className="font-mono text-[11px] uppercase tracking-[0.12em] text-dim hover:text-ink"
          >
            {isOpen ? "Close" : "Reopen"}
          </button>
          <button
            type="button"
            aria-label={`Delete ${opening.title}`}
            onClick={() => window.confirm(`Delete "${opening.title}"?`) && onAction(() => api.deleteOpening(opening.id))}
            className="text-dim hover:text-bad"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="mt-4">
        <SkillChips skills={opening.required_skills} />
      </div>
      {open && <p className="mt-4 whitespace-pre-line border-l border-line-strong pl-4 text-sm leading-relaxed text-dim">{opening.jd_text}</p>}
    </li>
  );
}
