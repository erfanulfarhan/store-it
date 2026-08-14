import Link from "next/link";
import { formatBytes } from "@/lib/utils";
import { FileActions } from "@/components/file-actions";
import type { SlateFile } from "@/types";

export function FileCard({ file }: { file: SlateFile }) {
  return (
    <article className="border-border bg-surface hover:border-accent/50 group rounded-xl border p-4 transition-colors">
      <div className="bg-bg mb-3 flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg">
        {file.type === "image" ? (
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
          <Link
            href={file.url}
            target="_blank"
            rel="noreferrer"
            data-testid="file-name"
            className="block truncate text-sm font-medium"
          >
            {file.name}
          </Link>
          <p className="text-muted mt-1 text-xs">{formatBytes(file.size)}</p>
        </div>
        <FileActions file={file} />
      </div>
    </article>
  );
}
