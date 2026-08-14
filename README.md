# Slate

Slate is a personal file store. You sign in with an emailed one time code,
upload files, and get them back organised by type with a storage summary
on the dashboard. Files can be renamed, shared with other Slate users by
email, and deleted. Nothing is public: every download link is a short
lived signed URL minted on the server for the request that needs it.

## Stack

- Next.js 16 (App Router, Server Components, Server Actions only, no
  client-side API routes for data)
- React 19 and TypeScript
- Tailwind CSS 4 with shadcn/ui components (Base UI, not Radix)
- Appwrite Cloud for auth, the database and file storage
- Recharts for the dashboard chart
- Vitest for unit tests, Playwright for end to end tests

## How authorization works

Worth knowing before changing anything in `lib/actions/`.

Reads run on the server, on the Appwrite admin client, behind the Server
Action boundary, with a filter that scopes every query to the caller
(`getFiles`, `getStorageSummary`, `getCurrentUser`). The tables grant no
table-level read at all, because the only role a browser session can hold
is "any account on this project", and self-signup against the public
project id is open, so a table-level read grant would have been readable
by any stranger. Those filters are the entire read side of the tenant
boundary and must never be widened.

Writes run on the session client and are enforced by Appwrite itself.
Row security is on for the files table, and each row grants update and
delete to its owner alone, so another signed-in user is rejected before
any application code runs. Do not move those to the admin client.

## Local setup

Requires Node 20.9 or newer and an Appwrite Cloud project.

```bash
npm install
cp .env.example .env.local   # then fill in the values below
npm run setup                # provisions the database, tables and bucket
npm run dev                  # http://localhost:3000
```

`.env.local` needs your Appwrite endpoint, project id and a server API
key. `npm run setup` creates everything else and prints the remaining
values (database, table and bucket ids) for you to paste back in. It is
idempotent: re-running it converges an existing project onto the current
schema and permissions, so run it again after pulling changes that touch
`scripts/setup-appwrite.ts`.

The API key needs permission to manage databases, tables, storage,
users and tokens. It is server only and must never be exposed to the
browser.

## Tests

```bash
npm test          # unit tests (Vitest)
npm run test:e2e  # end to end tests (Playwright)
npm run lint
npm run build
```

The end to end suite drives a real browser against a real Appwrite
project, using the same `.env.local`. It creates and deletes its own test
users and files as it runs, so it needs a project you are happy to write
to. Playwright starts the dev server itself if one is not already
running.

## Deploying

Set the same environment variables in your hosting provider, with
`NEXT_APPWRITE_KEY` marked secret.

One step is easy to miss: **Appwrite only accepts requests from
hostnames registered as a Web Platform on the project.** In the Appwrite
console, open your project, go to Overview, then Integrations, then
Platforms, and add a Web platform for your production hostname (for
example `slate.vercel.app`). Without it, Appwrite rejects requests from
the deployed app and sign in fails with a CORS or unauthorized error even
though the environment variables are correct. `localhost` needs the same
treatment for local development.
