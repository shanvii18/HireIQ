"use client";

import { useMemo, useSyncExternalStore } from "react";
import { parseReport, RESULT_STORAGE_KEY, type StoredReport } from "./report";

// localStorage is an external store: useSyncExternalStore reads it without a
// setState-in-effect, returns `undefined` during server render, and stays in
// sync if another tab runs a new analysis.
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}
const readStored = () => localStorage.getItem(RESULT_STORAGE_KEY);
const readOnServer = () => undefined;

/** The last report saved in this browser: undefined while loading, null if none or unreadable. */
export function useStoredReport(): StoredReport | null | undefined {
  const raw = useSyncExternalStore(subscribe, readStored, readOnServer);
  return useMemo(() => (raw === undefined ? undefined : parseReport(raw)), [raw]);
}
