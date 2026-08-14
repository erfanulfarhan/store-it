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
