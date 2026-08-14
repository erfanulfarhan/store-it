import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="font-display text-6xl tracking-tight">404</p>
      <p className="text-muted">
        No such page. It may have been renamed or deleted.
      </p>
      <Link href="/" className="text-accent underline underline-offset-4">
        Back to your files
      </Link>
    </main>
  );
}
