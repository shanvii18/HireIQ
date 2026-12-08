"use client";

import { useMemo, useSyncExternalStore } from "react";
import { parseSession, readSessionRaw, subscribeSession, type Session } from "./session";

/**
 * The current session, read from localStorage.
 * `undefined` = not known yet (server render / first paint), `null` = signed out.
 */
export function useSession(): Session | null | undefined {
  const raw = useSyncExternalStore(subscribeSession, readSessionRaw, () => undefined);
  return useMemo(() => (raw === undefined ? undefined : parseSession(raw)), [raw]);
}
