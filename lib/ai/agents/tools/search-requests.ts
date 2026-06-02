import { z } from "zod";
import { getDbPath } from "../../../captures/capture-store";
import { CONFIG } from "../../../config";
import { RESOURCE_CATEGORIES } from "../../../constants";
import { formatBytes, formatMilliseconds } from "../../../display-formatting";
import { searchRequests as dbSearchRequests } from "../../../evidence/evidence-db";
import { RESOURCE_KINDS, RESOURCE_TABLES, type ResourceRef } from "../../../types";
import { defineInspectorTool } from "./define-inspector-tool";

type SearchRequestsResult = {
  type: "data-resource-refs";
  category: typeof RESOURCE_CATEGORIES.REQUESTS;
  title: string;
  resources: {
    ref: ResourceRef;
    label: string;
    sublabel?: string;
    request: {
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
  }[];
  total: number;
  limit: number;
  hasMore: boolean;
};

function getSearchRequestsTitle(filters: {
  orderBy?: "status" | "timeMs" | "size" | "host" | "method" | "url";
  order?: "asc" | "desc";
  limit?: number;
}): string {
  if (filters.orderBy === "timeMs" && filters.limit === 1) {
    return filters.order === "asc" ? "Fastest request" : "Slowest request";
  }

  if (filters.orderBy === "size" && filters.limit === 1) {
    return filters.order === "asc" ? "Smallest request" : "Largest request";
  }

  if (filters.orderBy === "timeMs") {
    return filters.order === "asc" ? "Requests by fastest time" : "Requests by slowest time";
  }

  if (filters.orderBy === "size") {
    return filters.order === "asc" ? "Requests by smallest size" : "Requests by largest size";
  }

  if (filters.orderBy) {
    return `Requests sorted by ${filters.orderBy}`;
  }

  return "Matching requests";
}

export const searchRequests = defineInspectorTool({
  name: "searchRequests",
  description:
    "Filter and search captured requests using specific criteria, returning clickable request refs with URL, timing, status, and size details.",
  inputSchema: z.object({
    host: z.string().optional(),
    urlContains: z.string().optional(),
    method: z.string().optional(),
    statusMin: z.number().optional(),
    statusMax: z.number().optional(),
    mimeContains: z.string().optional(),
    slowerThanMs: z.number().optional(),
    largerThanBytes: z.number().optional(),
    hasCookies: z.boolean().optional(),
    orderBy: z.enum(["status", "timeMs", "size", "host", "method", "url"]).optional(),
    order: z.enum(["asc", "desc"]).optional(),
    limit: z.number().min(1).max(CONFIG.MAX_TERMS_LIMIT).optional(),
  }),
  logOutput: (result: SearchRequestsResult, filters) => ({
    filterKeys: Object.keys(filters),
    resourceCount: result.resources.length,
    total: result.total,
  }),
  execute: async (filters, context) => {
    const captureId = context.captureId;
    const limit = Math.min(filters.limit ?? CONFIG.INLINE_RESOURCE_REF_LIMIT, CONFIG.INLINE_RESOURCE_REF_LIMIT);
    const dbPath = getDbPath(captureId);
    const { total, items, hasMore } = dbSearchRequests(dbPath, filters, limit);

    const resources: {
      ref: ResourceRef;
      label: string;
      sublabel?: string;
      request: {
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
    }[] = [];
    for (const r of items) {
      resources.push({
        ref: { captureId, table: RESOURCE_TABLES.REQUESTS, kind: RESOURCE_KINDS.REQUEST, id: r.id },
        label: `${r.method} ${r.url || r.host}`,
        sublabel: [
          `req_${r.id}`,
          typeof r.timeMs === "number" ? formatMilliseconds(r.timeMs) : undefined,
          String(r.status),
          r.mimeType,
        ]
          .filter(Boolean)
          .join(" · "),
        request: {
          id: `req_${r.id}`,
          method: r.method,
          url: r.url,
          host: r.host,
          status: r.status,
          mimeType: r.mimeType,
          size: r.size,
          sizeLabel: typeof r.size === "number" ? formatBytes(r.size) : undefined,
          timeMs: r.timeMs,
          timeLabel: typeof r.timeMs === "number" ? formatMilliseconds(r.timeMs) : undefined,
          waitMs: r.waitMs,
          receiveMs: r.receiveMs,
        },
      });
    }

    return {
      type: "data-resource-refs" as const,
      category: RESOURCE_CATEGORIES.REQUESTS,
      title: getSearchRequestsTitle({ ...filters, limit }),
      resources,
      total,
      limit,
      hasMore,
    };
  },
});
