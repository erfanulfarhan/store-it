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
  /** Signed, expiring. Minted per request, never stored. */
  url: string;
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
