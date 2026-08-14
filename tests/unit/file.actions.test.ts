import { describe, it, expect, vi, beforeEach } from "vitest";

const createFileMock = vi.fn();
const deleteFileMock = vi.fn();
const createRowMock = vi.fn();
const getRowMock = vi.fn();
const updateRowMock = vi.fn();
const deleteRowMock = vi.fn();
const listRowsMock = vi.fn();
const createFileTokenMock = vi.fn();

/**
 * The files table has no table-level read grant (scripts/setup-appwrite.ts),
 * so a session client cannot list its rows at all: Appwrite rejects with
 * 401. Modelling that here rather than stubbing a working listRows on the
 * session client keeps this mock honest, and makes the getFiles test below
 * fail loudly if getFiles is ever switched back to the session client for
 * reads instead of silently returning fixture rows it could not really
 * have read.
 */
const sessionListRowsMock = vi.fn(() =>
  Promise.reject(
    Object.assign(
      new Error("The current user is not authorized to perform the requested action."),
      { code: 401 }
    )
  )
);

/**
 * Same story for a single row: uploadFile grants the owner update and
 * delete but not read, so even the owner's session client gets a 404
 * (verified live) on getRow. deleteFile therefore reads the row it is
 * about to delete on the admin client, and still deletes it on the
 * session client, which is where the ownership check actually happens.
 */
const sessionGetRowMock = vi.fn(() =>
  Promise.reject(
    Object.assign(new Error("Row with the requested ID could not be found."), {
      code: 404,
    })
  )
);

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
// user.actions.test.ts mocks it. Every method any action in
// file.actions.ts destructures off createSessionClient/createAdminClient
// is stubbed here so this one mock module covers uploadFile, getFiles,
// renameFile, updateFileUsers and deleteFile.
vi.mock("@/lib/appwrite/client", () => ({
  createSessionClient: () =>
    Promise.resolve({
      storage: { createFile: createFileMock, deleteFile: deleteFileMock },
      tables: {
        createRow: createRowMock,
        getRow: sessionGetRowMock,
        updateRow: updateRowMock,
        deleteRow: deleteRowMock,
        listRows: sessionListRowsMock,
      },
    }),
  createAdminClient: () => ({
    tables: { listRows: listRowsMock, getRow: getRowMock },
    tokens: { createFileToken: createFileTokenMock },
  }),
}));

vi.mock("@/lib/actions/user.actions", () => ({
  getCurrentUser: () =>
    Promise.resolve({
      id: "user-row-1",
      fullName: "Test User",
      email: "test@example.com",
      accountId: "account-1",
    }),
}));

const { uploadFile, getFiles, renameFile, deleteFile } = await import(
  "@/lib/actions/file.actions"
);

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

// Review round 1, I3: renameFile updated `extension` but never `type`,
// even though type is derived from extension everywhere else in the app
// (lib/utils.ts's getFileType, uploadFile above). Verified live: renaming
// typeprobe.txt to typeprobe.png kept type "document" and never showed up
// under /images; the inverse (an image renamed to .pdf) is worse, since
// file-card.tsx trusts type "image" to pick the <img> branch and would
// render a broken <img src="...pdf">. Both directions must recompute type
// from the new name's extension, not just the extension column.
describe("renameFile recomputes type alongside extension", () => {
  beforeEach(() => {
    updateRowMock.mockResolvedValue({ $id: "row-1" });
  });

  it("moving from a document extension to an image extension updates type to image", async () => {
    await renameFile({ fileId: "row-1", name: "typeprobe.png" });

    expect(updateRowMock).toHaveBeenCalledWith({
      databaseId: "slate",
      tableId: "files",
      rowId: "row-1",
      data: { name: "typeprobe.png", extension: "png", type: "image" },
    });
  });

  it("moving from an image extension to a document extension updates type to document", async () => {
    await renameFile({ fileId: "row-1", name: "photo.pdf" });

    expect(updateRowMock).toHaveBeenCalledWith({
      databaseId: "slate",
      tableId: "files",
      rowId: "row-1",
      data: { name: "photo.pdf", extension: "pdf", type: "document" },
    });
  });
});

