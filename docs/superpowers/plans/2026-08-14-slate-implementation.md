# Slate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy Slate, a file storage web app with passwordless auth, upload, type-filtered browsing, rename, share, delete, search, sort, and a storage dashboard.

**Architecture:** Next.js 16 App Router with Server Actions as the entire API surface. `node-appwrite` is imported in exactly two files: the client factory and nothing else. Server Components call actions directly during render; Client Components call them on submit. Every action returns a discriminated `Result<T>` and never throws across the boundary.

**Tech Stack:** Next.js 16.3, React 19.2, TypeScript, Tailwind CSS 4, shadcn/ui, node-appwrite 27, Vitest 4, Playwright 1.62, Recharts 3, react-dropzone 20.

**Spec:** `docs/superpowers/specs/2026-08-14-slate-drive-clone-design.md`

## Global Constraints

Every task's requirements implicitly include this section.

- **Node 20.9+ required.** Local machine has Node 25.2.1.
- **Versions are floors, not ranges:** `next@^16.3.0`, `react@^19.2.0`, `tailwindcss@^4.3.0`, `node-appwrite@^27.1.0`, `vitest@^4.1.0`, `@playwright/test@^1.62.0`.
- **Tailwind 4 has no `tailwind.config.ts`.** All design tokens are declared in `app/globals.css` inside `@theme`. Do not create a JS Tailwind config.
- **Appwrite SDK object parameters only.** Positional arguments are deprecated in v27. Write `tables.getRow({ databaseId, tableId, rowId })`, never `tables.getRow(db, table, row)`.
- **Appwrite naming:** the SDK uses `TablesDB`, `createTable`, `createRow`, `listRows`. The words "collection" and "document" must not appear in new code.
- **`node-appwrite` may only be imported in `lib/appwrite/client.ts`** within application code. Any other app import of it is a review failure. Two deliberate exceptions live outside the app: `scripts/setup-appwrite.ts` and `tests/e2e/fixtures.ts`, both of which run in plain Node and build their own clients.
- **`lib/appwrite/client.ts` imports `server-only`, which throws when loaded from plain Node.** Nothing running outside Next.js (scripts, Playwright fixtures) may import it, even indirectly.
- **Appended code goes in the right place.** Several tasks say "append to `lib/utils.ts`". Import statements from those snippets belong at the top of the file, merged with the existing imports, not inline where the snippet sits.
- **No em dashes or en dashes** anywhere: not in code, comments, commit messages, UI copy, or docs. Use commas, colons, or full stops.
- **Every Server Action returns `Result<T>`** and is wrapped so it cannot throw across the boundary.
- **Secrets:** `NEXT_APPWRITE_KEY` is server only. Never prefix it `NEXT_PUBLIC_`. `.env.local` is gitignored and stays that way.
- **Commit after every task.** Conventional commit prefixes (`feat:`, `test:`, `chore:`, `fix:`).

## File Structure

```
app/
  globals.css                  design tokens via @theme, Slate palette
  layout.tsx                   root html, fonts, Toaster
  (auth)/
    layout.tsx                 centered auth shell
    sign-in/page.tsx
    sign-up/page.tsx
  (root)/
    layout.tsx                 sidebar + header + mobile nav, auth guard
    page.tsx                   dashboard
    [type]/page.tsx            documents | images | media | others
    error.tsx
  not-found.tsx
components/
  ui/                          shadcn generated, do not hand edit
  auth-form.tsx                sign-in and sign-up in one component
  otp-modal.tsx
  sidebar.tsx
  header.tsx
  mobile-nav.tsx
  file-uploader.tsx
  file-card.tsx
  file-grid.tsx
  file-actions.tsx             rename, share, delete, download dropdown
  search.tsx
  sort-select.tsx
  storage-chart.tsx
  empty-state.tsx
lib/
  appwrite/
    client.ts                  ONLY file importing node-appwrite
    env.ts                     validated env access
  actions/
    user.actions.ts
    file.actions.ts
  utils.ts                     pure helpers, fully unit tested
  result.ts                    Result type + wrapAction
types/
  index.ts
scripts/
  setup-appwrite.ts            provisions database, tables, bucket
tests/
  unit/utils.test.ts
  e2e/                         Playwright specs
    fixtures.ts                admin-token login helper
```

---

### Task 1: Project scaffold, tooling, and Slate design tokens

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `app/layout.tsx`, `app/globals.css`, `app/page.tsx`, `vitest.config.ts`, `components.json`
- Test: `tests/unit/smoke.test.ts`

**Interfaces:**
- Consumes: nothing, this is the first task
- Produces: a working Next.js app, `npm test` running Vitest, and CSS custom properties `--color-bg`, `--color-fg`, `--color-accent`, `--color-border`, `--font-display`, `--font-ui` available as Tailwind utilities (`bg-bg`, `text-fg`, `border-border`, `font-display`)

- [ ] **Step 1: Scaffold the app into the existing repo**

The repo already exists at `~/Desktop/store-it` with `.git`, `.gitignore`, `.env.local`, and `docs/`. Scaffold in place, do not create a subdirectory.

```bash
cd ~/Desktop/store-it
npx create-next-app@latest . \
  --typescript --tailwind --eslint --app \
  --src-dir=false --import-alias "@/*" --turbopack --yes
```

If the CLI refuses because the directory is not empty, answer yes to proceeding. It will not touch `.env.local` or `docs/`.

- [ ] **Step 2: Verify the scaffold boots**

```bash
npm run build
```
Expected: build completes with no errors. If Tailwind 4 is not what `create-next-app` installed, check `package.json` and run `npm i tailwindcss@^4.3.0 @tailwindcss/postcss@^4.3.0` before continuing.

- [ ] **Step 3: Install runtime dependencies**

```bash
npm i node-appwrite@^27.1.0 react-dropzone@^20.1.0 recharts@^3.10.1 \
  react-hook-form@^7 zod@^4 @hookform/resolvers@^5 use-debounce@^10 \
  sonner next-themes lucide-react
```

- [ ] **Step 4: Install dev dependencies and the test harness**

```bash
npm i -D vitest@^4.1.0 @vitejs/plugin-react vite-tsconfig-paths \
  @playwright/test@^1.62.0 dotenv tsx
npx playwright install chromium
```

- [ ] **Step 5: Write the Vitest config**

Create `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
  },
});
```

Add to `package.json` scripts:

```json
"test": "vitest run",
"test:watch": "vitest",
"test:e2e": "playwright test"
```

- [ ] **Step 6: Write a smoke test that fails**

Create `tests/unit/smoke.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { SLATE } from "@/lib/constants";

describe("test harness", () => {
  it("resolves the @/ alias and runs", () => {
    expect(SLATE.name).toBe("Slate");
  });
});
```

- [ ] **Step 7: Run it and watch it fail**

Run: `npm test`
Expected: FAIL with "Failed to resolve import @/lib/constants".

- [ ] **Step 8: Create the constants module**

Create `lib/constants.ts`:

```ts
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
```

- [ ] **Step 9: Run the test and watch it pass**

Run: `npm test`
Expected: PASS, 1 test.

- [ ] **Step 10: Define the Slate design tokens**

Replace the contents of `app/globals.css`:

```css
@import "tailwindcss";

@theme {
  --color-bg: #0b0b0c;
  --color-surface: #141416;
  --color-fg: #f4f1ea;
  --color-muted: #8b8b94;
  --color-accent: #c6f24e;
  --color-accent-fg: #0b0b0c;
  --color-border: #26262a;
  --color-danger: #f2564e;

  --font-display: var(--font-bricolage), sans-serif;
  --font-ui: var(--font-inter), sans-serif;

  --radius-card: 0.75rem;
}

html, body {
  background-color: var(--color-bg);
  color: var(--color-fg);
}

/* Slate is a dark-only interface by design. Declaring the scheme stops
   the browser painting white behind dialogs and form controls. */
:root {
  color-scheme: dark;
}
```

- [ ] **Step 11: Wire the fonts and Toaster into the root layout**

Replace `app/layout.tsx`:

```tsx
import type { Metadata } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import { Toaster } from "sonner";
import { SLATE } from "@/lib/constants";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: SLATE.name,
  description: SLATE.tagline,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${bricolage.variable} ${inter.variable}`}>
      <body className="font-ui antialiased">
        {children}
        <Toaster theme="dark" position="bottom-right" />
      </body>
    </html>
  );
}
```

- [ ] **Step 12: Initialise shadcn/ui**

```bash
npx shadcn@latest init -d
npx shadcn@latest add button input label dialog dropdown-menu \
  sheet separator skeleton chart input-otp avatar
```

Answer the base colour prompt with `neutral` if asked. shadcn writes `components.json` and `components/ui/*`.

- [ ] **Step 13: Verify the build still passes with tokens and fonts**

```bash
npm run build && npm test
```
Expected: build succeeds, 1 test passes.

- [ ] **Step 14: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next 16 app with Slate tokens and Vitest harness"
```

---

### Task 2: Types, Result wrapper, and pure utilities

This is where the unit tests live. Everything here is pure and has no Appwrite dependency, which is exactly why it is worth testing thoroughly.

**Files:**
- Create: `types/index.ts`, `lib/result.ts`, `lib/utils.ts` (the scaffold may have created `lib/utils.ts` with `cn`, extend it rather than replacing)
- Test: `tests/unit/utils.test.ts`, `tests/unit/result.test.ts`

**Interfaces:**
- Consumes: `MAX_FILE_SIZE_BYTES`, `TOTAL_STORAGE_BYTES` from `lib/constants`
- Produces:
  - `type FileType = "document" | "image" | "video" | "audio" | "other"`
  - `type SortKey` and `const SORT_KEYS: SortKey[]`
  - `interface SlateFile`
  - `type Result<T> = { ok: true; data: T } | { ok: false; error: string }`
  - `ok<T>(data: T): Result<T>`, `err(message: string): Result<never>`
  - `wrapAction<A extends unknown[], T>(fn: (...a: A) => Promise<T>): (...a: A) => Promise<Result<T>>`
  - `getExtension(filename: string): string`
  - `getFileType(extension: string): FileType`
  - `formatBytes(bytes: number): string`
  - `parseSort(raw: string | null | undefined): SortKey`
  - `sortToOrder(sort: SortKey): { field: string; direction: "asc" | "desc" }`
  - `isFileTooLarge(bytes: number): boolean`
  - `parseShareEmails(raw: string): { valid: string[]; invalid: string[] }`
  - `buildFileUrl(args: { endpoint: string; projectId: string; bucketId: string; fileId: string; token: string }): string`
  - `typeSlugToFileTypes(slug: string): FileType[] | null`

- [ ] **Step 1: Write the failing tests**

Create `tests/unit/utils.test.ts`:

```ts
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
});

describe("isFileTooLarge", () => {
  it("accepts a file at exactly the limit", () => {
    expect(isFileTooLarge(50 * 1024 * 1024)).toBe(false);
  });

  it("rejects a file one byte over", () => {
    expect(isFileTooLarge(50 * 1024 * 1024 + 1)).toBe(true);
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
});
```

Create `tests/unit/result.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { ok, err, wrapAction } from "@/lib/result";

describe("wrapAction", () => {
  it("wraps a resolved value in a success result", async () => {
    const action = wrapAction(async (n: number) => n * 2);
    expect(await action(21)).toEqual({ ok: true, data: 42 });
  });

  it("converts a thrown Error into a failure result", async () => {
    const action = wrapAction(async () => {
      throw new Error("appwrite exploded");
    });
    expect(await action()).toEqual({ ok: false, error: "appwrite exploded" });
  });

  it("handles a thrown non Error without crashing", async () => {
    const action = wrapAction(async () => {
      throw "just a string";
    });
    const result = await action();
    expect(result.ok).toBe(false);
  });

  it("builds results directly", () => {
    expect(ok(1)).toEqual({ ok: true, data: 1 });
    expect(err("bad")).toEqual({ ok: false, error: "bad" });
  });
});
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `npm test`
Expected: FAIL, cannot resolve `@/lib/result` and the named exports from `@/lib/utils`.

- [ ] **Step 3: Write the types**

Create `types/index.ts`:

```ts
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
```

- [ ] **Step 4: Write the Result module**

Create `lib/result.ts`:

```ts
export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function err(message: string): Result<never> {
  return { ok: false, error: message };
}

/**
 * Wraps a Server Action body so it can never throw across the boundary.
 * Appwrite errors carry useful messages, so we surface them rather than
 * replacing them with a generic string.
 */
