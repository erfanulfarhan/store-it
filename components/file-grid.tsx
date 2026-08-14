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
