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
      const message =
        error instanceof Error ? error.message : "Something went wrong.";
      console.error("[action]", message);
      return err(message);
    }
  };
}
