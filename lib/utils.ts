import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import type { FileType, SortKey } from "@/types";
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
  const power = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / Math.pow(1024, power);
  const rounded = power === 0 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[power]}`;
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

export function typeSlugToFileTypes(slug: string): FileType[] | null {
  return SLUG_TO_TYPES[slug] ?? null;
}
