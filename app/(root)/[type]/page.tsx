import { notFound } from "next/navigation";
import { FileGrid } from "@/components/file-grid";
import { SortSelect } from "@/components/sort-select";
import { getFiles } from "@/lib/actions/file.actions";
import { typeSlugToFileTypes, parseSort, truncationNotice } from "@/lib/utils";

// Passed explicitly so this route always carries a real Query.limit
// instead of silently trusting Appwrite's default page size (25):
// verified live that a caller with 30 rows got back exactly 25 with no
// indicator anything was missing. Pagination itself is out of scope here
// (no other task owns it); this is a flat, generous ceiling paired with
// an honest notice under the grid via truncationNotice when a real
// listing exceeds it.
const LISTING_LIMIT = 100;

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

  const result = await getFiles({
    types,
    sort: parseSort(sort),
    limit: LISTING_LIMIT,
  });
  const notice = result.ok
    ? truncationNotice(result.data.files.length, result.data.total)
    : null;

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-3xl tracking-tight capitalize">
          {type}
        </h1>
        <SortSelect />
      </div>

      {result.ok ? (
        <>
          <FileGrid files={result.data.files} />
          {notice && <p className="text-muted text-sm">{notice}</p>}
        </>
      ) : (
        <p className="text-danger">{result.error}</p>
      )}
    </section>
  );
}
