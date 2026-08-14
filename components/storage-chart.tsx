"use client";

import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import { formatBytes } from "@/lib/utils";
import type { StorageSummary } from "@/types";

export function StorageChart({ summary }: { summary: StorageSummary }) {
  const free = Math.max(summary.total - summary.used, 0);
  const data = [
    { name: "Used", value: summary.used },
    { name: "Free", value: free },
  ];
  const percent =
    summary.total > 0 ? Math.round((summary.used / summary.total) * 100) : 0;

  return (
    <div className="border-border bg-surface relative rounded-xl border p-6">
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              innerRadius="72%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              stroke="none"
            >
              <Cell fill="var(--color-accent)" />
              <Cell fill="var(--color-border)" />
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-3xl">{percent}%</span>
        <span className="text-muted text-xs">
          {formatBytes(summary.used)} of {formatBytes(summary.total)}
        </span>
      </div>
    </div>
  );
}
