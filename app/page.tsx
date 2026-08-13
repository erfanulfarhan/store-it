import { SLATE } from "@/lib/constants";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg px-6 text-center text-fg">
      <h1 className="font-display text-4xl font-semibold">{SLATE.name}</h1>
      <p className="max-w-md font-ui text-muted">{SLATE.tagline}</p>
      <div className="rounded-card border border-border bg-surface px-4 py-2 font-ui text-sm text-muted">
        Scaffold ready.
      </div>
    </main>
  );
}