// Review round 1, I1(a): deleteFile took bucketFileId straight from the
// caller and never checked it against the row being deleted. Cross-tenant
// was already safe (another user's bucket object rejects with 401), but a
// crafted call with fileId pointing at one of the caller's own rows and
// bucketFileId pointing at a DIFFERENT row of theirs would delete the
// second row's real object while the second row's own bucketFileId was
// left dangling, which then breaks getFiles for that row forever. Fixed
// by dropping the parameter and reading the row's own bucketFileId
// server side. This test still passes an extra bucketFileId in the call
// (cast through `as never`, since the real type no longer has the field)
// specifically to prove a value smuggled past the type system is still
// ignored at runtime, not just prevented at compile time.
describe("deleteFile trusts only the row's own bucketFileId", () => {
  it("deletes the bucket object read off the row, ignoring any client-supplied bucketFileId", async () => {
    getRowMock.mockResolvedValueOnce({ $id: "row-1", bucketFileId: "real-bucket-file" });
    deleteRowMock.mockResolvedValueOnce(undefined);
    deleteFileMock.mockResolvedValueOnce(undefined);

    const result = await deleteFile({
      fileId: "row-1",
      bucketFileId: "attacker-supplied-other-row-bucket-file",
    } as never);

    expect(result).toEqual({ ok: true, data: null });
    expect(getRowMock).toHaveBeenCalledWith({
      databaseId: "slate",
      tableId: "files",
      rowId: "row-1",
    });
    expect(deleteRowMock).toHaveBeenCalledWith({
      databaseId: "slate",
      tableId: "files",
      rowId: "row-1",
    });
    expect(deleteFileMock).toHaveBeenCalledWith({
      bucketId: "bucket",
      fileId: "real-bucket-file",
    });
    expect(deleteFileMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ fileId: "attacker-supplied-other-row-bucket-file" })
    );
    // The row lookup is the admin client's; the delete that enforces
    // ownership is still the session client's. Both halves matter, so
    // both are pinned.
    expect(sessionGetRowMock).not.toHaveBeenCalled();
    expect(deleteRowMock).toHaveBeenCalledTimes(1);
  });

  // Surfaced by writing getfiles-resilience.spec.ts: deleting a row whose
  // bucket object was never actually put in the bucket (e.g. one created
  // directly against the table for that test's fixture, or a row left
  // over from some earlier partial failure) must still let the row be
  // removed through the UI. A 404 here means there is nothing to orphan,
  // so it must not be reported as a failure the way a real orphan would
  // be.
  it("treats an already-missing bucket object as success, not an orphan failure", async () => {
    getRowMock.mockResolvedValueOnce({ $id: "row-2", bucketFileId: "already-gone" });
    deleteRowMock.mockResolvedValueOnce(undefined);
    deleteFileMock.mockRejectedValueOnce(
      Object.assign(new Error("storage_file_not_found"), { code: 404 })
    );

    const result = await deleteFile({ fileId: "row-2" });

    expect(result).toEqual({ ok: true, data: null });
  });

  it("still reports a real bucket delete failure (not a 404) as an error", async () => {
    getRowMock.mockResolvedValueOnce({ $id: "row-3", bucketFileId: "bucket-file-3" });
    deleteRowMock.mockResolvedValueOnce(undefined);
    deleteFileMock.mockRejectedValueOnce(
      Object.assign(new Error("service unavailable"), { code: 503 })
    );

    const result = await deleteFile({ fileId: "row-3" });

    expect(result).toEqual({ ok: false, error: "service unavailable" });
  });
});

// Review round 1, I1(b): getFiles minted every file's URL inside one
// unguarded Promise.all. A single row whose bucket object no longer
// exists (e.g. after the I1(a) bug above, or any other cause) rejects
// that one mintUrl call, which rejects the WHOLE Promise.all, which
// takes down the entire listing for that user, permanently, with no way
// left to even see the bad row to delete it. Fixed by catching each
// row's mint failure individually so it degrades only that one card.
describe("getFiles survives a single file's mint failure", () => {
  const baseRow = {
    type: "document" as const,
    extension: "txt",
    size: 5,
    accountId: "account-1",
    users: [] as string[],
    owner: null,
    $createdAt: "2026-01-01T00:00:00.000Z",
    $updatedAt: "2026-01-01T00:00:00.000Z",
  };

  beforeEach(() => {
    listRowsMock.mockResolvedValueOnce({
      total: 2,
      rows: [
        { ...baseRow, $id: "row-good", name: "good.txt", bucketFileId: "bucket-good" },
        { ...baseRow, $id: "row-bad", name: "bad.txt", bucketFileId: "bucket-missing" },
      ],
    });
    createFileTokenMock.mockImplementation(
      async ({ fileId }: { fileId: string }) => {
        if (fileId === "bucket-missing") {
          throw new Error("storage_file_not_found");
        }
        return { secret: "tok" };
      }
    );
  });

  it("returns both files, the good one with a working URL and the bad one with none, instead of failing the whole call", async () => {
    const result = await getFiles();

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.files).toHaveLength(2);
    const good = result.data.files.find((f) => f.id === "row-good");
    const bad = result.data.files.find((f) => f.id === "row-bad");

    expect(good?.url).toContain("token=tok");
    expect(bad?.url).toBeNull();
  });

  // The files table grants no table-level read, so a session-client read
  // would be a 401 in production even though it returns fixture rows in a
  // test with a naive mock. Asserting it is never reached keeps this suite
  // from going green on a code path the real backend rejects.
  it("reads through the admin client, never the session client", async () => {
    await getFiles();

    expect(listRowsMock).toHaveBeenCalledTimes(1);
    expect(sessionListRowsMock).not.toHaveBeenCalled();
  });
});
