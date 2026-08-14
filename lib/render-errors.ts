/**
 * Copy and logging for a Result that came back not-ok on a render path.
 *
 * Next's production error redaction only covers errors that are THROWN:
 * it replaces the message with a generic one and hands the visitor a
 * digest. A page that renders {result.error} is not throwing anything, so
 * none of that applies and whatever string the failure carried goes
 * straight into the server-rendered HTML. For an Appwrite rejection that
 * string is Appwrite's own message, which can name the database, the
 * table, a column, a query or an internal limit. None of that belongs in
 * a page a stranger can read, and none of it means anything to the person
 * reading it either.
 *
 * So the DOM gets fixed, friendly copy and the real detail goes to the
 * server console, where the operator can actually use it.
 */
export const LOAD_FAILED_MESSAGE =
  "Something went wrong loading this. Refresh to try again.";

export function logRenderFailure(where: string, detail: string): void {
  console.error(`[${where}] render failed`, detail);
}
