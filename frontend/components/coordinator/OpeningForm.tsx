"use client";

import { useEffect, useState } from "react";
import { Arrow, Button } from "@/components/mc/Button";
import Chips from "@/components/mc/Chips";
import { FormError, SelectField, TextAreaField, TextField } from "@/components/mc/Field";
import { ApiError } from "@/lib/api";
import { BRANCHES, MIN_JD_FOR_OPENING, validateOpening, type OpeningForm as Form } from "@/lib/forms";
import { api, EMPLOYMENT_TYPES, type RequiredSkill } from "@/lib/placement";
import { cn } from "@/lib/utils";

const PREVIEW_DELAY_MS = 600;

/** Skills the backend would extract from this JD, refreshed shortly after typing stops. */
function useSkillPreview(jd: string): RequiredSkill[] | null {
  const [skills, setSkills] = useState<RequiredSkill[] | null>(null);
  useEffect(() => {
    const text = jd.trim();
    if (text.length < MIN_JD_FOR_OPENING) return;
    let alive = true;
    const id = setTimeout(() => {
      api.previewSkills(text).then((s) => alive && setSkills(s)).catch(() => alive && setSkills(null));
    }, PREVIEW_DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [jd]);
  return jd.trim().length < MIN_JD_FOR_OPENING ? null : skills;
}

export function SkillChips({ skills }: { skills: RequiredSkill[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {skills.map((s) => (
        <li
          key={s.skill}
          className={cn(
            "border px-2 py-0.5 font-mono text-[11px]",
            s.weight > 1 ? "border-accent/50 bg-accent/10 text-accent" : "border-line-strong text-dim",
          )}
        >
          {s.skill}
          {s.weight > 1 && <span className="ml-1 opacity-70">×2</span>}
        </li>
      ))}
    </ul>
  );
}

export default function OpeningForm({ companyId, onCreated }: { companyId: string; onCreated: () => void }) {
  const [form, setForm] = useState<Form>({
    title: "",
    employment_type: "Full-time",
    location: "",
    ctc_lpa: "",
    jd_text: "",
    branches: [],
    min_cgpa: "",
    batch_year: String(new Date().getFullYear() + 1),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const skills = useSkillPreview(form.jd_text);

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateOpening(companyId, form);
    if (!result.ok) return setError(result.error);
    setBusy(true);
    setError(null);
    try {
      await api.createOpening(result.value);
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the opening.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-5 md:grid-cols-2">
      <TextField className="md:col-span-2" label="Role title" placeholder="Software Development Engineer" value={form.title} onChange={set("title")} disabled={busy} required />
      <SelectField label="Type" options={EMPLOYMENT_TYPES.map((t) => ({ value: t, label: t }))} value={form.employment_type} onChange={set("employment_type")} disabled={busy} />
      <TextField label="Location" placeholder="Bengaluru / Remote" value={form.location} onChange={set("location")} disabled={busy} />
      <TextField label="CTC" hint="LPA · optional" type="number" step="0.1" min={0} value={form.ctc_lpa} onChange={set("ctc_lpa")} disabled={busy} />
      <div className="grid grid-cols-2 gap-5">
        <TextField label="Min CGPA" hint="0 = none" type="number" step="0.1" min={0} max={10} value={form.min_cgpa} onChange={set("min_cgpa")} disabled={busy} />
        <TextField label="Batch" type="number" min={2000} max={2100} value={form.batch_year} onChange={set("batch_year")} disabled={busy} required />
      </div>
      <div className="md:col-span-2">
        <Chips
          label="Eligible branches"
          hint={form.branches.length ? `${form.branches.length} selected` : "none selected = all branches"}
          options={BRANCHES}
          value={form.branches}
          onChange={(branches) => setForm((f) => ({ ...f, branches }))}
          disabled={busy}
        />
      </div>
      <TextAreaField
        className="md:col-span-2"
        label="Job description"
        hint={`${form.jd_text.trim().length} chars`}
        placeholder="Paste the full JD. Lines with must / required / strong count double."
        value={form.jd_text}
        onChange={set("jd_text")}
        disabled={busy}
        rows={9}
      />
      <div className="border border-dashed border-line-strong p-4 md:col-span-2">
        <p className="label mb-3">
          Skills HireIQ will score on{" "}
          {skills && <span className="num text-ink">· {skills.length}</span>}
        </p>
        {skills === null ? (
          <p className="text-sm text-faint">Appears once the JD is at least {MIN_JD_FOR_OPENING} characters.</p>
        ) : skills.length ? (
          <SkillChips skills={skills} />
        ) : (
          <p className="text-sm text-warn">No known skills found. Students will be matched on text similarity only.</p>
        )}
      </div>
      <div className="space-y-3 md:col-span-2">
        <FormError>{error}</FormError>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Publishing…" : <>Publish opening <Arrow /></>}
        </Button>
      </div>
    </form>
  );
}
