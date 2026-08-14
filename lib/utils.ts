import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { MAX_FILE_SIZE_BYTES, TOTAL_STORAGE_BYTES } from "@/lib/constants";
import type { FileType, SlateFile, SortKey, StorageSummary } from "@/types";
import { SORT_KEYS } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const EXTENSIONS_BY_TYPE: Record<Exclude<FileType, "other">, string[]> = {
  document: [
    "pdf", "doc", "docx", "txt", "md", "rtf", "odt",
    "xls", "xlsx", "csv", "ppt", "pptx", "epub",
  ],
  image: ["png", "jpg", "jpeg", "gif", "webp", "svg", "heic", "avif", "bmp"],
  video: ["mp4", "mov", "avi", "mkv", "webm", "m4v"],
  audio: ["mp3", "wav", "ogg", "m4a", "flac", "aac"],
};

export function getExtension(filename: string): string {
  const lastDot = filename.lastIndexOf(".");
  // A leading dot means a hidden file, not an extension.
  if (lastDot <= 0) return "";
  return filename.slice(lastDot + 1).toLowerCase();
}

export function getFileType(extension: string): FileType {
  const ext = extension.toLowerCase();
  for (const [type, list] of Object.entries(EXTENSIONS_BY_TYPE)) {
    if (list.includes(ext)) return type as FileType;
  }
  return "other";
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let power = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  let rounded = roundForUnit(bytes, power);
  // Rounding to one decimal can push a value that was a hair under the next
  // boundary (e.g. 1048575 bytes, one byte short of 1 MB) up to "1024 KB".
  // When that happens, promote to the next unit rather than displaying a
  // value the unit itself outgrew.
  if (rounded >= 1024 && power < units.length - 1) {
    power += 1;
    rounded = roundForUnit(bytes, power);
  }
  return `${rounded} ${units[power]}`;
}

function roundForUnit(bytes: number, power: number): number {
  const value = bytes / Math.pow(1024, power);
  return power === 0 ? Math.round(value) : Math.round(value * 10) / 10;
}

export function parseSort(raw: string | null | undefined): SortKey {
  return SORT_KEYS.includes(raw as SortKey) ? (raw as SortKey) : "createdAt-desc";
}

export function sortToOrder(sort: SortKey): {
  field: string;
  direction: "asc" | "desc";
} {
  const [field, direction] = sort.split("-") as [string, "asc" | "desc"];
  // createdAt is an Appwrite system column and is spelled with a dollar.
  return { field: field === "createdAt" ? "$createdAt" : field, direction };
}

export function isFileTooLarge(bytes: number): boolean {
  return bytes > MAX_FILE_SIZE_BYTES;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseShareEmails(raw: string): {
  valid: string[];
  invalid: string[];
} {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of raw.split(",")) {
    const candidate = part.trim().toLowerCase();
    if (!candidate) continue;
    if (!EMAIL_PATTERN.test(candidate)) {
      invalid.push(candidate);
    } else if (!valid.includes(candidate)) {
      valid.push(candidate);
    }
  }
  return { valid, invalid };
}

export function buildFileUrl(args: {
  endpoint: string;
  projectId: string;
  bucketId: string;
  fileId: string;
  token: string;
}): string {
  const base = args.endpoint.replace(/\/$/, "");
  return `${base}/storage/buckets/${args.bucketId}/files/${args.fileId}/view?project=${args.projectId}&token=${args.token}`;
}

const SLUG_TO_TYPES: Record<string, FileType[]> = {
  documents: ["document"],
  images: ["image"],
  media: ["video", "audio"],
  others: ["other"],
};

/**
 * A bare object literal indexed with SLUG_TO_TYPES[slug] answers truthy
 * for any inherited Object.prototype key ("__proto__", "constructor",
 * "toString", "valueOf", "hasOwnProperty", ...), so a slug matching one
 * of those would have skipped the caller's notFound() guard entirely,
 * and for "__proto__" specifically would have handed back {} (Object's
 * own prototype), which has no .length, silently dropping the type
 * filter in getFiles and listing every one of the caller's files under
 * a bogus heading. Object.hasOwn checks the object's own keys only, not
 * its prototype chain, closing that off without restructuring the map
 * (a Map or Object.create(null) would work too, this is the smallest
 * change that fixes it here).
 */
export function typeSlugToFileTypes(slug: string): FileType[] | null {
  return Object.hasOwn(SLUG_TO_TYPES, slug) ? SLUG_TO_TYPES[slug] : null;
}

/**
 * Pure notice logic, deliberately separated from the [type] route so it
 * can be unit tested directly: getFiles reports Appwrite's real
 * server-side total alongside however many rows the page's Query.limit
 * actually returned, and this is what turns that pair into an honest
 * message instead of a silent truncation. Returns null when nothing was
 * cut off, so a caller can render conditionally without its own
 * threshold check.
 */
export function truncationNotice(shown: number, total: number): string | null {
  return total > shown ? `Showing the first ${shown} of ${total} files.` : null;
}

const ALL_FILE_TYPES: FileType[] = ["document", "image", "video", "audio", "other"];

/**
 * Pure aggregation over an already-fetched list of files: totals used
 * bytes and groups size/count/latestDate per FileType. Deliberately has
 * no knowledge of Appwrite, sessions or the caller's identity, so it is
 * unit tested directly (tests/unit/storage.test.ts) without any client
 * or network mocking. Every FileType key is present even when a bucket
 * has no files of that kind (Object.fromEntries over the full
 * ALL_FILE_TYPES list, not derived from what's actually present), so the
 * dashboard's per type summary and chart never have to special case a
 * missing key.
 */
export function summariseFiles(files: SlateFile[]): StorageSummary {
  const byType = Object.fromEntries(
    ALL_FILE_TYPES.map((type) => [type, { size: 0, count: 0, latestDate: null }])
  ) as StorageSummary["byType"];

  let used = 0;
  for (const file of files) {
    const bucket = byType[file.type];
    bucket.size += file.size;
    bucket.count += 1;
    if (!bucket.latestDate || file.createdAt > bucket.latestDate) {
      bucket.latestDate = file.createdAt;
    }
    used += file.size;
  }

  return { used, total: TOTAL_STORAGE_BYTES, byType };
}
