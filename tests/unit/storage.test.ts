import { describe, it, expect } from "vitest";
import { summariseFiles } from "@/lib/utils";
import { TOTAL_STORAGE_BYTES } from "@/lib/constants";
import type { SlateFile } from "@/types";

function file(partial: Partial<SlateFile>): SlateFile {
  return {
    id: "1", name: "a.txt", type: "document", extension: "txt", size: 100,
    bucketFileId: "b", accountId: "acc", users: [], ownerName: "", ownerEmail: "",
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    // null, not "": SlateFile.url is `string | null` (Task 10), and null
    // is the value that actually means "no usable link". An empty string
    // is neither a URL nor the absent case, and left over from before
    // that type change.
    url: null, isOwner: true, ...partial,
  };
}

describe("summariseFiles", () => {
  it("totals used bytes across all types", () => {
    const summary = summariseFiles([
      file({ size: 100, type: "document" }),
      file({ size: 250, type: "image" }),
    ]);
    expect(summary.used).toBe(350);
  });

  it("groups size and count by type", () => {
    const summary = summariseFiles([
      file({ size: 100, type: "image" }),
      file({ size: 50, type: "image" }),
    ]);
    expect(summary.byType.image).toEqual({
      size: 150,
      count: 2,
      latestDate: "2026-01-01T00:00:00.000Z",
    });
  });

  it("tracks the most recent upload date per type", () => {
    const summary = summariseFiles([
      file({ type: "video", createdAt: "2026-01-01T00:00:00.000Z" }),
      file({ type: "video", createdAt: "2026-06-01T00:00:00.000Z" }),
    ]);
    expect(summary.byType.video.latestDate).toBe("2026-06-01T00:00:00.000Z");
  });

  it("returns every type even when empty, so the UI never has holes", () => {
    const summary = summariseFiles([]);
    expect(summary.used).toBe(0);
    expect(summary.byType.audio).toEqual({ size: 0, count: 0, latestDate: null });
    expect(Object.keys(summary.byType)).toHaveLength(5);
  });

  // toBeGreaterThan(0) against a hardcoded positive constant could not
  // fail, so it proved nothing. What is worth pinning is that the summary
  // reports the CONFIGURED ceiling rather than deriving one from the
  // files it was given: a summary that returned, say, the used total, or
  // 0 for an empty list, would break the dashboard's remaining-space
  // arithmetic while still being "greater than 0" in the non-empty case.
  it("reports the configured storage ceiling, not one derived from the files", () => {
    expect(summariseFiles([]).total).toBe(TOTAL_STORAGE_BYTES);
    expect(summariseFiles([file({ size: 42 })]).total).toBe(TOTAL_STORAGE_BYTES);
  });
});
