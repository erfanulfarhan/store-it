import { unstable_rethrow } from "next/navigation";

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function err(message: string): Result<never> {
  return { ok: false, error: message };
}

/**
 * Wraps a Server Action body so it can never throw across the boundary.
 * Appwrite errors carry useful messages, so we surface them rather than
 * replacing them with a generic string.
 */
export function wrapAction<A extends unknown[], T>(
  fn: (...args: A) => Promise<T>
): (...args: A) => Promise<Result<T>> {
  return async (...args: A) => {
    try {
      return ok(await fn(...args));
    } catch (error) {
      // redirect(), notFound(), and a handful of other Next.js internal
      // control-flow signals all work by throwing. They are not action
      // failures, they are the framework interrupting rendering on
      // purpose, and must propagate instead of being reported to the
      // caller as ok:false. unstable_rethrow is Next's own public helper
      // for exactly this ("wrapping an API that uses errors to interrupt
      // control flow"); it covers redirect() and notFound() (via
      // isNextRouterError) plus dynamic-rendering bailout signals in one
      // call, so it is used here instead of a narrower digest-prefix
      // check for just NEXT_REDIRECT.
      unstable_rethrow(error);

      const message =
        error instanceof Error ? error.message : "Something went wrong.";
      console.error("[action]", message);
      return err(message);
    }
  };
}
