import { Skeleton } from "@/components/ui/skeleton";

// Mirrors page.tsx's actual structure and class names section for section
// (h1, then the lg:grid-cols-[18rem_1fr] chart+summary row, then the
// "Recent uploads" heading and its grid), not just the final FileGrid,
// so real content doesn't shift the page down when it resolves:
//
// - The h1 placeholder sits where "Dashboard" (font-display text-3xl)
//   renders.
// - The first grid column mirrors StorageChart's own card
//   (border-border bg-surface rounded-xl border p-6, an h-44 chart
//   inside): p-6 (1.5rem each side) plus h-44 (11rem) is 14rem, so the
//   placeholder is a flat h-56 (14rem) block, no separate padding needed
//   since nothing has to render inside it.
// - The second column mirrors TypeSummary's own grid
//   (grid gap-4 sm:grid-cols-2 xl:grid-cols-3) of 5 cards, each
//   border-border bg-surface rounded-xl border p-5 holding a title line
//   and a caption line; a flat h-24 (6rem) block per card is the closest
//   round size that comfortably covers p-5 plus both lines of real text.
// - The "Recent uploads" h2 (font-display text-xl) gets its own
//   placeholder line.
// - The final grid matches FileGrid's real classes exactly
//   (grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4).
//
// Deliberately scoped to the (dashboard) group, not the whole (root)
// segment. loading.tsx makes Next wrap everything below it in the same
// folder tree in a Suspense boundary, and once that boundary's fallback
// has started streaming, the HTTP response's status code is already
// committed to 200: a notFound() thrown later, deeper in the tree, still
// renders the not found page but can no longer flip the actual status
// code. Verified live: with a sibling app/(root)/loading.tsx (covering
// both this page and [type]), GET /__proto__ rendered the not found page
// but reported 200, not 404, in both `next dev` and a production
// `next build && next start`. Moving this page (and its loading.tsx)
// into their own (dashboard) group keeps that Suspense boundary off
// [type]'s subtree entirely, so [type]'s notFound() still reports a
// real 404. The tradeoff is that [type] routes have no loading skeleton
// of their own; that is judged to matter less than a route silently
// answering "page not found" with a 200 status.
export default function Loading() {
  return (
    <section className="space-y-8">
      <Skeleton className="h-9 w-40" />

      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <Skeleton className="h-56 rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <Skeleton className="h-7 w-36" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-52 rounded-xl" />
          ))}
        </div>
      </div>
    </section>
  );
}
