"use client";

import { Button } from "@/components/ui/button";

// Same reasoning as app/(root)/error.tsx: error.message is redacted to a
// generic string in production, so this leans on the digest as the
// traceable part rather than trying to defeat that redaction.
export default function AuthError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <h2 className="font-display text-2xl">Sign in is not working</h2>
      <p className="text-muted max-w-sm text-sm">{error.message}</p>
      {error.digest && (
        <p className="text-muted text-xs">Reference: {error.digest}</p>
      )}
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
