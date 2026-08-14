import Link from "next/link";
import { formatBytes } from "@/lib/utils";
import type { StorageSummary } from "@/types";

const LINKS: { type: keyof StorageSummary["byType"]; label: string; href: string }[] = [
  { type: "document", label: "Documents", href: "/documents" },
  { type: "image", label: "Images", href: "/images" },
  { type: "video", label: "Video", href: "/media" },
  { type: "audio", label: "Audio", href: "/media" },
  { type: "other", label: "Others", href: "/others" },
];

export function TypeSummary({ summary }: { summary: StorageSummary }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {LINKS.map(({ type, label, href }) => {
        const bucket = summary.byType[type];
        return (
          <Link
            key={label}
            href={href}
            className="border-border bg-surface hover:border-accent/50 rounded-xl border p-5 transition-colors"
          >
            <p className="font-display text-xl">{label}</p>
            <p className="text-muted mt-1 text-sm">
              {formatBytes(bucket.size)}, {bucket.count}{" "}
              {bucket.count === 1 ? "file" : "files"}
            </p>
          </Link>
        );
      })}
    </div>
  );
}
