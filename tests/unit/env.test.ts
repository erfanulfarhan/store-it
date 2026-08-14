import { describe, it, expect } from "vitest";
import { readEnv } from "@/lib/appwrite/env";

const complete = {
  NEXT_PUBLIC_APPWRITE_ENDPOINT: "https://sgp.cloud.appwrite.io/v1",
  NEXT_PUBLIC_APPWRITE_PROJECT: "proj",
  NEXT_APPWRITE_KEY: "key",
  NEXT_PUBLIC_APPWRITE_DATABASE: "slate",
  NEXT_PUBLIC_APPWRITE_USERS_TABLE: "users",
  NEXT_PUBLIC_APPWRITE_FILES_TABLE: "files",
  NEXT_PUBLIC_APPWRITE_BUCKET: "bucket",
};

describe("readEnv", () => {
  it("maps env vars onto a typed object", () => {
    expect(readEnv(complete).databaseId).toBe("slate");
    expect(readEnv(complete).bucketId).toBe("bucket");
  });

  it("names the specific missing variable rather than failing vaguely", () => {
    const missing: Partial<typeof complete> = { ...complete };
    delete missing.NEXT_PUBLIC_APPWRITE_BUCKET;
    expect(() => readEnv(missing)).toThrow(/NEXT_PUBLIC_APPWRITE_BUCKET/);
  });
});
