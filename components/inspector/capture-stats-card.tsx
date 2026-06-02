import { formatMilliseconds, formatOverviewBytes } from "@/lib/display-formatting";

export function CaptureStatsCard({
  groupBy,
  totals,
  groups,
}: {
  groupBy: "status" | "host" | "mime";
  totals: { count: number; totalBytes: number; avgTimeMs: number };
  groups: { label: string; count: number; totalBytes: number; avgTimeMs: number }[];
}) {
  return (
    <div className="space-y-3 mt-2 border rounded-lg p-3 bg-card text-card-foreground">
      <div className="border-b pb-1.5 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-primary">Capture Statistics</span>
        <span className="text-[10px] text-muted-foreground italic">grouped by {groupBy}</span>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center text-xs bg-secondary/40 rounded p-2 font-mono">
        <div>
          <div className="text-[10px] text-muted-foreground font-sans font-medium uppercase">Total Requests</div>
          <div className="font-bold text-foreground mt-0.5">{totals.count}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground font-sans font-medium uppercase">Total Size</div>
          <div className="font-bold text-foreground mt-0.5">{formatOverviewBytes(totals.totalBytes)}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground font-sans font-medium uppercase">Avg Time</div>
          <div className="font-bold text-foreground mt-0.5">{formatMilliseconds(totals.avgTimeMs)}</div>
        </div>
      </div>

      <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
        {groups.map((g) => (
          <div
            key={g.label}
            className="flex items-center justify-between text-xs py-1 border-b border-border/40 last:border-0 gap-3"
          >
            <span className="font-mono truncate text-foreground flex-1" title={g.label}>
              {g.label || "(empty)"}
            </span>
            <div className="flex items-center gap-2 text-muted-foreground shrink-0 font-mono text-[10px]">
              <span className="font-semibold text-foreground">{g.count} reqs</span>
              <span>·</span>
              <span>{formatOverviewBytes(g.totalBytes)}</span>
              <span>·</span>
              <span>{formatMilliseconds(g.avgTimeMs)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
