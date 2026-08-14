"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid, FileText, Image, Play, Shapes } from "lucide-react";
import { cn } from "@/lib/utils";
import { SLATE } from "@/lib/constants";

export const NAV_ITEMS = [
  { label: "Dashboard", href: "/", icon: LayoutGrid },
  { label: "Documents", href: "/documents", icon: FileText },
  { label: "Images", href: "/images", icon: Image },
  { label: "Media", href: "/media", icon: Play },
  { label: "Others", href: "/others", icon: Shapes },
] as const;

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="border-border hidden w-60 shrink-0 border-r p-6 lg:block">
      <Link href="/" className="font-display mb-10 block text-2xl tracking-tight">
        {SLATE.name}
      </Link>

      <nav className="space-y-1">
        {NAV_ITEMS.map(({ label, href, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-accent text-accent-fg"
                  : "text-muted hover:text-fg hover:bg-surface"
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
