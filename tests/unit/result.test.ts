import { describe, it, expect } from "vitest";
import { redirect, notFound } from "next/navigation";
import { ok, err, wrapAction } from "@/lib/result";

describe("wrapAction", () => {
  it("wraps a resolved value in a success result", async () => {
    const action = wrapAction(async (n: number) => n * 2);
    expect(await action(21)).toEqual({ ok: true, data: 42 });
  });

  it("converts a thrown Error into a failure result", async () => {
    const action = wrapAction(async () => {
      throw new Error("appwrite exploded");
    });
    expect(await action()).toEqual({ ok: false, error: "appwrite exploded" });
  });

  it("handles a thrown non Error without crashing", async () => {
    const action = wrapAction(async () => {
      throw "just a string";
    });
    const result = await action();
    expect(result.ok).toBe(false);
  });

  it("builds results directly", () => {
    expect(ok(1)).toEqual({ ok: true, data: 1 });
    expect(err("bad")).toEqual({ ok: false, error: "bad" });
  });

  it("re-throws a redirect() instead of converting it to a failure result", async () => {
    const action = wrapAction(async () => {
      redirect("/api/session/clear");
    });

    // redirect() is Next.js's own control-flow signal for "stop rendering,
    // go here instead", not a real failure. wrapAction must let it
    // propagate so the framework can act on it, not report it as ok:false.
    await expect(action()).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT/),
    });
  });

  it("re-throws a notFound() instead of converting it to a failure result", async () => {
    const action = wrapAction(async () => {
      notFound();
    });

    await expect(action()).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK/),
    });
  });
});
