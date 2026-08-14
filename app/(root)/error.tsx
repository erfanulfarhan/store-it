"use client";

import { Button } from "@/components/ui/button";

// In production Next.js replaces a server-thrown error's message with a
// generic string and attaches a digest instead, precisely so internals
// never leak to a visitor. error.message is shown here because it is
// sometimes a real, useful message in development, but the copy around
// it is written to still make sense when it is not: the digest (when
// present) is the traceable bit, not the message text.
export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-start gap-4 py-20">
      <h2 className="font-display text-2xl">That did not load</h2>
      <p className="text-muted max-w-md text-sm">{error.message}</p>
      {error.digest && (
        <p className="text-muted text-xs">Reference: {error.digest}</p>
      )}
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
