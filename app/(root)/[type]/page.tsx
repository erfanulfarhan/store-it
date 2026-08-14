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
