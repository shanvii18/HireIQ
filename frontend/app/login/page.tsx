"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthShell from "@/components/mc/AuthShell";
import { Arrow, Button } from "@/components/mc/Button";
import { FormError, TextField } from "@/components/mc/Field";
import { ApiError, login } from "@/lib/api";
import { makeSession, ROLE_HOME, safeNext, saveSession } from "@/lib/session";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await login(email.trim(), password);
      saveSession(makeSession(res.access_token, res.user, res.expires_in));
      // Read ?next= at submit time (no useSearchParams, so the page stays fully static).
      const next = new URLSearchParams(window.location.search).get("next");
      router.replace(safeNext(next, ROLE_HOME[res.user.role]));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed. Please try again.");
      setBusy(false);
    }
  };

  return (
    <AuthShell
      kicker="Sign in"
      formTitle="Credentials"
      title={
        <>
          Back on
          <br />
          the console
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-5">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={busy}
          placeholder="you@college.edu"
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy}
        />
        <FormError>{error}</FormError>
        <Button type="submit" disabled={busy} className="h-12 w-full">
          {busy ? "Signing in…" : <>Sign in <Arrow /></>}
        </Button>
      </form>
      <p className="mt-6 border-t border-line pt-5 text-sm text-dim">
        Student without an account?{" "}
        <Link href="/signup" className="text-accent underline-offset-4 hover:underline">
          Create one
        </Link>
      </p>
    </AuthShell>
  );
}
