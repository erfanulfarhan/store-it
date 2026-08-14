export type FileType = "document" | "image" | "video" | "audio" | "other";

export const SORT_KEYS = [
  "createdAt-desc",
  "createdAt-asc",
  "name-asc",
  "name-desc",
  "size-desc",
  "size-asc",
] as const;

export type SortKey = (typeof SORT_KEYS)[number];

/** A file as the UI sees it. Never an Appwrite SDK object. */
export interface SlateFile {
  id: string;
  name: string;
  type: FileType;
  extension: string;
  size: number;
  bucketFileId: string;
  accountId: string;
  users: string[];
  ownerName: string;
  ownerEmail: string;
  createdAt: string;
  updatedAt: string;
  /**
   * Signed, expiring. Minted per request, never stored. Null when
   * getFiles could not mint a token for this file's bucket object (Task
   * 10 review round 1, I1(b): e.g. the object no longer exists). A null
   * url must never take the rest of the listing down with it, and must
   * never be silently hidden either: the owner needs to be able to see
   * and delete a row in this state, which is exactly what a rejected
   * Promise.all used to make impossible.
   */
  url: string | null;
  /**
   * True only for the viewer this SlateFile was built for (rowToSlateFile
   * compares row.accountId to the caller's own accountId, Task 10).
   * Rename, share and delete are owner-only: a user this file is shared
   * with (present in `users`, not `accountId`) can view and download,
   * nothing else. This is a UI-only convenience for hiding those actions;
   * the real enforcement is Appwrite's row-level update/delete
   * permission granted to the owner alone (uploadFile), so an attempt
   * that bypassed this flag entirely would still be rejected server side.
   */
  isOwner: boolean;
}

export interface SlateUser {
  id: string;
  fullName: string;
  email: string;
  avatar: string;
  accountId: string;
}

export interface StorageSummary {
  used: number;
  total: number;
  byType: Record<FileType, { size: number; count: number; latestDate: string | null }>;
}
