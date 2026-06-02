import type { PublishedFinding, ResourceRef } from "@/lib/types";

type FindingsOutput = { type?: string; items: PublishedFinding[] };

export type ResourceRefItem = {
  ref: ResourceRef;
  label: string;
  sublabel?: string;
  request?: {
    id: string;
    method: string;
    url: string;
    host: string;
    status: number;
    mimeType: string;
    size?: number;
    sizeLabel?: string;
    timeMs?: number;
    timeLabel?: string;
    waitMs?: number;
    receiveMs?: number;
  };
};

export function isSupportedResourceRef(value: unknown): value is ResourceRef {
  if (!value || typeof value !== "object") return false;
  const ref = value as Partial<ResourceRef>;
  return (
    typeof ref.captureId === "string" &&
    typeof ref.id === "string" &&
    ((ref.table === "requests" && ref.kind === "request") || (ref.table === "cookies" && ref.kind === "cookie"))
  );
}

export function isFindingsOutput(value: unknown): value is FindingsOutput {
  if (!value || typeof value !== "object") return false;
  const output = value as { items?: unknown };
  return Array.isArray(output.items);
}

export function getFindingsFromPart(part: unknown): PublishedFinding[] {
  if (!part || typeof part !== "object") return [];

  const record = part as { type?: unknown; state?: unknown; data?: unknown; output?: unknown };
  if (typeof record.type !== "string") return [];

  if (record.type === "data-findings" && isFindingsOutput(record.data)) {
    return record.data.items;
  }

  if (
    (record.type === "tool-curateFocusItems" || record.type === "tool-publishFindings") &&
    (record.state === "output-available" || record.state === "result") &&
    isFindingsOutput(record.output)
  ) {
    return record.output.items;
  }

  return [];
}

export function isFindingsPart(part: unknown): boolean {
  if (!part || typeof part !== "object") return false;

  const record = part as { type?: unknown; state?: unknown; data?: unknown; output?: unknown };
  if (typeof record.type !== "string") return false;

  if (record.type === "data-findings" && isFindingsOutput(record.data)) return true;

  return (
    (record.type === "tool-curateFocusItems" || record.type === "tool-publishFindings") &&
    (record.state === "output-available" || record.state === "result") &&
    isFindingsOutput(record.output)
  );
}

export function getResourceRefKey(ref: ResourceRef): string {
  return `${ref.captureId}:${ref.table}:${ref.kind}:${ref.id}`;
}

export function isSameResourceRef(
  left: ResourceRef | null | undefined,
  right: ResourceRef | null | undefined,
): boolean {
  if (!(left && right)) return false;
  return getResourceRefKey(left) === getResourceRefKey(right);
}

function isResourceRefsOutput(value: unknown): value is { resources: ResourceRefItem[]; category?: string } {
  if (!value || typeof value !== "object") return false;
  const resources = (value as { resources?: unknown }).resources;
  return Array.isArray(resources) && resources.every((resource) => isSupportedResourceRef(resource?.ref));
}

const RESOURCE_REFS_TOOL_TYPES = ["tool-listResources", "tool-searchRequests", "tool-searchCookies"] as const;

export function isResourceRefsToolType(type: unknown): boolean {
  return typeof type === "string" && (RESOURCE_REFS_TOOL_TYPES as readonly string[]).includes(type);
}

export function getResourceToolLoadingLabel(type: string | undefined): string {
  switch (type) {
    case "tool-listResources":
      return "Listing resources...";
    case "tool-searchCookies":
      return "Searching cookies...";
    default:
      return "Searching requests...";
  }
}

export function getResourceRefsFromPart(part: unknown): {
  resources: ResourceRefItem[];
  category?: string;
  title?: string;
  total?: number;
  limit?: number;
  hasMore?: boolean;
} | null {
  if (!part || typeof part !== "object") return null;

  const record = part as { type?: unknown; state?: unknown; data?: unknown; output?: unknown };
  if (typeof record.type !== "string") return null;

  if (record.type.startsWith("data-resource-refs") && isResourceRefsOutput(record.data)) {
    const d = record.data as {
      category?: string;
      title?: string;
      total?: number;
      limit?: number;
      hasMore?: boolean;
    };
    return {
      resources: record.data.resources,
      category: d.category,
      title: d.title,
      total: d.total,
      limit: d.limit,
      hasMore: d.hasMore,
    };
  }

  if (
    isResourceRefsToolType(record.type) &&
    record.state === "output-available" &&
    isResourceRefsOutput(record.output)
  ) {
    const o = record.output as {
      category?: string;
      title?: string;
      total?: number;
      limit?: number;
      hasMore?: boolean;
    };
    return {
      resources: record.output.resources,
      category: o.category,
      title: o.title,
      total: o.total,
      limit: o.limit,
      hasMore: o.hasMore,
    };
  }

  return null;
}

export function getResourceDetailFromPart(part: unknown): {
  ref: ResourceRef;
  primary: Record<string, unknown>;
  related: unknown[];
} | null {
  if (!part || typeof part !== "object") return null;

  const record = part as { type?: unknown; state?: unknown; data?: unknown; output?: unknown };
  if (typeof record.type !== "string") return null;

  if (record.type.startsWith("data-resource-detail") && record.data && typeof record.data === "object") {
    const d = record.data as { ref?: ResourceRef; primary?: Record<string, unknown>; related?: unknown[] };
    if (d.ref && d.primary) {
      return {
        ref: d.ref,
        primary: d.primary,
        related: d.related || [],
      };
    }
  }

  if (
    record.type === "tool-inspectResource" &&
    record.state === "output-available" &&
    record.output &&
    typeof record.output === "object"
  ) {
    const o = record.output as { ref?: ResourceRef; primary?: Record<string, unknown>; related?: unknown[] };
    if (o.ref && o.primary) {
      return {
        ref: o.ref,
        primary: o.primary,
        related: o.related || [],
      };
    }
  }

  return null;
}

export function getCaptureStatsFromPart(part: unknown): {
  groupBy: "status" | "host" | "mime";
  totals: { count: number; totalBytes: number; avgTimeMs: number };
  groups: { label: string; count: number; totalBytes: number; avgTimeMs: number }[];
} | null {
  if (!part || typeof part !== "object") return null;

  const record = part as { type?: unknown; state?: unknown; data?: unknown; output?: unknown };
  if (typeof record.type !== "string") return null;

  if (record.type.startsWith("data-capture-stats") && record.data && typeof record.data === "object") {
    const d = record.data as {
      groupBy?: "status" | "host" | "mime";
      totals?: { count: number; totalBytes: number; avgTimeMs: number };
      groups?: { label: string; count: number; totalBytes: number; avgTimeMs: number }[];
    };
    if (d.groupBy && d.totals && d.groups) {
      return {
        groupBy: d.groupBy,
        totals: d.totals,
        groups: d.groups,
      };
    }
  }

  if (
    record.type === "tool-captureStats" &&
    record.state === "output-available" &&
    record.output &&
    typeof record.output === "object"
  ) {
    const o = record.output as {
      groupBy?: "status" | "host" | "mime";
      totals?: { count: number; totalBytes: number; avgTimeMs: number };
      groups?: { label: string; count: number; totalBytes: number; avgTimeMs: number }[];
    };
    if (o.groupBy && o.totals && o.groups) {
      return {
        groupBy: o.groupBy,
        totals: o.totals,
        groups: o.groups,
      };
    }
  }

  return null;
}