export function wrapAction<A extends unknown[], T>(
  fn: (...args: A) => Promise<T>
): (...args: A) => Promise<Result<T>> {
  return async (...args: A) => {
    try {
      return ok(await fn(...args));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Something went wrong.";
      console.error("[action]", message);
      return err(message);
    }
  };
}
```

- [ ] **Step 5: Write the utilities**

Append to `lib/utils.ts`, keeping the `cn` helper that shadcn generated:

```ts
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import type { FileType, SortKey } from "@/types";
import { SORT_KEYS } from "@/types";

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
```

- [ ] **Step 6: Run the tests and watch them pass**

Run: `npm test`
Expected: PASS, all utils and result tests green.

- [ ] **Step 7: Commit**

```bash
git add types lib tests
git commit -m "feat: add core types, Result wrapper, and tested pure utilities"
```

---

### Task 3: Appwrite provisioning script

Provisioning is scripted rather than clicked so the E2E test project can be created identically.

**Files:**
- Create: `scripts/setup-appwrite.ts`
- Modify: `package.json` (add `setup` script)

**Interfaces:**
- Consumes: `NEXT_PUBLIC_APPWRITE_ENDPOINT`, `NEXT_PUBLIC_APPWRITE_PROJECT`, `NEXT_APPWRITE_KEY` from `.env.local`
- Produces: an Appwrite database, `users` and `files` tables with columns and indexes, one storage bucket. Prints the four IDs to paste into `.env.local`.

- [ ] **Step 1: Write the provisioning script**

Create `scripts/setup-appwrite.ts`:

```ts
/**
 * Provisions the Appwrite backend. Safe to re-run: every create is guarded
 * by a lookup, so an interrupted run can simply be run again.
 *
 * Usage: npm run setup
 */
import "dotenv/config";
import { Client, TablesDB, Storage, ID, Permission, Role } from "node-appwrite";
import { TablesDBIndexType, RelationshipType, RelationMutate } from "node-appwrite";
import { MAX_FILE_SIZE_BYTES } from "../lib/constants";

const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT!;
const project = process.env.NEXT_PUBLIC_APPWRITE_PROJECT!;
const apiKey = process.env.NEXT_APPWRITE_KEY!;

if (!endpoint || !project || !apiKey) {
  throw new Error(
    "Missing env. Need NEXT_PUBLIC_APPWRITE_ENDPOINT, NEXT_PUBLIC_APPWRITE_PROJECT, NEXT_APPWRITE_KEY in .env.local"
  );
}

const client = new Client()
  .setEndpoint(endpoint)
  .setProject(project)
  .setKey(apiKey);

const tables = new TablesDB(client);
const storage = new Storage(client);

const DATABASE_ID = "slate";
const USERS_TABLE_ID = "users";
const FILES_TABLE_ID = "files";
const BUCKET_ID = "slate-files";

/** Appwrite processes column creation asynchronously. */
const settle = () => new Promise((r) => setTimeout(r, 1500));

async function exists(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch {
    return false;
  }
}

