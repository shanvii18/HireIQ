"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn, UserPlus } from "lucide-react";
import AuthShell from "@/components/mc/AuthShell";
import { Arrow, Button } from "@/components/mc/Button";
import { FormError, TextField } from "@/components/mc/Field";
import PasswordField from "@/components/mc/PasswordField";
import TryButtons from "@/components/mc/TryButtons";
import { ApiError, login } from "@/lib/api";
import { makeSession, ROLE_HOME, safeNext, saveSession } from "@/lib/session";

/** Step 1 asks "have an account?"; step 2 is the sign-in form. New students go to /signup. */
export default function LoginPage() {
  const [step, setStep] = useState<"choose" | "signin">("choose");

  if (step === "choose") {
    return (
      <AuthShell
        kicker="Welcome"
        formTitle="Get started"
        title={
          <>
            Welcome to
            <br />
            HireIQ
          </>
        }
      >
        <div className="space-y-3">
          <ChoiceCard
            icon={<LogIn size={22} aria-hidden />}
            title="I have an account"
            body="Sign in with your email and password."
            onClick={() => setStep("signin")}
          />
          <ChoiceCard
            icon={<UserPlus size={22} aria-hidden />}
            title="I'm new here"
            body="Create a free student account in under a minute."
            href="/signup"
          />
        </div>
        <TryButtons className="mt-6 border-t border-line pt-5" />
        <p className="mt-6 border-t border-line pt-5 text-xs leading-relaxed text-faint">
          Recruiters and placement coordinators: your placement cell gives you a login. Choose{" "}
          <span className="text-dim">I have an account</span>.
        </p>
      </AuthShell>
    );
  }

  return <SignInForm onBack={() => setStep("choose")} />;
}

function ChoiceCard({
  icon,
  title,
  body,
  onClick,
  href,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  onClick?: () => void;
  href?: string;
}) {
  const className =
    "group flex w-full items-center gap-4 border border-line-strong bg-bg p-5 text-left transition-colors hover:border-accent focus-visible:border-accent focus-visible:outline-none";
  const inner = (
    <>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center border border-line text-accent">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-base text-ink">{title}</span>
        <span className="mt-0.5 block text-sm text-dim">{body}</span>
      </span>
      <span className="font-mono text-accent">
        <Arrow />
      </span>
    </>
  );
  return href ? (
    <Link href={href} className={className}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {inner}
    </button>
  );
}

function SignInForm({ onBack }: { onBack: () => void }) {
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
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={busy}
          placeholder="you@college.edu"
        />
        <PasswordField
          label="Password"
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
      <div className="mt-6 flex items-center justify-between gap-4 border-t border-line pt-5 text-sm text-dim">
        <button type="button" onClick={onBack} className="hover:text-accent">
          ← Back
        </button>
        <span>
          New student?{" "}
          <Link href="/signup" className="text-accent underline-offset-4 hover:underline">
            Create an account
          </Link>
        </span>
      </div>
    </AuthShell>
  );
}
