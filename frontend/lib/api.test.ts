import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWithRetry, RETRY_DELAYS_MS } from "./api";

const ok = () => new Response("{}", { status: 200 });

describe("fetchWithRetry", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("retries quietly when no reply arrives, then succeeds", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    const pending = fetchWithRetry("/x", { method: "PUT" });
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]);
    expect((await pending).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after the last retry", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);
    const pending = fetchWithRetry("/x", { method: "GET" });
    const assertion = expect(pending).rejects.toThrow("Failed to fetch");
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0] + RETRY_DELAYS_MS[1]);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(1 + RETRY_DELAYS_MS.length);
  });

  it("retries POST only once, since it may start work twice", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);
    const pending = fetchWithRetry("/x", { method: "POST" });
    const assertion = expect(pending).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a real error reply", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await fetchWithRetry("/x", { method: "GET" })).status).toBe(500);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
