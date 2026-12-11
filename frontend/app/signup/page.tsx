"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthShell from "@/components/mc/AuthShell";
import { Arrow, Button } from "@/components/mc/Button";
import { FormError, SelectField, TextField } from "@/components/mc/Field";
import PasswordField from "@/components/mc/PasswordField";
import { ApiError, signup } from "@/lib/api";
import { BRANCHES, validateSignup, type SignupForm } from "@/lib/forms";
import { makeSession, saveSession } from "@/lib/session";

const thisYear = new Date().getFullYear();

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState<SignupForm>({
    name: "",
    email: "",
    password: "",
    branch: "CSE",
    batch_year: String(thisYear + 1),
    cgpa: "",
    roll_no: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof SignupForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateSignup(form);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await signup(result.value);
      saveSession(makeSession(res.access_token, res.user, res.expires_in));
      router.replace("/student");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-up failed. Please try again.");
      setBusy(false);
    }
  };

  return (
    <AuthShell
      kicker="Student sign-up"
      formTitle="New student"
      title={
        <>
          Join your
          <br />
          batch
        </>
      }
    >
      <form onSubmit={onSubmit} className="grid gap-5 sm:grid-cols-2">
        <TextField className="sm:col-span-2" label="Full name" autoComplete="name" required value={form.name} onChange={set("name")} disabled={busy} />
        <TextField className="sm:col-span-2" label="College email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} disabled={busy} />
        <PasswordField
          className="sm:col-span-2"
          label="Password"
          hint="min 8 chars"
          autoComplete="new-password"
          required
          minLength={8}
          value={form.password}
          onChange={set("password")}
          disabled={busy}
        />
        <SelectField label="Branch" options={BRANCHES.map((b) => ({ value: b, label: b }))} value={form.branch} onChange={set("branch")} disabled={busy} />
        <TextField label="Graduating" type="number" min={2000} max={2100} required value={form.batch_year} onChange={set("batch_year")} disabled={busy} />
        <TextField label="CGPA" hint="0-10" type="number" step="0.01" min={0} max={10} required value={form.cgpa} onChange={set("cgpa")} disabled={busy} />
        <TextField label="Roll no." hint="optional" value={form.roll_no} onChange={set("roll_no")} disabled={busy} />
        <div className="space-y-4 sm:col-span-2">
          <FormError>{error}</FormError>
          <Button type="submit" disabled={busy} className="h-12 w-full">
            {busy ? "Creating account…" : <>Create account <Arrow /></>}
          </Button>
          <p className="text-xs text-faint">
            Branch, graduating year and CGPA decide which drives you are eligible for. Recruiters see them, along with your
            resume, only if you are eligible for their role.{" "}
            <Link href="/privacy" className="text-accent underline-offset-4 hover:underline">
              How your data is used
            </Link>
          </p>
        </div>
      </form>
      <p className="mt-6 border-t border-line pt-5 text-sm text-dim">
        Already registered?{" "}
        <Link href="/login" className="text-accent underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
