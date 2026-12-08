"use client";

import RequireRole from "@/components/mc/RequireRole";

/** Every page under /student needs a signed-in student. */
export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return <RequireRole roles={["student"]}>{() => children}</RequireRole>;
}
