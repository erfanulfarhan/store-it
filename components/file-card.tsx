import Link from "next/link";
import { formatBytes } from "@/lib/utils";
import { FileActions } from "@/components/file-actions";
import type { SlateFile } from "@/types";

export function FileCard({ file }: { file: SlateFile }) {
  return (
    <article className="border-border bg-surface hover:border-accent/50 group rounded-xl border p-4 transition-colors">
      <div className="bg-bg mb-3 flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg">
        {file.type === "image" && file.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={file.url}
            alt={file.name}
            className="size-full object-cover"
            loading="lazy"
          />
        ) : (
          <span className="text-muted font-display text-2xl uppercase">
            {file.extension || "file"}
          </span>
        )}
      </div>

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {file.url ? (
            <Link
              href={file.url}
              target="_blank"
              rel="noreferrer"
              data-testid="file-name"
              className="block truncate text-sm font-medium"
            >
              {file.name}
            </Link>
          ) : (
            // No usable link to mint (Task 10 review round 1, I1(b)): a
            // plain, non-clickable label rather than a Link with nowhere
            // to go. Still rendered, never hidden: FileActions below
            // still offers Delete to the owner, which is the only way to
            // ever get rid of a row stuck in this state.
            <span
              data-testid="file-name"
              className="text-muted block truncate text-sm font-medium"
              title="This file's link could not be generated."
            >
              {file.name}
            </span>
          )}
          <p className="text-muted mt-1 text-xs">{formatBytes(file.size)}</p>
          {!file.url && (
            <p className="text-danger mt-0.5 text-xs">Link unavailable</p>
          )}
        </div>
        <FileActions file={file} />
      </div>
    </article>
  );
}
