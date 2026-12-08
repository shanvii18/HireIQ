"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ROLE_HOME, ROLE_LABEL, type Role, type Session } from "@/lib/session";
import { useSession } from "@/lib/useSession";
import { ButtonLink } from "./Button";

interface RequireRoleProps {
  roles: Role[];
  children: (session: Session) => React.ReactNode;
}

/**
 * Client-side guard: signed-out visitors go to /login?next=<this page>; a
 * signed-in user with the wrong role sees a short explanation.
 *
 * This only decides what the browser shows. The API checks the token and role
 * on every request, so skipping this guard exposes nothing.
 */
export default function RequireRole({ roles, children }: RequireRoleProps) {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (session === null) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [session, router, pathname]);

  if (!session) {
    return <p className="label mx-auto max-w-7xl px-6 py-16">{session === null ? "Redirecting to sign in…" : "Loading…"}</p>;
  }

  if (!roles.includes(session.user.role)) {
    return (
      <main className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 py-24 sm:px-6">
        <p className="label">
          Access <span className="text-bad">denied</span>
        </p>
        <h1 className="display text-6xl">Not your console</h1>
        <p className="max-w-lg text-dim">
          This area is for {roles.map((r) => ROLE_LABEL[r].toLowerCase()).join(" or ")} accounts. You are signed in as a{" "}
          {ROLE_LABEL[session.user.role].toLowerCase()}.
        </p>
        <ButtonLink href={ROLE_HOME[session.user.role]}>Go to my console →</ButtonLink>
      </main>
    );
  }

  return <>{children(session)}</>;
}
