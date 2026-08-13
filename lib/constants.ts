export const SLATE = {
  name: "Slate",
  tagline: "Your files, quietly kept.",
} as const;

/** Appwrite free tier ceiling. Change this if the plan changes. */
export const TOTAL_STORAGE_BYTES = 2 * 1024 * 1024 * 1024;

/** Appwrite free tier per file ceiling. */
export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024;

/** File token lifetime for browser URLs. */
export const FILE_TOKEN_TTL_SECONDS = 60 * 60;
