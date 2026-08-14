import { describe, it, expect } from "vitest";
import {
  getExtension,
  getFileType,
  formatBytes,
  parseSort,
  sortToOrder,
  isFileTooLarge,
  parseShareEmails,
  buildFileUrl,
  typeSlugToFileTypes,
  truncationNotice,
} from "@/lib/utils";

describe("getExtension", () => {
  it("returns the lowercased extension", () => {
    expect(getExtension("Report.PDF")).toBe("pdf");
  });

  it("uses the final segment for multi dot names", () => {
    expect(getExtension("archive.tar.gz")).toBe("gz");
  });

  it("returns empty string when there is no extension", () => {
    expect(getExtension("README")).toBe("");
  });

  it("does not treat a leading dot as an extension", () => {
    expect(getExtension(".gitignore")).toBe("");
  });
});

describe("getFileType", () => {
  it("maps document extensions", () => {
    expect(getFileType("pdf")).toBe("document");
    expect(getFileType("docx")).toBe("document");
    expect(getFileType("md")).toBe("document");
  });

  it("maps image extensions", () => {
    expect(getFileType("png")).toBe("image");
    expect(getFileType("heic")).toBe("image");
  });

  it("maps video and audio separately", () => {
    expect(getFileType("mp4")).toBe("video");
    expect(getFileType("mp3")).toBe("audio");
  });

  it("falls back to other for unknown extensions", () => {
    expect(getFileType("xyz")).toBe("other");
    expect(getFileType("")).toBe("other");
  });

  it("is case insensitive", () => {
    expect(getFileType("PNG")).toBe("image");
  });
});

describe("formatBytes", () => {
  it("formats zero", () => {
    expect(formatBytes(0)).toBe("0 B");
  });

  it("formats bytes without decimals", () => {
    expect(formatBytes(881)).toBe("881 B");
  });

  it("formats kilobytes to one decimal", () => {
    expect(formatBytes(1536)).toBe("1.5 KB");
  });

  it("formats megabytes", () => {
    expect(formatBytes(2.4 * 1024 * 1024)).toBe("2.4 MB");
  });

  it("formats gigabytes", () => {
    expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe("2 GB");
  });

  it("drops a trailing zero decimal", () => {
    expect(formatBytes(1024)).toBe("1 KB");
  });

  it("promotes to MB one byte below the MB boundary", () => {
    expect(formatBytes(1048575)).toBe("1 MB");
  });

  it("stays at the MB boundary itself", () => {
    expect(formatBytes(1048576)).toBe("1 MB");
  });

  it("promotes to GB one byte below the GB boundary", () => {
    expect(formatBytes(1073741823)).toBe("1 GB");
  });

  it("stays at the GB boundary itself", () => {
    expect(formatBytes(1073741824)).toBe("1 GB");
  });
});

describe("parseSort", () => {
  it("defaults to newest first", () => {
    expect(parseSort(undefined)).toBe("createdAt-desc");
    expect(parseSort(null)).toBe("createdAt-desc");
  });

  it("rejects unknown values rather than trusting the URL", () => {
    expect(parseSort("size-sideways")).toBe("createdAt-desc");
    expect(parseSort("'; drop table files")).toBe("createdAt-desc");
  });

  it("accepts every known key", () => {
    expect(parseSort("name-asc")).toBe("name-asc");
    expect(parseSort("size-desc")).toBe("size-desc");
  });
});

describe("sortToOrder", () => {
  it("splits a sort key into field and direction", () => {
    expect(sortToOrder("name-asc")).toEqual({ field: "name", direction: "asc" });
    expect(sortToOrder("createdAt-desc")).toEqual({
      field: "$createdAt",
      direction: "desc",
    });
  });

  it("leaves size bare, only createdAt maps to the Appwrite system column", () => {
    expect(sortToOrder("size-asc")).toEqual({ field: "size", direction: "asc" });
    expect(sortToOrder("size-desc")).toEqual({ field: "size", direction: "desc" });
  });
});

describe("isFileTooLarge", () => {
  it("accepts a file at exactly the limit", () => {
    expect(isFileTooLarge(50_000_000)).toBe(false);
  });

  it("rejects a file one byte over", () => {
    expect(isFileTooLarge(50_000_000 + 1)).toBe(true);
  });
});

describe("parseShareEmails", () => {
  it("splits on commas and trims", () => {
    expect(parseShareEmails("a@b.com, c@d.com")).toEqual({
      valid: ["a@b.com", "c@d.com"],
      invalid: [],
    });
  });

  it("separates invalid addresses instead of silently dropping them", () => {
    expect(parseShareEmails("a@b.com, nope")).toEqual({
      valid: ["a@b.com"],
      invalid: ["nope"],
    });
  });

  it("lowercases and deduplicates", () => {
    expect(parseShareEmails("A@B.com, a@b.com")).toEqual({
      valid: ["a@b.com"],
      invalid: [],
    });
  });

  it("handles empty input", () => {
    expect(parseShareEmails("   ")).toEqual({ valid: [], invalid: [] });
  });
});

describe("buildFileUrl", () => {
  it("builds a view URL carrying the project and token", () => {
    const url = buildFileUrl({
      endpoint: "https://sgp.cloud.appwrite.io/v1",
      projectId: "proj1",
      bucketId: "buck1",
      fileId: "file1",
      token: "tok1",
    });
    expect(url).toBe(
      "https://sgp.cloud.appwrite.io/v1/storage/buckets/buck1/files/file1/view?project=proj1&token=tok1"
    );
  });

  it("does not double up slashes when the endpoint has a trailing slash", () => {
    const url = buildFileUrl({
      endpoint: "https://sgp.cloud.appwrite.io/v1/",
      projectId: "p",
      bucketId: "b",
      fileId: "f",
      token: "t",
    });
    expect(url).not.toContain("v1//storage");
  });
});

describe("typeSlugToFileTypes", () => {
  it("maps media to video and audio", () => {
    expect(typeSlugToFileTypes("media")).toEqual(["video", "audio"]);
  });

  it("maps singular route slugs", () => {
    expect(typeSlugToFileTypes("documents")).toEqual(["document"]);
    expect(typeSlugToFileTypes("images")).toEqual(["image"]);
    expect(typeSlugToFileTypes("others")).toEqual(["other"]);
  });

  it("returns null for an unknown slug so the route can 404", () => {
    expect(typeSlugToFileTypes("nonsense")).toBeNull();
  });

  // A bare object literal answers truthy for these via the prototype
  // chain (SLUG_TO_TYPES["__proto__"] is Object.prototype itself, the
  // rest resolve to inherited Function/Object members), which would
  // have let each of these bypass the [type] route's notFound() guard.
  // Object.hasOwn in typeSlugToFileTypes is what keeps every one of
  // these null.
  it.each([
    "__proto__",
    "constructor",
    "toString",
    "valueOf",
    "hasOwnProperty",
  ])("returns null for the prototype-chain key %s, not an inherited value", (slug) => {
    expect(typeSlugToFileTypes(slug)).toBeNull();
  });
});

describe("truncationNotice", () => {
  it("returns null when every matching row was returned", () => {
    expect(truncationNotice(12, 12)).toBeNull();
  });

  it("returns null when there are no rows at all", () => {
    expect(truncationNotice(0, 0)).toBeNull();
  });

  it("names both the shown count and the real total when the listing was cut off", () => {
    expect(truncationNotice(100, 137)).toBe("Showing the first 100 of 137 files.");
  });

  it("still reports a cut off of exactly one file", () => {
    expect(truncationNotice(100, 101)).toBe("Showing the first 100 of 101 files.");
  });
});
