"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "./api";

interface ApiState<T> {
  data?: T;
  error?: string;
}

/**
 * Load data from the API when `key` changes. Keeps the previous data while
 * reloading (no flicker) and ignores responses that arrive after unmount.
 * `loading` is true only for the very first load.
 */
export function useApi<T>(fetcher: () => Promise<T>, key: string) {
  const [state, setState] = useState<ApiState<T>>({});
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    fetcher().then(
      (data) => alive && setState({ data }),
      (err: unknown) => alive && setState((s) => ({ ...s, error: err instanceof ApiError ? err.message : "Could not load data." })),
    );
    return () => {
      alive = false;
    };
    // `fetcher` is recreated every render; `key` says when the request really changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: state.data, error: state.error, loading: state.data === undefined && !state.error, reload };
}
