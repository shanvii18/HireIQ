import { describe, expect, it } from "vitest";
import { snapshotFile } from "./fileSnapshot";

describe("snapshotFile", () => {
  it("returns an in-memory copy with the same name and bytes", async () => {
    const original = new File([new Uint8Array([37, 80, 68, 70])], "cv.pdf", { type: "application/pdf" });
    const copy = await snapshotFile(original);
    expect(copy).not.toBe(original);
    expect(copy.name).toBe("cv.pdf");
    expect(copy.type).toBe("application/pdf");
    expect(new Uint8Array(await copy.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]));
  });

  it("fails when the phone will not hand over the bytes", async () => {
    const locked = new File(["x"], "cv.pdf");
    Object.defineProperty(locked, "arrayBuffer", { value: () => Promise.reject(new DOMException("denied", "NotReadableError")) });
    await expect(snapshotFile(locked)).rejects.toThrow();
  });
});