async function main() {
  console.log("Provisioning Appwrite for Slate");

  if (!(await exists(() => tables.get({ databaseId: DATABASE_ID })))) {
    await tables.create({ databaseId: DATABASE_ID, name: "Slate" });
    console.log("  created database");
  }

  // Users table. Only the server key writes here, so no row permissions.
  if (
    !(await exists(() =>
      tables.getTable({ databaseId: DATABASE_ID, tableId: USERS_TABLE_ID })
    ))
  ) {
    await tables.createTable({
      databaseId: DATABASE_ID,
      tableId: USERS_TABLE_ID,
      name: "Users",
      permissions: [Permission.read(Role.users())],
    });
    await tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "fullName", size: 255, required: true,
    });
    await tables.createEmailColumn({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "email", required: true,
    });
    await tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "avatar", size: 2048, required: false,
    });
    await tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "accountId", size: 64, required: true,
    });
    await settle();
    await tables.createIndex({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "email_unique", type: TablesDBIndexType.Unique, columns: ["email"],
    });
    await tables.createIndex({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "accountId_key", type: TablesDBIndexType.Key, columns: ["accountId"],
    });
    console.log("  created users table");
  }

  if (
    !(await exists(() =>
      tables.getTable({ databaseId: DATABASE_ID, tableId: FILES_TABLE_ID })
    ))
  ) {
    await tables.createTable({
      databaseId: DATABASE_ID,
      tableId: FILES_TABLE_ID,
      name: "Files",
      permissions: [Permission.read(Role.users())],
    });
    await tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "name", size: 512, required: true,
    });
    await tables.createEnumColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "type", required: true,
      elements: ["document", "image", "video", "audio", "other"],
    });
    await tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "extension", size: 32, required: false,
    });
    await tables.createIntegerColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "size", required: true,
    });
    await tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "bucketFileId", size: 64, required: true,
    });
    await tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "accountId", size: 64, required: true,
    });
    await tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "users", size: 255, required: false, array: true,
    });
    await settle();
    await tables.createRelationshipColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      relatedTableId: USERS_TABLE_ID,
      type: RelationshipType.ManyToOne,
      twoWay: false,
      key: "owner",
      onDelete: RelationMutate.Cascade,
    });
    await settle();
    await tables.createIndex({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "accountId_key", type: TablesDBIndexType.Key, columns: ["accountId"],
    });
    await tables.createIndex({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "users_key", type: TablesDBIndexType.Key, columns: ["users"],
    });
    await tables.createIndex({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "name_search", type: TablesDBIndexType.Fulltext, columns: ["name"],
    });
    console.log("  created files table");
  }

  // Bucket is deliberately not readable by Role.any(). Browser reads go
  // through short lived file tokens minted server side.
  if (!(await exists(() => storage.getBucket({ bucketId: BUCKET_ID })))) {
    await storage.createBucket({
      bucketId: BUCKET_ID,
      name: "Slate Files",
      permissions: [Permission.create(Role.users())],
      fileSecurity: true,
      maximumFileSize: MAX_FILE_SIZE_BYTES,
      encryption: true,
      antivirus: true,
    });
    console.log("  created bucket");
  }

  console.log("\nPaste into .env.local:\n");
  console.log(`NEXT_PUBLIC_APPWRITE_DATABASE=${DATABASE_ID}`);
  console.log(`NEXT_PUBLIC_APPWRITE_USERS_TABLE=${USERS_TABLE_ID}`);
  console.log(`NEXT_PUBLIC_APPWRITE_FILES_TABLE=${FILES_TABLE_ID}`);
  console.log(`NEXT_PUBLIC_APPWRITE_BUCKET=${BUCKET_ID}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
```

- [ ] **Step 2: Add the script entry**

In `package.json` scripts:

```json
"setup": "tsx --env-file=.env.local scripts/setup-appwrite.ts"
```

- [ ] **Step 3: Run it**

Run: `npm run setup`
Expected: prints created lines, then the four env values.

If a column creation fails with a 409 conflict, the run was already partly done. Re-run; the guards skip finished work.

- [ ] **Step 4: Fill in `.env.local`**

Paste the four printed values into `.env.local`. Do not commit the file.

- [ ] **Step 5: Verify by re-running**

Run: `npm run setup`
Expected: no "created" lines at all, just the env output. This proves the script is idempotent.

- [ ] **Step 6: Commit**

```bash
git add scripts package.json
git commit -m "feat: add idempotent Appwrite provisioning script"
```

---

### Task 4: Appwrite client factory and validated env

**Files:**
- Create: `lib/appwrite/env.ts`, `lib/appwrite/client.ts`
- Test: `tests/unit/env.test.ts`

**Interfaces:**
- Consumes: env vars from Task 3
- Produces:
  - `appwriteEnv: { endpoint, projectId, apiKey, databaseId, usersTableId, filesTableId, bucketId }`
  - `readEnv(source: Record<string, string | undefined>)` for testing
  - `createAdminClient(): Promise<{ account, tables, storage, tokens, users }>`
  - `createSessionClient(): Promise<{ account, tables, storage, tokens }>` which throws `"No session"` when the cookie is absent
  - `SESSION_COOKIE = "slate-session"`

- [ ] **Step 1: Write the failing env test**

Create `tests/unit/env.test.ts`:

```ts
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
    const { NEXT_PUBLIC_APPWRITE_BUCKET, ...missing } = complete;
    expect(() => readEnv(missing)).toThrow(/NEXT_PUBLIC_APPWRITE_BUCKET/);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test tests/unit/env.test.ts`
Expected: FAIL, cannot resolve `@/lib/appwrite/env`.

- [ ] **Step 3: Write the env module**

Create `lib/appwrite/env.ts`:

```ts
export interface AppwriteEnv {
  endpoint: string;
  projectId: string;
  apiKey: string;
  databaseId: string;
  usersTableId: string;
  filesTableId: string;
  bucketId: string;
}

const KEYS = {
  endpoint: "NEXT_PUBLIC_APPWRITE_ENDPOINT",
  projectId: "NEXT_PUBLIC_APPWRITE_PROJECT",
  apiKey: "NEXT_APPWRITE_KEY",
  databaseId: "NEXT_PUBLIC_APPWRITE_DATABASE",
  usersTableId: "NEXT_PUBLIC_APPWRITE_USERS_TABLE",
  filesTableId: "NEXT_PUBLIC_APPWRITE_FILES_TABLE",
  bucketId: "NEXT_PUBLIC_APPWRITE_BUCKET",
} as const;

export function readEnv(source: Record<string, string | undefined>): AppwriteEnv {
  const result = {} as AppwriteEnv;
  for (const [field, key] of Object.entries(KEYS)) {
    const value = source[key];
    if (!value) {
      throw new Error(`Missing environment variable ${key}. Run npm run setup.`);
    }
    result[field as keyof AppwriteEnv] = value;
  }
  return result;
}

export const appwriteEnv = (): AppwriteEnv => readEnv(process.env);
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npm test tests/unit/env.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 5: Write the client factory**

Create `lib/appwrite/client.ts`. This is the only file in the app permitted to import `node-appwrite`.

```ts
import "server-only";
import { cookies } from "next/headers";
import {
  Client,
  Account,
  TablesDB,
  Storage,
  Tokens,
  Users,
} from "node-appwrite";
import { appwriteEnv } from "./env";

export const SESSION_COOKIE = "slate-session";

function baseClient(): Client {
  const env = appwriteEnv();
  return new Client().setEndpoint(env.endpoint).setProject(env.projectId);
}

/**
 * Full privilege client. Only for work that happens before a session exists:
 * account creation and OTP exchange, plus provisioning in tests.
 */
export function createAdminClient() {
  const client = baseClient().setKey(appwriteEnv().apiKey);
  return {
    get account() { return new Account(client); },
    get tables() { return new TablesDB(client); },
    get storage() { return new Storage(client); },
    get tokens() { return new Tokens(client); },
    get users() { return new Users(client); },
  };
}

/**
 * Acts as the signed in user. Throws when there is no session so callers
 * fail loudly rather than silently querying as nobody.
 */
export async function createSessionClient() {
  const session = (await cookies()).get(SESSION_COOKIE);
  if (!session?.value) {
    throw new Error("No session");
  }
  const client = baseClient().setSession(session.value);
  return {
    get account() { return new Account(client); },
    get tables() { return new TablesDB(client); },
    get storage() { return new Storage(client); },
    get tokens() { return new Tokens(client); },
  };
}
```

- [ ] **Step 6: Install the server-only guard**

```bash
npm i server-only
```

- [ ] **Step 7: Verify the build**

Run: `npm run build && npm test`
Expected: both pass.

- [ ] **Step 8: Commit**

```bash
git add lib/appwrite tests/unit/env.test.ts package.json
git commit -m "feat: add validated env and Appwrite client factory"
```

---

### Task 5: Playwright harness with admin-token login

Playwright cannot read an inbox. `Users.createToken({ userId })` returns an OTP secret directly, which is how tests drive the real auth flow without email.

**Files:**
- Create: `playwright.config.ts`, `tests/e2e/fixtures.ts`, `tests/e2e/smoke.spec.ts`

**Interfaces:**
- Consumes: `createAdminClient` from Task 4
- Produces:
  - `test` and `expect` re-exported with a `signedInPage` fixture
  - `createTestUser(): Promise<{ userId, email, fullName }>`
  - `deleteTestUser(userId: string): Promise<void>`

- [ ] **Step 1: Write the Playwright config**

Create `playwright.config.ts`:

```ts
import { defineConfig } from "@playwright/test";
import "dotenv/config";

// Playwright's own process is plain Node, so it does not pick up .env.local
// the way Next.js does. Load it explicitly before any fixture reads env.
import { config } from "dotenv";
config({ path: ".env.local" });

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
```

- [ ] **Step 2: Write the fixtures**

Create `tests/e2e/fixtures.ts`:

Note the client here is built locally rather than imported from `lib/appwrite/client.ts`. That module imports `server-only`, which throws outside a Next.js server context, and `createSessionClient` calls `next/headers`, which does not exist in Playwright's process.

```ts
import { test as base, expect } from "@playwright/test";
import { Client, Users, TablesDB, ID, Query } from "node-appwrite";
import { readEnv } from "@/lib/appwrite/env";

const env = readEnv(process.env);

const admin = new Client()
  .setEndpoint(env.endpoint)
  .setProject(env.projectId)
  .setKey(env.apiKey);

const users = new Users(admin);
const tables = new TablesDB(admin);

export interface TestUser {
  userId: string;
  email: string;
  fullName: string;
}

/**
 * Creates both the auth user and the matching users row, because sign in
 * looks the account up by row and would otherwise reject the test user.
 */
export async function createTestUser(): Promise<TestUser> {
  const email = `slate-test-${Date.now()}@example.com`;
  const fullName = "Slate Tester";

  const user = await users.create({
    userId: ID.unique(),
    email,
    name: fullName,
  });

  await tables.createRow({
    databaseId: env.databaseId,
    tableId: env.usersTableId,
    rowId: ID.unique(),
    data: {
      fullName,
      email,
      avatar: "/assets/avatar.svg",
      accountId: user.$id,
    },
  });

  return { userId: user.$id, email, fullName };
}

/**
 * The auth user and the users row are separate records with no relationship
 * between them, so deleting the auth user alone would leave an orphan row
 * and its unique email would block the next run.
 */
export async function deleteTestUser(userId: string): Promise<void> {
  const rows = await tables.listRows({
    databaseId: env.databaseId,
    tableId: env.usersTableId,
    queries: [Query.equal("accountId", [userId])],
  });
  for (const row of rows.rows) {
    // Cascades to that user's files rows via the owner relationship.
    await tables.deleteRow({
      databaseId: env.databaseId,
      tableId: env.usersTableId,
      rowId: row.$id,
    });
  }
  await users.delete({ userId });
}

/** Returns the OTP secret without going anywhere near an inbox. */
export async function issueOtp(userId: string): Promise<string> {
  const token = await users.createToken({ userId, length: 6, expire: 300 });
  return token.secret;
}

export const test = base.extend<{ user: TestUser }>({
  user: async ({}, use) => {
    const user = await createTestUser();
    await use(user);
    await deleteTestUser(user.userId);
  },
});

export { expect };
```

- [ ] **Step 3: Write a failing smoke spec**

Create `tests/e2e/smoke.spec.ts`:

```ts
import { test, expect } from "./fixtures";

test("the sign in page renders", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
});

test("a test user can be created and torn down", async ({ user }) => {
  expect(user.email).toContain("@example.com");
});
```

- [ ] **Step 4: Run it and watch the first test fail**

Run: `npm run test:e2e`
Expected: the user fixture test PASSES, the sign in test FAILS with a 404 because `/sign-in` does not exist yet. That is the correct state: Task 6 makes it pass.

- [ ] **Step 5: Commit**

```bash
git add playwright.config.ts tests/e2e
git commit -m "test: add Playwright harness with admin-token OTP fixtures"
```

---

### Task 6: Authentication

**Files:**
- Create: `lib/actions/user.actions.ts`, `app/(auth)/layout.tsx`, `app/(auth)/sign-in/page.tsx`, `app/(auth)/sign-up/page.tsx`, `components/auth-form.tsx`, `components/otp-modal.tsx`
- Test: `tests/e2e/auth.spec.ts`

**Interfaces:**
- Consumes: `createAdminClient`, `createSessionClient`, `SESSION_COOKIE`, `wrapAction`, `appwriteEnv`
- Produces:
  - `createAccount(input: { fullName: string; email: string }): Promise<Result<{ accountId: string }>>`
  - `signIn(input: { email: string }): Promise<Result<{ accountId: string }>>`
  - `verifyOtp(input: { accountId: string; otp: string }): Promise<Result<null>>`
  - `getCurrentUser(): Promise<SlateUser | null>` (plain, not wrapped, because callers treat null as the failure case)
  - `signOut(): Promise<Result<null>>`

- [ ] **Step 1: Write the failing E2E test**

Create `tests/e2e/auth.spec.ts`:

```ts
import { test, expect, issueOtp } from "./fixtures";

test("an existing user signs in with an OTP and lands on the dashboard", async ({
  page,
  user,
}) => {
  await page.goto("/sign-in");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByRole("button", { name: /send code/i }).click();

  await expect(page.getByText(/enter the code/i)).toBeVisible();

  const secret = await issueOtp(user.userId);
  await page.getByRole("textbox", { name: /code/i }).fill(secret);
  await page.getByRole("button", { name: /verify/i }).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByText(user.email)).toBeVisible();
});

test("an unauthenticated visitor is redirected away from the dashboard", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/sign-in/);
});

