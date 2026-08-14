import { describe, it, expect } from "vitest";
import { summariseFiles } from "@/lib/utils";
import type { SlateFile } from "@/types";

function file(partial: Partial<SlateFile>): SlateFile {
  return {
    id: "1", name: "a.txt", type: "document", extension: "txt", size: 100,
    bucketFileId: "b", accountId: "acc", users: [], ownerName: "", ownerEmail: "",
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    url: "", isOwner: true, ...partial,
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

  it("reports the configured total alongside used bytes", () => {
    const summary = summariseFiles([]);
    expect(summary.total).toBeGreaterThan(0);
  });
});
