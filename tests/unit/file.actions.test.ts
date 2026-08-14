import { describe, it, expect, vi, beforeEach } from "vitest";

const createFileMock = vi.fn();
const deleteFileMock = vi.fn();
const createRowMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/appwrite/env", () => ({
  appwriteEnv: () => ({
    endpoint: "https://example.appwrite.io/v1",
    projectId: "proj",
    apiKey: "key",
    databaseId: "slate",
    usersTableId: "users",
    filesTableId: "files",
    bucketId: "bucket",
  }),
}));

// Real lib/appwrite/client.ts starts with `import "server-only"`, which
// refuses to load outside a Next.js server request, same reason
// user.actions.test.ts mocks it. uploadFile only ever destructures
// { storage, tables } off the resolved client, so that is all this stub
// needs to provide.
vi.mock("@/lib/appwrite/client", () => ({
  createSessionClient: () =>
    Promise.resolve({
      storage: { createFile: createFileMock, deleteFile: deleteFileMock },
      tables: { createRow: createRowMock },
    }),
}));

vi.mock("@/lib/actions/user.actions", () => ({
  getCurrentUser: () =>
    Promise.resolve({
      id: "user-row-1",
      fullName: "Test User",
      email: "test@example.com",
      avatar: "/assets/avatar.svg",
      accountId: "account-1",
    }),
}));

const { uploadFile } = await import("@/lib/actions/file.actions");

function formDataWithFile(): FormData {
  const data = new FormData();
  data.append("file", new File(["hello"], "hello.txt", { type: "text/plain" }));
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  createFileMock.mockResolvedValue({ $id: "bucket-file-1" });
});

describe("uploadFile rollback", () => {
  it("rolls back the bucket file and reports the createRow error when only createRow fails", async () => {
    createRowMock.mockRejectedValueOnce(new Error("createRow: row limit exceeded"));
    deleteFileMock.mockResolvedValueOnce(undefined);

    const result = await uploadFile(formDataWithFile());

    expect(result).toEqual({ ok: false, error: "createRow: row limit exceeded" });
    expect(deleteFileMock).toHaveBeenCalledWith({
      bucketId: "bucket",
      fileId: "bucket-file-1",
    });
  });

  // This is the case the review flagged: a naive rollback (delete with no
  // try/catch of its own) lets the CLEANUP's error replace the REAL one,
  // which both hides why the upload actually failed and still leaves the
  // orphan behind, since the delete never completed either way.
  it("still surfaces the original createRow error, not the rollback's own error, when the rollback delete also fails", async () => {
    createRowMock.mockRejectedValueOnce(new Error("createRow: row limit exceeded"));
    deleteFileMock.mockRejectedValueOnce(new Error("deleteFile: network blip"));

    const result = await uploadFile(formDataWithFile());

    expect(result).toEqual({ ok: false, error: "createRow: row limit exceeded" });
    expect(deleteFileMock).toHaveBeenCalledWith({
      bucketId: "bucket",
      fileId: "bucket-file-1",
    });
  });
});
