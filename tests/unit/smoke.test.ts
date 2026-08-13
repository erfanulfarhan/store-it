import { describe, it, expect } from "vitest";
import { SLATE } from "@/lib/constants";

describe("test harness", () => {
  it("resolves the @/ alias and runs", () => {
    expect(SLATE.name).toBe("Slate");
  });
});