test("a wrong OTP shows an error and keeps the user on the modal", async ({
  page,
  user,
}) => {
  await page.goto("/sign-in");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByRole("button", { name: /send code/i }).click();
  await page.getByRole("textbox", { name: /code/i }).fill("000000");
  await page.getByRole("button", { name: /verify/i }).click();

  await expect(page.getByText(/invalid|expired/i)).toBeVisible();
  await expect(page).not.toHaveURL("/");
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `npm run test:e2e tests/e2e/auth.spec.ts`
Expected: FAIL, `/sign-in` returns 404.

- [ ] **Step 3: Write the user actions**

Create `lib/actions/user.actions.ts`:

```ts
"use server";

import { cookies } from "next/headers";
import { ID, Query } from "node-appwrite";
import { createAdminClient, createSessionClient, SESSION_COOKIE } from "@/lib/appwrite/client";
import { appwriteEnv } from "@/lib/appwrite/env";
import { wrapAction } from "@/lib/result";
import type { SlateUser } from "@/types";

const AVATAR_PLACEHOLDER = "/assets/avatar.svg";

async function findUserByEmail(email: string) {
  const env = appwriteEnv();
  const { tables } = createAdminClient();
  const rows = await tables.listRows({
    databaseId: env.databaseId,
    tableId: env.usersTableId,
    queries: [Query.equal("email", [email])],
  });
  return rows.rows[0] ?? null;
}

export const createAccount = wrapAction(
  async ({ fullName, email }: { fullName: string; email: string }) => {
    const env = appwriteEnv();
    const { account, tables } = createAdminClient();
    const normalised = email.trim().toLowerCase();

    // createEmailToken creates the auth user when the email is new and
    // ignores the supplied id when it already exists.
    const token = await account.createEmailToken({
      userId: ID.unique(),
      email: normalised,
    });

    const existing = await findUserByEmail(normalised);
    if (!existing) {
      await tables.createRow({
        databaseId: env.databaseId,
        tableId: env.usersTableId,
        rowId: ID.unique(),
        data: {
          fullName: fullName.trim(),
          email: normalised,
          avatar: AVATAR_PLACEHOLDER,
          accountId: token.userId,
        },
      });
    }

    return { accountId: token.userId };
  }
);

export const signIn = wrapAction(async ({ email }: { email: string }) => {
  const { account } = createAdminClient();
  const normalised = email.trim().toLowerCase();

  const existing = await findUserByEmail(normalised);
  if (!existing) {
    throw new Error("No account with that email. Sign up instead.");
  }

  const token = await account.createEmailToken({
    userId: existing.accountId as string,
    email: normalised,
  });
  return { accountId: token.userId };
});

export const verifyOtp = wrapAction(
  async ({ accountId, otp }: { accountId: string; otp: string }) => {
    const { account } = createAdminClient();
    const session = await account.createSession({
      userId: accountId,
      secret: otp,
    });

    (await cookies()).set(SESSION_COOKIE, session.secret, {
      path: "/",
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
    });

    return null;
  }
);

export async function getCurrentUser(): Promise<SlateUser | null> {
  try {
    const env = appwriteEnv();
    const { account } = await createSessionClient();
    const { tables } = createAdminClient();

    const current = await account.get();
    const rows = await tables.listRows({
      databaseId: env.databaseId,
      tableId: env.usersTableId,
      queries: [Query.equal("accountId", [current.$id])],
    });

    const row = rows.rows[0];
    if (!row) return null;

    return {
      id: row.$id,
      fullName: row.fullName as string,
      email: row.email as string,
      avatar: (row.avatar as string) ?? AVATAR_PLACEHOLDER,
      accountId: row.accountId as string,
    };
  } catch {
    // No session, expired session, or deleted user all mean "not signed in".
    return null;
  }
}

export const signOut = wrapAction(async () => {
  try {
    const { account } = await createSessionClient();
    await account.deleteSession({ sessionId: "current" });
  } finally {
    (await cookies()).delete(SESSION_COOKIE);
  }
  return null;
});
```

- [ ] **Step 4: Write the auth form**

Create `components/auth-form.tsx`:

```tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OtpModal } from "@/components/otp-modal";
import { createAccount, signIn } from "@/lib/actions/user.actions";

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [accountId, setAccountId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const isSignUp = mode === "sign-up";

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    const result = isSignUp
      ? await createAccount({ fullName, email })
      : await signIn({ email });
    setPending(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setAccountId(result.data.accountId);
  }

  return (
    <>
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-4xl tracking-tight">
            {isSignUp ? "Create an account" : "Sign in"}
          </h1>
          <p className="text-muted text-sm">
            No passwords. We send a six digit code.
          </p>
        </div>

        {isSignUp && (
          <div className="space-y-2">
            <Label htmlFor="fullName">Full name</Label>
            <Input
              id="fullName"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Sending" : "Send code"}
        </Button>

        <p className="text-muted text-sm">
          {isSignUp ? "Already have an account? " : "New here? "}
          <Link
            href={isSignUp ? "/sign-in" : "/sign-up"}
            className="text-accent underline underline-offset-4"
          >
            {isSignUp ? "Sign in" : "Create one"}
          </Link>
        </p>
      </form>

      {accountId && (
        <OtpModal
          accountId={accountId}
          email={email}
          onClose={() => setAccountId(null)}
        />
      )}
    </>
  );
}
```

- [ ] **Step 5: Write the OTP modal**

Create `components/otp-modal.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { verifyOtp } from "@/lib/actions/user.actions";

export function OtpModal({
  accountId,
  email,
  onClose,
}: {
  accountId: string;
  email: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [otp, setOtp] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onVerify() {
    setPending(true);
    setError(null);
    const result = await verifyOtp({ accountId, otp });
    setPending(false);

    if (!result.ok) {
      setError("That code is invalid or expired. Try again.");
      setOtp("");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="bg-surface border-border">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            Enter the code
          </DialogTitle>
          <DialogDescription className="text-muted">
            We sent six digits to {email}.
          </DialogDescription>
        </DialogHeader>

        <InputOTP maxLength={6} value={otp} onChange={setOtp} aria-label="Code">
          <InputOTPGroup>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <InputOTPSlot key={i} index={i} />
            ))}
          </InputOTPGroup>
        </InputOTP>

        {error && <p className="text-danger text-sm">{error}</p>}

        <Button onClick={onVerify} disabled={pending || otp.length < 6}>
          {pending ? "Verifying" : "Verify"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 6: Write the auth pages and layout**

Create `app/(auth)/layout.tsx`:

```tsx
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      {children}
    </main>
  );
}
```

Create `app/(auth)/sign-in/page.tsx`:

```tsx
import { AuthForm } from "@/components/auth-form";

export default function SignInPage() {
  return <AuthForm mode="sign-in" />;
}
```

Create `app/(auth)/sign-up/page.tsx`:

```tsx
import { AuthForm } from "@/components/auth-form";

export default function SignUpPage() {
  return <AuthForm mode="sign-up" />;
}
```

- [ ] **Step 7: Add a temporary guarded dashboard so the redirect test passes**

Replace `app/page.tsx` with `app/(root)/page.tsx` (delete the scaffold's `app/page.tsx`):

```tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/actions/user.actions";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  return (
    <div className="p-8">
      <h1 className="font-display text-3xl">Signed in</h1>
      <p className="text-muted">{user.email}</p>
    </div>
  );
}
```

- [ ] **Step 8: Run the E2E tests and watch them pass**

Run: `npm run test:e2e tests/e2e/auth.spec.ts`
Expected: PASS, 3 tests.

Note that `signIn` calls `createEmailToken` with the existing `accountId`. Appwrite ignores the supplied user id when the email already belongs to an account, so the returned `token.userId` is authoritative and is what the OTP must be verified against. That is why the action returns `token.userId` rather than echoing back the row's `accountId`.

- [ ] **Step 9: Commit**

```bash
git add lib/actions app components tests
git commit -m "feat: add passwordless OTP authentication"
```

---

### Task 7: App shell with sidebar, header, and mobile navigation

**Files:**
- Create: `app/(root)/layout.tsx`, `components/sidebar.tsx`, `components/header.tsx`, `components/mobile-nav.tsx`, `components/sign-out-button.tsx`
- Test: `tests/e2e/navigation.spec.ts`

**Interfaces:**
- Consumes: `getCurrentUser`, `signOut`
- Produces: `NAV_ITEMS: { label: string; href: string; icon: LucideIcon }[]` exported from `components/sidebar.tsx`

- [ ] **Step 1: Write the failing navigation test**

Create `tests/e2e/navigation.spec.ts`:

```ts
import { test, expect, issueOtp } from "./fixtures";

test.beforeEach(async ({ page, user }) => {
  await page.goto("/sign-in");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByRole("button", { name: /send code/i }).click();
  const secret = await issueOtp(user.userId);
  await page.getByRole("textbox", { name: /code/i }).fill(secret);
  await page.getByRole("button", { name: /verify/i }).click();
  await expect(page).toHaveURL("/");
});

test("the sidebar links to every file type route", async ({ page }) => {
  for (const [label, path] of [
    ["Documents", "/documents"],
    ["Images", "/images"],
    ["Media", "/media"],
    ["Others", "/others"],
  ] as const) {
    await page.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(path);
  }
});

