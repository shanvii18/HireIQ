"use client";

import { useState } from "react";
import { Arrow, Button } from "@/components/mc/Button";
import { FormError, TextField } from "@/components/mc/Field";
import { ApiError } from "@/lib/api";
import { api } from "@/lib/placement";

function useSubmit(action: () => Promise<unknown>, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

export function CompanyForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [website, setWebsite] = useState("");
  const { busy, error, submit } = useSubmit(
    () =>
      api.createCompany({
        name: name.trim(),
        industry: industry.trim(),
        description: "",
        ...(website.trim() ? { website: website.trim() } : {}),
      }),
    onCreated,
  );
  return (
    <form onSubmit={submit} className="space-y-4">
      <TextField label="Company name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
      <TextField label="Industry" hint="optional" placeholder="Fintech, SaaS, Consulting…" value={industry} onChange={(e) => setIndustry(e.target.value)} disabled={busy} />
      <TextField label="Website" hint="optional" type="url" placeholder="https://" value={website} onChange={(e) => setWebsite(e.target.value)} disabled={busy} />
      <FormError>{error}</FormError>
      <Button type="submit" disabled={busy} className="w-full">
        {busy ? "Adding…" : <>Add company <Arrow /></>}
      </Button>
    </form>
  );
}

export function RecruiterForm({ companyId, onCreated }: { companyId: string; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(
    () => api.createStaff({ name: name.trim(), email: email.trim(), password, role: "recruiter", company_id: companyId }),
    () => {
      setName("");
      setEmail("");
      setPassword("");
      onCreated();
    },
  );
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3 sm:items-end">
      <TextField label="Name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
      <TextField label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
      <TextField label="Temp password" hint="share privately" type="text" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} autoComplete="off" />
      <div className="space-y-3 sm:col-span-3">
        <FormError>{error}</FormError>
        <Button type="submit" variant="ghost" disabled={busy}>
          {busy ? "Creating…" : <>Create recruiter login <Arrow /></>}
        </Button>
      </div>
    </form>
  );
}
