# Slate

A personal file store. Sign in with an emailed one time code, upload files, and
get them back organised by type with a storage summary on the dashboard. Files
can be renamed, shared with other Slate users by email, and deleted.

**Live:** https://store-it-psi-three.vercel.app

## What it does

- Passwordless sign in. A six digit code by email, no passwords stored anywhere.
- Drag and drop upload, with each file in a batch tracking its own progress so
  one failure cannot abort the rest.
- Browse by type: documents, images, media, others. Sorting is driven by the URL,
  so a sorted view is linkable and survives a reload.
- Rename, share by email, download, delete.
- Debounced global search across your own files.
- Dashboard with a storage usage chart and per type totals.
- Dark, flat interface built around a single accent colour.

## Stack

Next.js 16 with the App Router, React 19 and TypeScript. Tailwind CSS 4 with
shadcn/ui on Base UI. Appwrite Cloud for auth, database and file storage.
Recharts for the dashboard. Vitest and Playwright for tests.

Data access is entirely through Server Actions. There are no client side API
routes, and the Appwrite SDK is confined to a single module.

## Design notes

A few decisions worth recording, because they were not obvious.

**Download links are minted per request and never stored.** Each one is a short
lived signed URL created for the request that needs it. A leaked link stops
working instead of living forever, and no URL in the database can go stale.

**The server is the authorization boundary, not the database.** Appwrite allows
open self signup against a project id, and that id necessarily ships to the
browser, so any grant to "signed in users" is effectively a grant to anyone.
Reads therefore run server side behind a filter scoped to the caller. Writes are
enforced by per row ownership, so another signed in user is rejected before any
application code runs.

**A route level loading state can break HTTP status codes.** A `loading.tsx`
spanning a segment that calls `notFound()` commits the response before the 404
fires, so pages render correctly while returning 200. Splitting the dashboard
into its own route group fixes it.

## Status

A personal project, built and deployed. Not intended as a template or a starting
point for other projects, and not accepting contributions.
