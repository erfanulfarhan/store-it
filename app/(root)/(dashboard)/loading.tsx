import { Skeleton } from "@/components/ui/skeleton";

// Matches the grid classes FileGrid actually renders with
// (components/file-grid.tsx) so nothing shifts once real content
// replaces this skeleton.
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
