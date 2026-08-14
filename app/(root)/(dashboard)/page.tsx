import { FileGrid } from "@/components/file-grid";
import { StorageChart } from "@/components/storage-chart";
import { TypeSummary } from "@/components/type-summary";
import { getFiles, getStorageSummary } from "@/lib/actions/file.actions";
import { truncationNotice } from "@/lib/utils";
import { LOAD_FAILED_MESSAGE, logRenderFailure } from "@/lib/render-errors";

// Recent uploads reuses FileGrid (and, transitively, FileCard /
// FileActions) rather than a second card style: those already handle a
// null SlateFile.url with an extension badge, a non-clickable name and a
// "Link unavailable" note, and duplicating that here would be a second
// place for that behaviour to drift out of sync.
const RECENT_LIMIT = 8;

export default async function DashboardPage() {
  const [summaryResult, recentResult] = await Promise.all([
    getStorageSummary(),
    getFiles({ limit: RECENT_LIMIT }),
  ]);

  // Logged server-side, never rendered: see lib/render-errors.ts for why
  // {result.error} in the DOM is not covered by Next's error redaction.
  if (!summaryResult.ok) logRenderFailure("DashboardPage summary", summaryResult.error);
  if (!recentResult.ok) logRenderFailure("DashboardPage recent", recentResult.error);

  // Same pairing getFiles/[type]/page.tsx uses: `shown` and `total` are
  // rows.total from getStorageSummary's own Query.limit(5000) ceiling,
  // not StorageSummary.total (the account's storage quota). Null on any
  // real account today, since 5000 rows is far beyond what this app
  // expects, but no longer a silent under-report if that ever changes.
  const summaryNotice = summaryResult.ok
    ? truncationNotice(summaryResult.data.shown, summaryResult.data.total)
    : null;

  return (
    <section className="space-y-8">
      <h1 className="font-display text-3xl tracking-tight">Dashboard</h1>

      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        {summaryResult.ok ? (
          <StorageChart summary={summaryResult.data.summary} />
        ) : (
          <p className="text-danger">{LOAD_FAILED_MESSAGE}</p>
        )}
        {summaryResult.ok && <TypeSummary summary={summaryResult.data.summary} />}
      </div>
      {summaryNotice && <p className="text-muted text-sm">{summaryNotice}</p>}

      <div className="space-y-4">
        <h2 className="font-display text-xl">Recent uploads</h2>
        {recentResult.ok ? (
          <FileGrid files={recentResult.data.files} />
        ) : (
          <p className="text-danger">{LOAD_FAILED_MESSAGE}</p>
        )}
      </div>
    </section>
  );
}