test("signing out returns to sign in and clears the session", async ({ page }) => {
  await page.getByRole("button", { name: /sign out/i }).click();
  await expect(page).toHaveURL(/sign-in/);
  await page.goto("/");
  await expect(page).toHaveURL(/sign-in/);
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `npm run test:e2e tests/e2e/navigation.spec.ts`
Expected: FAIL, no sidebar links exist.

- [ ] **Step 3: Write the sidebar**

Create `components/sidebar.tsx`:

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid, FileText, Image, Play, Shapes } from "lucide-react";
import { cn } from "@/lib/utils";
import { SLATE } from "@/lib/constants";

export const NAV_ITEMS = [
  { label: "Dashboard", href: "/", icon: LayoutGrid },
  { label: "Documents", href: "/documents", icon: FileText },
  { label: "Images", href: "/images", icon: Image },
  { label: "Media", href: "/media", icon: Play },
  { label: "Others", href: "/others", icon: Shapes },
] as const;

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="border-border hidden w-60 shrink-0 border-r p-6 lg:block">
      <Link href="/" className="font-display mb-10 block text-2xl tracking-tight">
        {SLATE.name}
      </Link>

      <nav className="space-y-1">
        {NAV_ITEMS.map(({ label, href, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-accent text-accent-fg"
                  : "text-muted hover:text-fg hover:bg-surface"
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
```

- [ ] **Step 4: Write the sign out button**

Create `components/sign-out-button.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/actions/user.actions";

export function SignOutButton() {
  const router = useRouter();

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label="Sign out"
      onClick={async () => {
        await signOut();
        router.push("/sign-in");
        router.refresh();
      }}
    >
      <LogOut className="size-4" />
      Sign out
    </Button>
  );
}
```

- [ ] **Step 5: Write the header and mobile nav**

Create `components/header.tsx`:

```tsx
import { SignOutButton } from "@/components/sign-out-button";
import { MobileNav } from "@/components/mobile-nav";
import type { SlateUser } from "@/types";

export function Header({ user }: { user: SlateUser }) {
  return (
    <header className="border-border flex items-center justify-between border-b px-6 py-4">
      <MobileNav />
      <div className="flex-1" />
      <div className="flex items-center gap-4">
        <span className="text-muted hidden text-sm sm:block">{user.email}</span>
        <SignOutButton />
      </div>
    </header>
  );
}
```

Create `components/mobile-nav.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { NAV_ITEMS } from "@/components/sidebar";
import { SLATE } from "@/lib/constants";

export function MobileNav() {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild className="lg:hidden">
        <Button variant="ghost" size="icon" aria-label="Open navigation">
          <Menu className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="bg-bg border-border">
        <SheetTitle className="font-display text-2xl">{SLATE.name}</SheetTitle>
        <nav className="mt-8 space-y-1">
          {NAV_ITEMS.map(({ label, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className="text-muted hover:text-fg flex items-center gap-3 rounded-lg px-3 py-2 text-sm"
            >
              <Icon className="size-4" />
              {label}
            </Link>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
```

- [ ] **Step 6: Write the root layout with the auth guard**

Create `app/(root)/layout.tsx`:

```tsx
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/sidebar";
import { Header } from "@/components/header";
import { getCurrentUser } from "@/lib/actions/user.actions";

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header user={user} />
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
```

Simplify `app/(root)/page.tsx` now that the layout guards:

```tsx
export default function DashboardPage() {
  return <h1 className="font-display text-3xl tracking-tight">Dashboard</h1>;
}
```

- [ ] **Step 7: Add placeholder type routes so navigation resolves**

Create `app/(root)/[type]/page.tsx`:

```tsx
import { notFound } from "next/navigation";
import { typeSlugToFileTypes } from "@/lib/utils";

export default async function TypePage({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;
  if (!typeSlugToFileTypes(type)) notFound();

  return (
    <h1 className="font-display text-3xl tracking-tight capitalize">{type}</h1>
  );
}
```

- [ ] **Step 8: Run the tests and watch them pass**

Run: `npm run test:e2e`
Expected: PASS, auth and navigation specs green.

- [ ] **Step 9: Commit**

```bash
git add app components
git commit -m "feat: add app shell with sidebar, header, and mobile navigation"
```

---

### Task 8: File upload

**Files:**
- Create: `lib/actions/file.actions.ts`, `components/file-uploader.tsx`
- Modify: `components/header.tsx` (mount the uploader)
- Test: `tests/e2e/upload.spec.ts`

**Interfaces:**
- Consumes: client factory, `getCurrentUser`, `getExtension`, `getFileType`, `isFileTooLarge`
- Produces:
  - `uploadFile(formData: FormData): Promise<Result<{ id: string }>>` reading the `file` field
  - `rowToSlateFile(row, url)` internal helper shared with Task 9

- [ ] **Step 1: Write the failing upload test**

Create `tests/e2e/upload.spec.ts`:

```ts
import { test, expect, issueOtp } from "./fixtures";
import path from "node:path";

test.beforeEach(async ({ page, user }) => {
  await page.goto("/sign-in");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByRole("button", { name: /send code/i }).click();
  const secret = await issueOtp(user.userId);
  await page.getByRole("textbox", { name: /code/i }).fill(secret);
  await page.getByRole("button", { name: /verify/i }).click();
  await expect(page).toHaveURL("/");
});

test("uploading a document makes it appear under Documents", async ({ page }) => {
  await page.setInputFiles(
    'input[type="file"]',
    path.join(__dirname, "fixtures/sample.txt")
  );

  await expect(page.getByText("sample.txt")).toBeVisible({ timeout: 15_000 });

  await page.getByRole("link", { name: "Documents" }).click();
  await expect(page.getByText("sample.txt")).toBeVisible();
});

test("a file over the size limit is rejected before uploading", async ({ page }) => {
  await page.setInputFiles('input[type="file"]', {
    name: "huge.bin",
    mimeType: "application/octet-stream",
    buffer: Buffer.alloc(51 * 1024 * 1024),
  });

  await expect(page.getByText(/too large|50 MB/i)).toBeVisible();
});
```

Create the fixture file `tests/e2e/fixtures/sample.txt` containing the single line `slate test document`.

- [ ] **Step 2: Run and watch it fail**

Run: `npm run test:e2e tests/e2e/upload.spec.ts`
Expected: FAIL, there is no file input on the page.

- [ ] **Step 3: Write the upload action**

Create `lib/actions/file.actions.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { ID, Query, InputFile } from "node-appwrite";
import { createSessionClient, createAdminClient } from "@/lib/appwrite/client";
import { appwriteEnv } from "@/lib/appwrite/env";
import { wrapAction } from "@/lib/result";
import { getCurrentUser } from "@/lib/actions/user.actions";
import {
  getExtension,
  getFileType,
  isFileTooLarge,
  buildFileUrl,
} from "@/lib/utils";
import { FILE_TOKEN_TTL_SECONDS } from "@/lib/constants";
import type { SlateFile } from "@/types";

/**
 * Mints a short lived URL the browser can load directly from Appwrite.
 * Deliberately not stored: a persisted URL would embed a dead token.
 */
async function mintUrl(bucketFileId: string): Promise<string> {
  const env = appwriteEnv();
  const { tokens } = createAdminClient();
  const expire = new Date(
    Date.now() + FILE_TOKEN_TTL_SECONDS * 1000
  ).toISOString();

  const token = await tokens.createFileToken({
    bucketId: env.bucketId,
    fileId: bucketFileId,
    expire,
  });

  return buildFileUrl({
    endpoint: env.endpoint,
    projectId: env.projectId,
    bucketId: env.bucketId,
    fileId: bucketFileId,
    token: token.secret,
  });
}

function rowToSlateFile(row: Record<string, any>, url: string): SlateFile {
  return {
    id: row.$id,
    name: row.name,
    type: row.type,
    extension: row.extension ?? "",
    size: row.size,
    bucketFileId: row.bucketFileId,
    accountId: row.accountId,
    users: row.users ?? [],
    ownerName: row.owner?.fullName ?? "",
    ownerEmail: row.owner?.email ?? "",
    createdAt: row.$createdAt,
    updatedAt: row.$updatedAt,
    url,
  };
}

export const uploadFile = wrapAction(async (formData: FormData) => {
  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new Error("No file received.");
  }
  if (isFileTooLarge(file.size)) {
    throw new Error(`${file.name} is larger than the 50 MB limit.`);
  }

  const user = await getCurrentUser();
  if (!user) throw new Error("You are not signed in.");

  const env = appwriteEnv();
  const { storage, tables } = await createSessionClient();

  const buffer = Buffer.from(await file.arrayBuffer());
  const uploaded = await storage.createFile({
    bucketId: env.bucketId,
    fileId: ID.unique(),
    file: InputFile.fromBuffer(buffer, file.name),
  });

  const extension = getExtension(file.name);
  const row = await tables.createRow({
    databaseId: env.databaseId,
    tableId: env.filesTableId,
    rowId: ID.unique(),
    data: {
      name: file.name,
      type: getFileType(extension),
      extension,
      size: file.size,
      bucketFileId: uploaded.$id,
      accountId: user.accountId,
      users: [],
      owner: user.id,
    },
  });

  revalidatePath("/", "layout");
  return { id: row.$id };
});
```

- [ ] **Step 4: Write the uploader component**

Create `components/file-uploader.tsx`:

```tsx
"use client";

import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { uploadFile } from "@/lib/actions/file.actions";
import { isFileTooLarge, formatBytes } from "@/lib/utils";
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";

type Status = "uploading" | "done" | "failed";

export function FileUploader() {
  const router = useRouter();
  const [items, setItems] = useState<{ name: string; status: Status }[]>([]);

  const onDrop = useCallback(
    async (accepted: File[]) => {
      // Each file is tracked separately so one failure cannot abort the batch.
      for (const file of accepted) {
        if (isFileTooLarge(file.size)) {
          toast.error(
            `${file.name} is too large. The limit is ${formatBytes(MAX_FILE_SIZE_BYTES)}.`
          );
          continue;
        }

        setItems((prev) => [...prev, { name: file.name, status: "uploading" }]);

        const data = new FormData();
        data.append("file", file);
        const result = await uploadFile(data);

        setItems((prev) =>
          prev.map((item) =>
            item.name === file.name
              ? { ...item, status: result.ok ? "done" : "failed" }
              : item
          )
        );

        if (result.ok) {
          router.refresh();
        } else {
          toast.error(result.error);
        }
      }

      setTimeout(() => setItems([]), 2500);
    },
    [router]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop });

  return (
    <div {...getRootProps()} className="relative">
      <input {...getInputProps()} aria-label="Upload files" />
      <Button type="button" className="gap-2">
        <Upload className="size-4" />
        Upload
      </Button>

      {isDragActive && (
        <div className="bg-bg/90 border-accent fixed inset-0 z-50 flex items-center justify-center border-2 border-dashed">
          <p className="font-display text-3xl">Drop to upload</p>
        </div>
      )}

      {items.length > 0 && (
        <ul className="bg-surface border-border absolute right-0 z-40 mt-2 w-64 space-y-1 rounded-lg border p-3 text-sm">
          {items.map((item) => (
            <li key={item.name} className="flex justify-between gap-2">
              <span className="truncate">{item.name}</span>
              <span
                className={
                  item.status === "failed" ? "text-danger" : "text-muted"
                }
              >
                {item.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Mount the uploader in the header**

In `components/header.tsx`, import `FileUploader` and render it before the email span:

```tsx
import { FileUploader } from "@/components/file-uploader";
```

```tsx
      <div className="flex items-center gap-4">
        <FileUploader />
        <span className="text-muted hidden text-sm sm:block">{user.email}</span>
        <SignOutButton />
      </div>
```

- [ ] **Step 6: Run the tests**

Run: `npm run test:e2e tests/e2e/upload.spec.ts`
Expected: the oversize test PASSES. The "appears under Documents" test still FAILS because listing does not exist yet. That is expected; Task 9 completes it.

- [ ] **Step 7: Commit**

```bash
git add lib components tests
git commit -m "feat: add file upload with per file status and size guard"
```

---

### Task 9: File listing, type routes, and sorting

**Files:**
- Create: `components/file-card.tsx`, `components/file-grid.tsx`, `components/sort-select.tsx`, `components/empty-state.tsx`
- Modify: `lib/actions/file.actions.ts` (add `getFiles`), `app/(root)/[type]/page.tsx`
- Test: completes `tests/e2e/upload.spec.ts`, adds `tests/e2e/sort.spec.ts`

**Interfaces:**
- Consumes: `mintUrl`, `rowToSlateFile`, `parseSort`, `sortToOrder`, `typeSlugToFileTypes`
- Produces: `getFiles(input: { types?: FileType[]; searchText?: string; sort?: SortKey; limit?: number }): Promise<Result<SlateFile[]>>`

- [ ] **Step 1: Write the failing sort test**

Create `tests/e2e/sort.spec.ts`:

```ts
import { test, expect, issueOtp } from "./fixtures";

test.beforeEach(async ({ page, user }) => {
  await page.goto("/sign-in");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByRole("button", { name: /send code/i }).click();
  const secret = await issueOtp(user.userId);
  await page.getByRole("textbox", { name: /code/i }).fill(secret);
  await page.getByRole("button", { name: /verify/i }).click();

  for (const name of ["alpha.txt", "zulu.txt"]) {
    await page.setInputFiles('input[type="file"]', {
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(name),
    });
    await expect(page.getByText(name)).toBeVisible({ timeout: 15_000 });
  }
});

test("sorting by name is reflected in the URL and survives a reload", async ({
  page,
}) => {
  await page.goto("/documents");
  await page.getByLabel(/sort/i).selectOption("name-asc");

  await expect(page).toHaveURL(/sort=name-asc/);

  const names = page.getByTestId("file-name");
  await expect(names.first()).toHaveText("alpha.txt");

  await page.reload();
  await expect(names.first()).toHaveText("alpha.txt");
});

test("an invalid sort in the URL falls back rather than erroring", async ({
  page,
}) => {
  await page.goto("/documents?sort=nonsense");
  await expect(page.getByTestId("file-name").first()).toBeVisible();
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `npm run test:e2e tests/e2e/sort.spec.ts`
Expected: FAIL, no sort control and no `file-name` test ids.

- [ ] **Step 3: Add `getFiles` to `lib/actions/file.actions.ts`**

```ts
export const getFiles = wrapAction(
  async (input: {
    types?: FileType[];
    searchText?: string;
    sort?: SortKey;
    limit?: number;
  } = {}) => {
    const user = await getCurrentUser();
    if (!user) throw new Error("You are not signed in.");

    const env = appwriteEnv();
    const { tables } = await createSessionClient();
    const { field, direction } = sortToOrder(parseSort(input.sort));

    const queries = [
      // Owned by me, or shared with my email.
      Query.or([
        Query.equal("accountId", [user.accountId]),
        Query.contains("users", [user.email]),
      ]),
      direction === "asc" ? Query.orderAsc(field) : Query.orderDesc(field),
    ];

    if (input.types?.length) {
      queries.push(Query.equal("type", input.types));
    }
    if (input.searchText) {
      queries.push(Query.search("name", input.searchText));
    }
    if (input.limit) {
      queries.push(Query.limit(input.limit));
    }

    const rows = await tables.listRows({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      queries,
    });

    // One token per file. This is the first thing to optimise if listing
    // becomes slow: batch or cache by bucketFileId.
    return Promise.all(
      rows.rows.map(async (row) =>
        rowToSlateFile(row, await mintUrl(row.bucketFileId as string))
      )
    );
  }
);
```

Add the imports at the top of the file:

```ts
import { parseSort, sortToOrder } from "@/lib/utils";
import type { FileType, SortKey } from "@/types";
```

- [ ] **Step 4: Write the empty state**

Create `components/empty-state.tsx`:

```tsx
import { FolderOpen } from "lucide-react";

export function EmptyState({
  title,
  hint,
}: {
  title: string;
  hint: string;
}) {
  return (
    <div className="border-border flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-20 text-center">
      <FolderOpen className="text-muted size-8" />
      <p className="font-display text-xl">{title}</p>
      <p className="text-muted max-w-xs text-sm">{hint}</p>
    </div>
  );
}
```

- [ ] **Step 5: Write the file card and grid**

Create `components/file-card.tsx`:

```tsx
import Link from "next/link";
import { formatBytes } from "@/lib/utils";
import type { SlateFile } from "@/types";

export function FileCard({ file }: { file: SlateFile }) {
  return (
    <article className="border-border bg-surface hover:border-accent/50 group rounded-xl border p-4 transition-colors">
      <div className="bg-bg mb-3 flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg">
        {file.type === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={file.url}
            alt={file.name}
            className="size-full object-cover"
            loading="lazy"
          />
        ) : (
          <span className="text-muted font-display text-2xl uppercase">
            {file.extension || "file"}
          </span>
        )}
      </div>

      <Link
        href={file.url}
        target="_blank"
        rel="noreferrer"
        data-testid="file-name"
        className="block truncate text-sm font-medium"
      >
        {file.name}
      </Link>
      <p className="text-muted mt-1 text-xs">{formatBytes(file.size)}</p>
    </article>
  );
}
```

Create `components/file-grid.tsx`:

```tsx
import { FileCard } from "@/components/file-card";
import { EmptyState } from "@/components/empty-state";
import type { SlateFile } from "@/types";

export function FileGrid({ files }: { files: SlateFile[] }) {
  if (files.length === 0) {
    return (
      <EmptyState
        title="Nothing here yet"
        hint="Drop a file anywhere on this page, or use the upload button."
      />
    );
  }

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
      {files.map((file) => (
        <FileCard key={file.id} file={file} />
      ))}
    </div>
  );
}
```

- [ ] **Step 6: Write the sort control**

Create `components/sort-select.tsx`:

```tsx
"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { SORT_KEYS } from "@/types";

const LABELS: Record<(typeof SORT_KEYS)[number], string> = {
  "createdAt-desc": "Newest first",
  "createdAt-asc": "Oldest first",
  "name-asc": "Name A to Z",
  "name-desc": "Name Z to A",
  "size-desc": "Largest first",
  "size-asc": "Smallest first",
};

export function SortSelect() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  return (
    <select
      aria-label="Sort"
      defaultValue={params.get("sort") ?? "createdAt-desc"}
      onChange={(event) => {
        const next = new URLSearchParams(params);
        next.set("sort", event.target.value);
        router.push(`${pathname}?${next}`);
      }}
      className="border-border bg-surface rounded-lg border px-3 py-2 text-sm"
    >
      {SORT_KEYS.map((key) => (
        <option key={key} value={key}>
          {LABELS[key]}
        </option>
      ))}
    </select>
  );
}
```

- [ ] **Step 7: Wire the type route**

Replace `app/(root)/[type]/page.tsx`:

```tsx
import { notFound } from "next/navigation";
import { FileGrid } from "@/components/file-grid";
import { SortSelect } from "@/components/sort-select";
import { getFiles } from "@/lib/actions/file.actions";
import { typeSlugToFileTypes, parseSort } from "@/lib/utils";

export default async function TypePage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ sort?: string }>;
}) {
  const { type } = await params;
  const { sort } = await searchParams;

  const types = typeSlugToFileTypes(type);
  if (!types) notFound();

  const result = await getFiles({ types, sort: parseSort(sort) });

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-3xl tracking-tight capitalize">
          {type}
        </h1>
        <SortSelect />
      </div>

      {result.ok ? (
        <FileGrid files={result.data} />
      ) : (
        <p className="text-danger">{result.error}</p>
      )}
    </section>
  );
}
```

- [ ] **Step 8: Run the tests and watch them pass**

Run: `npm run test:e2e`
Expected: PASS, including the upload spec's "appears under Documents" test that was failing at the end of Task 8.

- [ ] **Step 9: Commit**

```bash
git add lib components app tests
git commit -m "feat: add file listing, type routes, and URL driven sorting"
```

---

### Task 10: File actions: rename, share, delete, download

**Files:**
- Create: `components/file-actions.tsx`
- Modify: `lib/actions/file.actions.ts`, `components/file-card.tsx`
- Test: `tests/e2e/file-actions.spec.ts`

**Interfaces:**
- Produces:
  - `renameFile(input: { fileId: string; name: string }): Promise<Result<null>>`
  - `updateFileUsers(input: { fileId: string; emails: string[] }): Promise<Result<null>>`
  - `deleteFile(input: { fileId: string; bucketFileId: string }): Promise<Result<null>>`

- [ ] **Step 1: Write the failing test**

Create `tests/e2e/file-actions.spec.ts`:

```ts
import { test, expect, issueOtp } from "./fixtures";

test.beforeEach(async ({ page, user }) => {
  await page.goto("/sign-in");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByRole("button", { name: /send code/i }).click();
  const secret = await issueOtp(user.userId);
  await page.getByRole("textbox", { name: /code/i }).fill(secret);
  await page.getByRole("button", { name: /verify/i }).click();

  await page.setInputFiles('input[type="file"]', {
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("hello"),
  });
  await expect(page.getByText("notes.txt")).toBeVisible({ timeout: 15_000 });
});

test("renaming a file updates the card", async ({ page }) => {
  await page.getByRole("button", { name: /actions for notes.txt/i }).click();
  await page.getByRole("menuitem", { name: /rename/i }).click();
  await page.getByLabel(/new name/i).fill("renamed.txt");
  await page.getByRole("button", { name: /save/i }).click();

  await expect(page.getByText("renamed.txt")).toBeVisible();
  await expect(page.getByText("notes.txt")).toHaveCount(0);
});

test("sharing rejects an invalid email instead of silently dropping it", async ({
  page,
}) => {
  await page.getByRole("button", { name: /actions for notes.txt/i }).click();
  await page.getByRole("menuitem", { name: /share/i }).click();
  await page.getByLabel(/emails/i).fill("not-an-email");
  await page.getByRole("button", { name: /share/i }).click();

  await expect(page.getByText(/not-an-email/)).toBeVisible();
});

test("deleting a file removes it", async ({ page }) => {
  await page.getByRole("button", { name: /actions for notes.txt/i }).click();
  await page.getByRole("menuitem", { name: /delete/i }).click();
  await page.getByRole("button", { name: /^delete$/i }).click();

  await expect(page.getByText("notes.txt")).toHaveCount(0);
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `npm run test:e2e tests/e2e/file-actions.spec.ts`
Expected: FAIL, no actions button exists.

- [ ] **Step 3: Add the mutation actions**

Append to `lib/actions/file.actions.ts`:

```ts
export const renameFile = wrapAction(
  async ({ fileId, name }: { fileId: string; name: string }) => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("A file needs a name.");

    const env = appwriteEnv();
    const { tables } = await createSessionClient();

    await tables.updateRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId: fileId,
      data: { name: trimmed, extension: getExtension(trimmed) },
    });

    revalidatePath("/", "layout");
    return null;
  }
);

export const updateFileUsers = wrapAction(
  async ({ fileId, emails }: { fileId: string; emails: string[] }) => {
    const env = appwriteEnv();
    const { tables } = await createSessionClient();

    await tables.updateRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId: fileId,
      data: { users: emails },
    });

    revalidatePath("/", "layout");
    return null;
  }
);

export const deleteFile = wrapAction(
  async ({ fileId, bucketFileId }: { fileId: string; bucketFileId: string }) => {
    const env = appwriteEnv();
    const { tables, storage } = await createSessionClient();

    await tables.deleteRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId: fileId,
    });

    // Row first, bucket second. If this throws the row is already gone,
    // leaving an orphaned object rather than a card pointing at nothing.
    await storage.deleteFile({
      bucketId: env.bucketId,
      fileId: bucketFileId,
    });

    revalidatePath("/", "layout");
    return null;
  }
);
```

- [ ] **Step 4: Write the actions dropdown**

Create `components/file-actions.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MoreVertical } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  renameFile,
  updateFileUsers,
  deleteFile,
} from "@/lib/actions/file.actions";
import { parseShareEmails } from "@/lib/utils";
import type { SlateFile } from "@/types";

type Mode = "rename" | "share" | "delete" | null;

export function FileActions({ file }: { file: SlateFile }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [name, setName] = useState(file.name);
  const [emails, setEmails] = useState(file.users.join(", "));
  const [pending, setPending] = useState(false);

  function close() {
    setMode(null);
    setPending(false);
  }

  async function run(work: () => Promise<{ ok: boolean; error?: string }>) {
    setPending(true);
    const result = await work();
    setPending(false);
    if (!result.ok) {
      toast.error(result.error ?? "Something went wrong.");
      return;
    }
    close();
    router.refresh();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${file.name}`}
          >
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="bg-surface border-border">
          <DropdownMenuItem onSelect={() => setMode("rename")}>
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setMode("share")}>
            Share
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={file.url} download={file.name}>
              Download
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={file.url} target="_blank" rel="noreferrer">
              Open
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => setMode("delete")}
            className="text-danger"
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={mode !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent className="bg-surface border-border">
          {mode === "rename" && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display">Rename</DialogTitle>
              </DialogHeader>
              <Label htmlFor="new-name">New name</Label>
              <Input
                id="new-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Button
                disabled={pending}
                onClick={() => run(() => renameFile({ fileId: file.id, name }))}
              >
                Save
              </Button>
            </>
          )}

          {mode === "share" && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display">Share</DialogTitle>
              </DialogHeader>
              <Label htmlFor="share-emails">Emails</Label>
              <Input
                id="share-emails"
                value={emails}
                onChange={(e) => setEmails(e.target.value)}
                placeholder="someone@example.com, other@example.com"
              />
              <Button
                disabled={pending}
                onClick={() => {
                  const { valid, invalid } = parseShareEmails(emails);
                  if (invalid.length) {
                    toast.error(`Not valid emails: ${invalid.join(", ")}`);
                    return;
                  }
                  run(() => updateFileUsers({ fileId: file.id, emails: valid }));
                }}
              >
                Share
              </Button>
            </>
          )}

          {mode === "delete" && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display">
                  Delete {file.name}?
                </DialogTitle>
              </DialogHeader>
              <p className="text-muted text-sm">This cannot be undone.</p>
              <Button
                variant="destructive"
                disabled={pending}
                onClick={() =>
                  run(() =>
                    deleteFile({
                      fileId: file.id,
                      bucketFileId: file.bucketFileId,
                    })
                  )
                }
              >
                Delete
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
```

- [ ] **Step 5: Mount the dropdown on the card**

In `components/file-card.tsx`, import `FileActions` and wrap the name row:

```tsx
import { FileActions } from "@/components/file-actions";
```

Replace the name and size block with:

```tsx
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={file.url}
            target="_blank"
            rel="noreferrer"
            data-testid="file-name"
            className="block truncate text-sm font-medium"
          >
            {file.name}
          </Link>
          <p className="text-muted mt-1 text-xs">{formatBytes(file.size)}</p>
        </div>
        <FileActions file={file} />
      </div>
```

- [ ] **Step 6: Run the tests and watch them pass**

Run: `npm run test:e2e tests/e2e/file-actions.spec.ts`
Expected: PASS, 4 tests.

- [ ] **Step 7: Commit**

```bash
git add lib components tests
git commit -m "feat: add rename, share, delete, and download file actions"
```

---

### Task 11: Global search

**Files:**
- Create: `components/search.tsx`
- Modify: `components/header.tsx`
- Test: `tests/e2e/search.spec.ts`

**Interfaces:**
- Consumes: `getFiles` with `searchText`
- Produces: a debounced search input writing `?query=` into the URL, and a results dropdown

- [ ] **Step 1: Write the failing test**

Create `tests/e2e/search.spec.ts`:

```ts
import { test, expect, issueOtp } from "./fixtures";

test.beforeEach(async ({ page, user }) => {
  await page.goto("/sign-in");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByRole("button", { name: /send code/i }).click();
  const secret = await issueOtp(user.userId);
  await page.getByRole("textbox", { name: /code/i }).fill(secret);
  await page.getByRole("button", { name: /verify/i }).click();

  for (const name of ["invoice.txt", "holiday.txt"]) {
    await page.setInputFiles('input[type="file"]', {
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(name),
    });
    await expect(page.getByText(name)).toBeVisible({ timeout: 15_000 });
  }
});

test("searching narrows results to matching names", async ({ page }) => {
  await page.getByRole("searchbox").fill("invoice");

  const results = page.getByTestId("search-result");
  await expect(results).toHaveCount(1, { timeout: 10_000 });
  await expect(results.first()).toContainText("invoice.txt");
});

test("clearing the search closes the results", async ({ page }) => {
  await page.getByRole("searchbox").fill("invoice");
  await expect(page.getByTestId("search-result")).toHaveCount(1, {
    timeout: 10_000,
  });

  await page.getByRole("searchbox").clear();
  await expect(page.getByTestId("search-result")).toHaveCount(0);
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `npm run test:e2e tests/e2e/search.spec.ts`
Expected: FAIL, no searchbox exists.

- [ ] **Step 3: Write the search component**

Create `components/search.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useDebounce } from "use-debounce";
import { Search as SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { getFiles } from "@/lib/actions/file.actions";
import { formatBytes } from "@/lib/utils";
import type { SlateFile } from "@/types";

export function Search() {
  const [term, setTerm] = useState("");
  const [debounced] = useDebounce(term, 300);
  const [results, setResults] = useState<SlateFile[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (!debounced.trim()) {
        setResults([]);
        return;
      }
      const result = await getFiles({ searchText: debounced, limit: 8 });
      // A slow response for an old term must not overwrite a newer one.
      if (!cancelled && result.ok) setResults(result.data);
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  return (
    <div className="relative w-full max-w-sm">
      <SearchIcon className="text-muted absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <Input
        type="search"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Search files"
        className="pl-9"
      />

      {results.length > 0 && (
        <ul className="bg-surface border-border absolute z-40 mt-2 w-full overflow-hidden rounded-lg border">
          {results.map((file) => (
            <li key={file.id} data-testid="search-result">
              <Link
                href={file.url}
                target="_blank"
                rel="noreferrer"
                className="hover:bg-bg flex justify-between gap-3 px-3 py-2 text-sm"
              >
                <span className="truncate">{file.name}</span>
                <span className="text-muted shrink-0 text-xs">
                  {formatBytes(file.size)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Mount search in the header**

In `components/header.tsx`, import `Search` and replace the `<div className="flex-1" />` spacer:

```tsx
import { Search } from "@/components/search";
```

```tsx
      <div className="flex flex-1 justify-center px-4">
        <Search />
      </div>
```

- [ ] **Step 5: Run the tests and watch them pass**

Run: `npm run test:e2e tests/e2e/search.spec.ts`
Expected: PASS, 2 tests.

If search returns nothing, confirm the `name_search` fulltext index from Task 3 exists. `Query.search` requires it.

- [ ] **Step 6: Commit**

```bash
git add components tests
git commit -m "feat: add debounced global search"
```

---

### Task 12: Dashboard with storage summary and chart

**Files:**
- Create: `components/storage-chart.tsx`, `components/type-summary.tsx`
- Modify: `lib/actions/file.actions.ts` (add `getStorageSummary`), `app/(root)/page.tsx`
- Test: `tests/unit/storage.test.ts`, `tests/e2e/dashboard.spec.ts`

**Interfaces:**
- Produces:
  - `summariseFiles(files: SlateFile[]): StorageSummary` as a pure function in `lib/utils.ts`
  - `getStorageSummary(): Promise<Result<StorageSummary>>`

- [ ] **Step 1: Write the failing unit test**

Create `tests/unit/storage.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { summariseFiles } from "@/lib/utils";
import type { SlateFile } from "@/types";

function file(partial: Partial<SlateFile>): SlateFile {
  return {
    id: "1", name: "a.txt", type: "document", extension: "txt", size: 100,
    bucketFileId: "b", accountId: "acc", users: [], ownerName: "", ownerEmail: "",
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    url: "", ...partial,
  };
}

describe("summariseFiles", () => {
  it("totals used bytes across all types", () => {
    const summary = summariseFiles([
      file({ size: 100, type: "document" }),
      file({ size: 250, type: "image" }),
    ]);
    expect(summary.used).toBe(350);
  });

  it("groups size and count by type", () => {
    const summary = summariseFiles([
      file({ size: 100, type: "image" }),
      file({ size: 50, type: "image" }),
    ]);
    expect(summary.byType.image).toEqual({
      size: 150,
      count: 2,
      latestDate: "2026-01-01T00:00:00.000Z",
    });
  });

  it("tracks the most recent upload date per type", () => {
    const summary = summariseFiles([
      file({ type: "video", createdAt: "2026-01-01T00:00:00.000Z" }),
      file({ type: "video", createdAt: "2026-06-01T00:00:00.000Z" }),
    ]);
    expect(summary.byType.video.latestDate).toBe("2026-06-01T00:00:00.000Z");
  });

  it("returns every type even when empty, so the UI never has holes", () => {
    const summary = summariseFiles([]);
    expect(summary.used).toBe(0);
    expect(summary.byType.audio).toEqual({ size: 0, count: 0, latestDate: null });
    expect(Object.keys(summary.byType)).toHaveLength(5);
  });
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `npm test tests/unit/storage.test.ts`
Expected: FAIL, `summariseFiles` is not exported.

- [ ] **Step 3: Write `summariseFiles`**

Append to `lib/utils.ts`:

```ts
import { TOTAL_STORAGE_BYTES } from "@/lib/constants";
import type { SlateFile, StorageSummary } from "@/types";

const ALL_TYPES: FileType[] = ["document", "image", "video", "audio", "other"];

export function summariseFiles(files: SlateFile[]): StorageSummary {
  const byType = Object.fromEntries(
    ALL_TYPES.map((type) => [type, { size: 0, count: 0, latestDate: null }])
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
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npm test tests/unit/storage.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Add the summary action**

Append to `lib/actions/file.actions.ts`:

```ts
export const getStorageSummary = wrapAction(async () => {
  const user = await getCurrentUser();
  if (!user) throw new Error("You are not signed in.");

  const env = appwriteEnv();
  const { tables } = await createSessionClient();

  // Only the owner's files count against their quota, so shared files
  // are deliberately excluded here.
  const rows = await tables.listRows({
    databaseId: env.databaseId,
    tableId: env.filesTableId,
    queries: [Query.equal("accountId", [user.accountId]), Query.limit(5000)],
  });

  // No tokens minted: the summary needs sizes and dates, not URLs.
  return summariseFiles(
    rows.rows.map((row) => rowToSlateFile(row as Record<string, any>, ""))
  );
});
```

Add `summariseFiles` to the utils import at the top of the file.

- [ ] **Step 6: Write the chart**

Create `components/storage-chart.tsx`:

```tsx
"use client";

import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import { formatBytes } from "@/lib/utils";
import type { StorageSummary } from "@/types";

export function StorageChart({ summary }: { summary: StorageSummary }) {
  const free = Math.max(summary.total - summary.used, 0);
  const data = [
    { name: "Used", value: summary.used },
    { name: "Free", value: free },
  ];
  const percent = Math.round((summary.used / summary.total) * 100);

  return (
    <div className="border-border bg-surface relative rounded-xl border p-6">
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              innerRadius="72%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              stroke="none"
            >
              <Cell fill="var(--color-accent)" />
              <Cell fill="var(--color-border)" />
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-3xl">{percent}%</span>
        <span className="text-muted text-xs">
          {formatBytes(summary.used)} of {formatBytes(summary.total)}
        </span>
      </div>
    </div>
  );
}
```

- [ ] **Step 7: Write the per type summary**

Create `components/type-summary.tsx`:

```tsx
import Link from "next/link";
import { formatBytes } from "@/lib/utils";
import type { StorageSummary } from "@/types";

const LINKS: { type: keyof StorageSummary["byType"]; label: string; href: string }[] = [
  { type: "document", label: "Documents", href: "/documents" },
  { type: "image", label: "Images", href: "/images" },
  { type: "video", label: "Video", href: "/media" },
  { type: "audio", label: "Audio", href: "/media" },
  { type: "other", label: "Others", href: "/others" },
];

export function TypeSummary({ summary }: { summary: StorageSummary }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {LINKS.map(({ type, label, href }) => {
        const bucket = summary.byType[type];
        return (
          <Link
            key={label}
            href={href}
            className="border-border bg-surface hover:border-accent/50 rounded-xl border p-5 transition-colors"
          >
            <p className="font-display text-xl">{label}</p>
            <p className="text-muted mt-1 text-sm">
              {formatBytes(bucket.size)}, {bucket.count}{" "}
              {bucket.count === 1 ? "file" : "files"}
            </p>
          </Link>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 8: Write the dashboard page**

Replace `app/(root)/page.tsx`:

```tsx
import { FileGrid } from "@/components/file-grid";
import { StorageChart } from "@/components/storage-chart";
import { TypeSummary } from "@/components/type-summary";
import { getFiles, getStorageSummary } from "@/lib/actions/file.actions";

export default async function DashboardPage() {
  const [summaryResult, recentResult] = await Promise.all([
    getStorageSummary(),
    getFiles({ limit: 8 }),
  ]);

  return (
    <section className="space-y-8">
      <h1 className="font-display text-3xl tracking-tight">Dashboard</h1>

      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        {summaryResult.ok ? (
          <StorageChart summary={summaryResult.data} />
        ) : (
          <p className="text-danger">{summaryResult.error}</p>
        )}
        {summaryResult.ok && <TypeSummary summary={summaryResult.data} />}
      </div>

      <div className="space-y-4">
        <h2 className="font-display text-xl">Recent uploads</h2>
        {recentResult.ok ? (
          <FileGrid files={recentResult.data} />
        ) : (
          <p className="text-danger">{recentResult.error}</p>
        )}
      </div>
    </section>
  );
}
```

- [ ] **Step 9: Write the dashboard E2E test**

Create `tests/e2e/dashboard.spec.ts`:

```ts
import { test, expect, issueOtp } from "./fixtures";

test("the dashboard reflects an uploaded file", async ({ page, user }) => {
  await page.goto("/sign-in");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByRole("button", { name: /send code/i }).click();
  const secret = await issueOtp(user.userId);
  await page.getByRole("textbox", { name: /code/i }).fill(secret);
  await page.getByRole("button", { name: /verify/i }).click();

  await expect(page.getByText(/0 B of 2 GB/)).toBeVisible();

  await page.setInputFiles('input[type="file"]', {
    name: "report.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("x".repeat(1024)),
  });

  await expect(page.getByText("report.txt")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/1 KB of 2 GB/)).toBeVisible();
  await expect(page.getByText(/1 file/)).toBeVisible();
});
```

- [ ] **Step 10: Run everything**

Run: `npm test && npm run test:e2e`
Expected: all unit and E2E tests pass.

- [ ] **Step 11: Commit**

```bash
git add lib components app tests
git commit -m "feat: add dashboard with storage chart and per type summary"
```

---

### Task 13: Error boundaries, loading states, and not found

**Files:**
- Create: `app/(root)/error.tsx`, `app/(root)/loading.tsx`, `app/not-found.tsx`, `app/(auth)/error.tsx`
- Test: `tests/e2e/errors.spec.ts`

**Interfaces:**
- Consumes: `EmptyState`
- Produces: nothing importable, these are route conventions

- [ ] **Step 1: Write the failing test**

Create `tests/e2e/errors.spec.ts`:

```ts
import { test, expect } from "./fixtures";

test("an unknown file type route shows the not found page", async ({ page }) => {
  await page.goto("/nonsense-type");
  await expect(page.getByText(/not found|no such page/i)).toBeVisible();
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `npm run test:e2e tests/e2e/errors.spec.ts`
Expected: FAIL, the default Next.js 404 does not contain that copy, or the route redirects to sign in first.

Note: `/nonsense-type` matches `(root)/[type]`, whose layout redirects unauthenticated visitors. The test therefore asserts against the sign in redirect unless signed in. If the redirect fires first, change the test to sign in during `beforeEach` using the same block as `tests/e2e/navigation.spec.ts`.

- [ ] **Step 3: Write the not found page**

Create `app/not-found.tsx`:

```tsx
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="font-display text-6xl tracking-tight">404</p>
      <p className="text-muted">
        No such page. It may have been renamed or deleted.
      </p>
      <Link href="/" className="text-accent underline underline-offset-4">
        Back to your files
      </Link>
    </main>
  );
}
```

- [ ] **Step 4: Write the route error boundaries**

Create `app/(root)/error.tsx`:

```tsx
"use client";

import { Button } from "@/components/ui/button";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-start gap-4 py-20">
      <h2 className="font-display text-2xl">That did not load</h2>
      <p className="text-muted max-w-md text-sm">{error.message}</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
```

Create `app/(auth)/error.tsx` with the same body but centred:

```tsx
"use client";

import { Button } from "@/components/ui/button";

export default function AuthError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <h2 className="font-display text-2xl">Sign in is not working</h2>
      <p className="text-muted max-w-sm text-sm">{error.message}</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
```

- [ ] **Step 5: Write the loading skeleton**

Create `app/(root)/loading.tsx`:

```tsx
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-48" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-52 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Run the tests and watch them pass**

Run: `npm run test:e2e`
Expected: all specs pass.

- [ ] **Step 7: Commit**

```bash
git add app tests
git commit -m "feat: add error boundaries, loading skeletons, and not found page"
```

---

### Task 14: Deploy to Vercel

**Files:**
- Create: `README.md`
- Modify: none

**Interfaces:**
- Consumes: the whole app
- Produces: a live production URL

- [ ] **Step 1: Verify the full suite passes locally**

```bash
npm test && npm run build && npm run test:e2e
```
Expected: all green. Do not deploy on a red suite.

- [ ] **Step 2: Push to GitHub**

```bash
gh repo create store-it --private --source=. --remote=origin --push
```

- [ ] **Step 3: Link and deploy a preview**

```bash
npx vercel link --yes
npx vercel
```

- [ ] **Step 4: Push environment variables to Vercel**

For each of the seven variables, using the values in `.env.local`:

```bash
for key in NEXT_PUBLIC_APPWRITE_ENDPOINT NEXT_PUBLIC_APPWRITE_PROJECT \
  NEXT_PUBLIC_APPWRITE_DATABASE NEXT_PUBLIC_APPWRITE_USERS_TABLE \
  NEXT_PUBLIC_APPWRITE_FILES_TABLE NEXT_PUBLIC_APPWRITE_BUCKET \
  NEXT_APPWRITE_KEY; do
  grep "^$key=" .env.local | cut -d= -f2- | npx vercel env add "$key" production
done
```

- [ ] **Step 5: Register the Vercel domain in Appwrite**

This step is easy to miss and breaks production entirely if skipped. In the Appwrite console: Overview, then Integrations, then Platforms, then Add platform, then Web. Set the hostname to the Vercel production domain (for example `store-it.vercel.app`). Add the preview domain too if preview deployments need to work.

- [ ] **Step 6: Deploy to production**

```bash
npx vercel --prod
```

- [ ] **Step 7: Verify the deployment by hand**

On the production URL: sign up with a real email, receive the OTP, upload a file, rename it, search for it, delete it, and confirm the dashboard total changes. An OTP that never arrives usually means the Appwrite platform hostname in Step 5 is wrong.

- [ ] **Step 8: Write the README**

Create `README.md` covering: what Slate is, the stack, local setup (`npm i`, copy `.env.example` to `.env.local`, `npm run setup`, `npm run dev`), how to run tests, and the Appwrite platform hostname requirement.

- [ ] **Step 9: Commit**

```bash
git add README.md
git commit -m "docs: add README with setup and deployment notes"
git push
```

---

## Self-Review Notes

Fixed during review, recorded because each would have cost real debugging time:

- **`server-only` throws in plain Node.** Playwright fixtures originally imported `createAdminClient` from `lib/appwrite/client.ts`, which would have failed at import. Fixtures now build their own client and only borrow the pure `readEnv`.
- **`onDelete: "cascade"` is not a string.** It is the `RelationMutate` enum, now imported and used correctly in the provisioning script.
- **Test user teardown would have leaked.** The auth user and the `users` row have no relationship between them, so deleting the auth user alone leaves an orphan row whose unique email blocks the next test run. Teardown now deletes the row first.
- **Appended snippets need their imports hoisted.** Called out in Global Constraints rather than repeated per task.

Verified against the installed `node-appwrite@27.1.0` type definitions rather than from memory: `createEmailToken`, `createSession`, `createToken`, `createRow`, `listRows`, `createEnumColumn`, `createRelationshipColumn`, `createFileToken`, `createFile`, `Query.or`, and `Query.contains` all exist with the parameter shapes used above. Positional overloads exist but are deprecated, so every call in this plan uses the object form.

Checked against the spec:

- Every spec feature maps to a task: auth (6), shell (7), upload (8), listing and sort (9), file actions (10), search (11), dashboard (12), error handling (13), deployment (14).
- The spec's file token decision is implemented in Task 8's `mintUrl` and consumed in Task 9's `getFiles`. No `url` column is ever created in Task 3, matching the spec.
- The spec's "no unit tests against a mocked Appwrite SDK" rule holds: Tasks 2 and 12 unit test pure functions only, and every action is covered by Playwright.
- `getStorageSummary` deliberately excludes shared files from the quota, which the spec did not state either way. Noted here as the explicit choice: your quota counts what you own.

Known gaps carried forward from the spec, all intentional: no folders, no drag to move, no previews beyond images, no versioning, no trash.
