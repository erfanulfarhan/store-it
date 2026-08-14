"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { SORT_KEYS } from "@/types";
import { parseSort } from "@/lib/utils";

const LABELS: Record<(typeof SORT_KEYS)[number], string> = {
  "createdAt-desc": "Newest first",
  "createdAt-asc": "Oldest first",
  "name-asc": "Name A to Z",
  "name-desc": "Name Z to A",
  "size-desc": "Largest first",
  "size-asc": "Smallest first",
};

export function SortSelect() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  return (
    <select
      aria-label="Sort"
      value={parseSort(params.get("sort"))}
      onChange={(event) => {
        const next = new URLSearchParams(params);
        next.set("sort", event.target.value);
        router.push(`${pathname}?${next}`);
      }}
      className="border-border bg-surface rounded-lg border px-3 py-2 text-sm"
    >
      {SORT_KEYS.map((key) => (
        <option key={key} value={key}>
          {LABELS[key]}
        </option>
      ))}
    </select>
  );
}
