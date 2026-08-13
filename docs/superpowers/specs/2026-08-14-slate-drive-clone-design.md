# Slate: Google Drive Clone

**Date:** 2026-08-14
**Status:** Approved, ready for implementation planning

## Purpose

A working, deployed file storage web app: upload files, browse them by type, rename, share, delete, download, search, sort, and see storage usage on a dashboard.

Feature scope follows the JavaScript Mastery tutorial "Build and Deploy a Full Stack Google Drive Clone with Next.js 15" (video id `lie0cr3wESQ`, reference repo `adrianhajdin/storage_management_solution`). The visual design deliberately does not follow it.

The goal is a finished app built end to end, not a learning exercise. Success means: deployed on Vercel, a real user can sign up and manage real files, and the app does not read as a tutorial clone.

## Stack

| Concern | Choice |
|---|---|
| Framework | Next.js 15, App Router, Server Actions |
| UI runtime | React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS |
| Components | shadcn/ui on Radix primitives |
| Backend | Appwrite Cloud (Auth, Databases, Storage) |
| SDK | `node-appwrite` (server only) |
| Forms | react-hook-form + zod |
| Upload | react-dropzone |
| Charts | Recharts |
| Toasts | sonner |
| Unit tests | Vitest |
| E2E tests | Playwright |
| Hosting | Vercel |

**Project location:** `~/Desktop/store-it`, its own git repository, unrelated to the cineplex-bot project.

**Appwrite project (provided):**
- Endpoint: `https://sgp.cloud.appwrite.io/v1`
- Project ID: `6a7e376d001c6946de06`
- API key secret: supplied, stored only in gitignored `.env.local`

Database, collection and bucket IDs do not exist yet. `scripts/setup-appwrite.ts` creates them and their values are filled into `.env.local` afterwards.

## Architecture

Three layers with one job each. The boundary that matters: `node-appwrite` is imported in exactly two places. If a component ever needs to import it, the boundary has been broken.

### 1. Appwrite client factory (`lib/appwrite/`)

The only code that constructs SDK clients. Two factories:

- `createSessionClient()` reads the session token from the httpOnly cookie and acts as the logged in user. Used for all normal reads and writes.
- `createAdminClient()` uses the secret API key. Used only for account creation and OTP verification, where no session exists yet.

Both return a narrow object exposing only the services needed (`account`, `databases`, `storage`), so callers cannot reach for arbitrary SDK surface.

### 2. Server Actions (`lib/actions/`)

The app's entire API surface. Two modules:

**`user.actions.ts`**
- `createAccount(fullName, email)` creates the Appwrite auth user plus the `users` document, sends the OTP
- `signIn(email)` sends an OTP to an existing account
- `verifyOtp(accountId, otp)` exchanges the OTP for a session, sets the httpOnly cookie
- `getCurrentUser()` returns the logged in user document or null
- `signOut()` deletes the session and clears the cookie

**`file.actions.ts`**
- `uploadFile(file, ownerId, accountId)` writes to the bucket, then creates the `files` document
- `getFiles({ types, searchText, sort, limit })` returns files owned by or shared with the current user
- `renameFile(fileId, name, extension)`
- `updateFileUsers(fileId, emails)` for sharing
- `deleteFile(fileId, bucketFileId)` removes both the document and the bucket object
- `getTotalSpaceUsed()` aggregates sizes per type for the dashboard

Every action takes plain arguments and returns plain serializable data. No SDK objects cross the boundary.

### 3. UI (`app/`, `components/`)

Server Components call actions directly during render. Client Components call actions on submit. No `fetch` calls, no SDK imports, no API routes.

## Data model

One Appwrite database, two collections, one storage bucket.

### `users` collection

One document per account, created at signup.

| Attribute | Type | Notes |
|---|---|---|
| `fullName` | string | |
| `email` | string | indexed, unique |
| `avatar` | string | URL, defaults to a placeholder |
| `accountId` | string | indexed, links to the Appwrite Auth user |

### `files` collection

One document per upload. The bytes live in the bucket; this is metadata plus access control.

| Attribute | Type | Notes |
|---|---|---|
| `name` | string | display name, renameable |
| `type` | enum | `document`, `image`, `video`, `audio`, `other` |
| `extension` | string | |
| `size` | integer | bytes |
| `url` | string | bucket view URL |
| `bucketFileId` | string | needed to delete the underlying object |
| `owner` | relationship | to `users` |
| `accountId` | string | indexed, for owner queries |
| `users` | string[] | emails this file is shared with |

### Storage bucket

- Maximum file size: 50 MB, enforced client side before upload begins and again inside `uploadFile`
- Dashboard measures consumed space against a 2 GB total, matching the Appwrite free tier

### Sharing model

Adding an email to a file's `users` array grants visibility. Listing queries fetch files where `owner == me` OR `users contains my email`. There is no invite flow, no permission tiers, and no revocation beyond removing the email. This is intentionally minimal and matches the reference implementation.

