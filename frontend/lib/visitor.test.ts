import { beforeEach, describe, expect, it } from "vitest";
import { firstVisitThisSession, isValidVisitorId, visitorId, VISITOR_KEY } from "./visitor";

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

beforeEach(() => {
  Object.assign(globalThis, { localStorage: new MemoryStorage(), sessionStorage: new MemoryStorage() });
});

describe("visitorId", () => {
  it("creates one id and keeps it", () => {
    const a = visitorId();
    expect(isValidVisitorId(a)).toBe(true);
    expect(visitorId()).toBe(a);
  });
  it("replaces a tampered id", () => {
    localStorage.setItem(VISITOR_KEY, "bad id!");
    expect(visitorId()).not.toBe("bad id!");
  });
});

describe("firstVisitThisSession", () => {
  it("is true once per session", () => {
    expect(firstVisitThisSession()).toBe(true);
    expect(firstVisitThisSession()).toBe(false);
  });
});
