export const SLATE = {
  name: "Slate",
  tagline: "Your files, quietly kept.",
} as const;

/** Appwrite free tier ceiling. Change this if the plan changes. */
export const TOTAL_STORAGE_BYTES = 2 * 1024 * 1024 * 1024;

/**
 * Appwrite free tier per file ceiling. Appwrite Cloud enforces exactly
 * 50,000,000 bytes (decimal, not 50 MiB) as the maximum bucket file size
 * on this plan, confirmed by the live provisioning script.
 */
export const MAX_FILE_SIZE_BYTES = 50_000_000;

/** File token lifetime for browser URLs. */
export const FILE_TOKEN_TTL_SECONDS = 60 * 60;