## Routes and features

```
app/
  (auth)/
    sign-in
    sign-up
  (root)/
    layout          sidebar + header + mobile drawer
    page            dashboard
    [type]          documents | images | media | others
```

**Authentication.** Passwordless email OTP. Sign up collects full name and email, sign in collects email only. Both then open the same OTP modal. No passwords exist anywhere in the system.

**Dashboard.** Storage usage chart, per type totals, recent uploads.

**File listing.** A single list component serves all four type routes and search results. Sort by date, name, or size, driven by URL search params so sorted views are linkable and survive a refresh.

**File actions.** Each card carries a dropdown: rename, share, delete, download, open in new tab. A details panel shows size, owner, format, and dates.

**Search.** Debounced global search hitting a Server Action, with a results dropdown.

**Responsive.** Sidebar on desktop, drawer navigation on mobile.

### Explicitly out of scope

Folders and nesting, drag to move, previews beyond images, file versioning, trash and restore. Each is its own project. The reference implementation does not include them either.

## Visual design

Named **Slate**. Editorial dark direction, committed to rather than sampled.

| Token | Value |
|---|---|
| Background | `#0B0B0C` |
| Text | `#F4F1EA` |
| Accent | `#C6F24E` |
| Border | `#26262A` |
| Display face | Bricolage Grotesque, tight tracking |
| UI face | Inter |

Flat tiles with a 1px border and no drop shadows. The accent appears sparingly: primary actions, the storage meter, hover and focus states. Files should read as content on a dark stage rather than as chrome.

Light mode is not a requirement. If added, it must be a deliberate second palette rather than an inverted first one.

The `frontend-design` skill should be consulted during implementation to develop this direction into concrete components. Empty states, upload progress, and the storage meter are the three places where the design earns its keep and deserve real attention.

## Error handling

Server Actions never throw across the boundary. Every action returns a discriminated result:

```ts
type Result<T> = { ok: true; data: T } | { ok: false; error: string }
```

This single convention drives the rest: TypeScript will not narrow to the success case until the caller handles the failure case, so failures cannot be silently dropped. Failures surface as `sonner` toasts carrying a real message.

Specific behaviors:

- Files over 50 MB are rejected before any network activity, with the filename named in the message
- Each file in a multi file drop tracks its own status, so one failure does not abort the batch
- An expired or missing session redirects to sign in rather than rendering an empty dashboard
- Every route segment has an `error.tsx`; the app has a `not-found.tsx`
- Empty states are designed screens, not blank containers

## Testing

Split by where bugs actually occur.

**Vitest, unit.** Pure logic only: extension to file type mapping, byte formatting, sort parameter parsing, storage aggregation for the chart, share email validation, the 50 MB guard.

**Playwright, end to end.** Full flows against a separate Appwrite test project so tests never touch real data: sign up through OTP, upload, rename, share, delete, search, sort.

Server Actions are deliberately **not** unit tested against a mocked Appwrite SDK. Mocked backend tests pass while production breaks, because the mock encodes assumptions rather than behavior. The E2E layer covers those paths against the real service instead.

Implementation follows the test driven development skill: test first, watch it fail, then implement.

## Deployment

Vercel. Environment variables pushed with `vercel env`.

Required variables:

| Variable | Public | Purpose |
|---|---|---|
| `NEXT_PUBLIC_APPWRITE_ENDPOINT` | yes | |
| `NEXT_PUBLIC_APPWRITE_PROJECT` | yes | |
| `NEXT_PUBLIC_APPWRITE_DATABASE` | yes | |
| `NEXT_PUBLIC_APPWRITE_USERS_COLLECTION` | yes | |
| `NEXT_PUBLIC_APPWRITE_FILES_COLLECTION` | yes | |
| `NEXT_PUBLIC_APPWRITE_BUCKET` | yes | |
| `NEXT_APPWRITE_KEY` | **no** | secret API key, server only |

`.env.local` is gitignored and never committed.

**Easy to miss:** the Vercel production domain must be registered as a Web platform in the Appwrite console, or every request from production is rejected on origin.

## Setup automation

Appwrite resource creation (database, both collections with their attributes and indexes, storage bucket) is scripted as a one time Node script using `node-appwrite` and the API key, rather than clicked through the console. This makes the backend reproducible and lets the E2E test project be created identically.

## Known risks

- **Appwrite free tier limits.** 2 GB storage and a 50 MB per file cap are product constraints here, not just config. The dashboard is designed around the 2 GB figure; if the plan changes, that constant moves.
- **React 19 with Next.js 15.** The reference repo pins a React 19 release candidate. Current stable React 19 should be used instead, and any shadcn or Radix peer dependency warnings resolved at scaffold time rather than ignored.
- **OTP in end to end tests.** Playwright cannot read a real inbox. The E2E suite reads the OTP server side through the Appwrite admin client against the dedicated test project. If that proves unworkable, the fallback is to test every flow except signup against a pre seeded session.
