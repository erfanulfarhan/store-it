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
