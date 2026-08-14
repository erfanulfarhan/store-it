"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDebounce } from "use-debounce";
import { Search as SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { getFiles } from "@/lib/actions/file.actions";
import { formatBytes } from "@/lib/utils";
import type { SlateFile } from "@/types";

export function Search() {
  const pathname = usePathname();
  const [term, setTerm] = useState("");
  const [debounced] = useDebounce(term, 300);
  const [results, setResults] = useState<SlateFile[]>([]);
  const [open, setOpen] = useState(false);

  // This lives in Header, which lives in app/(root)/layout.tsx, so it is
  // never remounted by a route change: without this, the open panel and
  // its results survive every navigation, sitting at z-40 on top of the
  // file grid of whatever page the visitor moved to. It could not close
  // itself either, since clicking a result opens a new tab, leaving the
  // dropdown up with no obvious way to dismiss it but finding the input
  // and clearing it by hand. The term is reset alongside the results so
  // the debounced effect does not simply re-run and reopen the panel.
  // Adjusted during render rather than in an effect, per React's own
  // guidance for resetting state when a prop changes, and matching
  // components/file-uploader.tsx, which resets its own header-level
  // state on navigation the same way.
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setTerm("");
    setResults([]);
    setOpen(false);
  }

  // Read by the in-flight request below to tell whether the visitor has
  // navigated since it was issued. The reset above cannot do that on its
  // own: a request that was already in the air when the route changed
  // resolves afterwards and would reopen the panel on the new page.
  // Synced in an effect rather than assigned during render, which React
  // does not allow for refs.
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;
    const issuedOn = pathname;

    async function run() {
      // Whitespace-only input performs no query at all, and clearing the
      // input must close the results immediately rather than wait out
      // the debounce for a query that would return nothing useful anyway.
      if (!debounced.trim()) {
        setResults([]);
        setOpen(false);
        return;
      }
      const result = await getFiles({ searchText: debounced, limit: 8 });
      // A slow response for an old term must not overwrite a newer one:
      // this closure's `cancelled` is only ever flipped by ITS OWN effect
      // cleanup, so a stale run from a previous keystroke can never win.
      // Nor may a response that was already in flight when the visitor
      // navigated reopen the panel on the page they landed on.
      if (!cancelled && pathnameRef.current === issuedOn && result.ok) {
        setResults(result.data.files);
        setOpen(true);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
    // pathname is read through pathnameRef, never as a dependency:
    // re-running this effect on navigation would re-issue the search for
    // a term the reset above has already cleared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  return (
    <div className="relative w-full max-w-sm">
      <SearchIcon className="text-muted absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <Input
        type="search"
        role="searchbox"
        value={term}
        onChange={(e) => {
          const value = e.target.value;
          setTerm(value);
          // Clearing the input closes the results right away, without
          // waiting on the debounce or a round trip that hasn't run yet.
          if (!value.trim()) setOpen(false);
        }}
        placeholder="Search files"
        className="pl-9"
      />

      {open && results.length > 0 && (
        <ul className="bg-surface border-border absolute z-40 mt-2 w-full overflow-hidden rounded-lg border">
          {results.map((file) => (
            <li key={file.id} data-testid="search-result">
              {file.url ? (
                <Link
                  href={file.url}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:bg-bg flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  <span className="truncate">{file.name}</span>
                  <span className="text-muted shrink-0 text-xs">
                    {formatBytes(file.size)}
                  </span>
                </Link>
              ) : (
                // No usable link to mint (same state file-card.tsx and
                // file-actions.tsx already handle): a non-clickable name,
                // the extension as a badge, and a "Link unavailable" note,
                // rather than a Link rendered with nowhere to go.
                <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <span
                      className="text-muted block truncate font-medium"
                      title="This file's link could not be generated."
                    >
                      {file.name}
                    </span>
                    <p className="text-danger mt-0.5 text-xs">
                      Link unavailable
                    </p>
                  </div>
                  <span className="text-muted border-border shrink-0 rounded border px-1.5 py-0.5 text-xs uppercase">
                    {file.extension || "file"}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
