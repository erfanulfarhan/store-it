import { FileGrid } from "@/components/file-grid";
import { StorageChart } from "@/components/storage-chart";
import { TypeSummary } from "@/components/type-summary";
import { getFiles, getStorageSummary } from "@/lib/actions/file.actions";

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

  return (
    <section className="space-y-8">
      <h1 className="font-display text-3xl tracking-tight">Dashboard</h1>

      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        {summaryResult.ok ? (
          <StorageChart summary={summaryResult.data} />
        ) : (
          <p className="text-danger">{summaryResult.error}</p>
        )}
        {summaryResult.ok && <TypeSummary summary={summaryResult.data} />}
      </div>

      <div className="space-y-4">
        <h2 className="font-display text-xl">Recent uploads</h2>
        {recentResult.ok ? (
          <FileGrid files={recentResult.data.files} />
        ) : (
          <p className="text-danger">{recentResult.error}</p>
        )}
      </div>
    </section>
  );
}
