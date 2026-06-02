import type { ResourceRef } from "@/lib/types";

function formatPrimaryValue(val: unknown): string {
  if (val === null || val === undefined) return "null";
  if (Array.isArray(val)) {
    return `[Array of ${val.length} item${val.length === 1 ? "" : "s"}]`;
  }
  if (typeof val === "object") {
    const keys = Object.keys(val);
    return `[Object with ${keys.length} key${keys.length === 1 ? "" : "s"}]`;
  }
  return String(val);
}

export function ResourceDetailCard({
  resourceRef,
  primary,
  related,
}: {
  resourceRef: ResourceRef;
  primary: Record<string, unknown>;
  related: unknown[];
}) {
  return (
    <div className="space-y-3 mt-2 border rounded-lg p-3 bg-card text-card-foreground">
      <div className="flex items-center justify-between border-b pb-1.5">
        <span className="text-xs font-bold uppercase tracking-wider text-primary">{resourceRef.kind} Detail</span>
        <span className="text-[10px] font-mono text-muted-foreground truncate max-w-[60%]">{resourceRef.id}</span>
      </div>

      <div className="space-y-1">
        {Object.entries(primary).map(([key, val]) => {
          if (key === "id" || key === "captureId") return null;
          return (
            <div key={key} className="flex items-start gap-2 text-xs leading-normal">
              <span className="font-semibold text-muted-foreground w-28 shrink-0 select-none truncate">{key}:</span>
              <span className="font-mono break-all text-foreground">{formatPrimaryValue(val)}</span>
            </div>
          );
        })}
      </div>

      {related.length > 0 && (
        <div className="pt-1.5 border-t flex items-center justify-between text-[10px] text-muted-foreground">
          <span>Related evidence items:</span>
          <span className="font-mono font-semibold bg-secondary px-1.5 py-0.5 rounded">
            {related.length} item{related.length === 1 ? "" : "s"}
          </span>
        </div>
      )}
    </div>
  );
}
