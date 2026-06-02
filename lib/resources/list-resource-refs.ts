import { getDbPath } from "../captures/capture-store";
import { CONFIG } from "../config";
import { RESOURCE_CATEGORIES, type ResourceCategory } from "../constants";
import { queryCookies, queryRequests } from "../evidence/evidence-db";
import { RESOURCE_KINDS, RESOURCE_TABLES, type ResourceRef } from "../types";

type ResourceRefItem = { ref: ResourceRef; label: string; sublabel?: string };

export type ResourceRefList = {
  type: "data-resource-refs";
  category: ResourceListCategory;
  resources: ResourceRefItem[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
};

export const RESOURCE_LIST_CATEGORIES = [RESOURCE_CATEGORIES.COOKIES, RESOURCE_CATEGORIES.REQUESTS] as const;

export type ResourceListCategory = (typeof RESOURCE_LIST_CATEGORIES)[number];

export function isResourceListCategory(value: unknown): value is ResourceListCategory {
  return typeof value === "string" && (RESOURCE_LIST_CATEGORIES as readonly string[]).includes(value);
}

function clampPage(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 1;
}

function clampLimit(value: number): number {
  if (!(Number.isFinite(value) && value > 0)) return CONFIG.INLINE_RESOURCE_REF_LIMIT;
  return Math.min(Math.floor(value), CONFIG.MAX_RESOURCE_REF_PAGE_LIMIT);
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 3)}...`;
}

export function listResourceRefs({
  captureId,
  category,
  page = 1,
  limit = CONFIG.INLINE_RESOURCE_REF_LIMIT,
}: {
  captureId: string;
  category: ResourceCategory;
  page?: number;
  limit?: number;
}): ResourceRefList {
  if (!isResourceListCategory(category)) {
    throw new Error(`Unsupported resource list category: ${category}`);
  }

  const dbPath = getDbPath(captureId);
  const safePage = clampPage(page);
  const safeLimit = clampLimit(limit);
  const resources: ResourceRefItem[] = [];
  let total = 0;

  switch (category) {
    case RESOURCE_CATEGORIES.COOKIES: {
      const result = queryCookies(dbPath, safePage, safeLimit);
      total = result.total;
      for (const c of result.items) {
        const flags = [c.secure ? "Secure" : null, c.httpOnly ? "HttpOnly" : null].filter(Boolean).join(" · ");
        const displayValue = truncate(c.value, 24);
        resources.push({
          ref: { captureId, table: RESOURCE_TABLES.COOKIES, kind: RESOURCE_KINDS.COOKIE, id: c.id },
          label: truncate(`${c.name}: ${displayValue}`, 120),
          sublabel: truncate(
            [c.isRequestCookie ? "Request" : "Response", c.domain, flags].filter(Boolean).join(" · "),
            100,
          ),
        });
      }
      break;
    }
    case RESOURCE_CATEGORIES.REQUESTS: {
      const result = queryRequests(dbPath, safePage, safeLimit);
      total = result.total;
      for (const r of result.items) {
        resources.push({
          ref: { captureId, table: RESOURCE_TABLES.REQUESTS, kind: RESOURCE_KINDS.REQUEST, id: r.id },
          label: truncate(`${r.method} ${r.host}`, 120),
          sublabel: truncate([r.status ? String(r.status) : null, r.mimeType].filter(Boolean).join(" · "), 100),
        });
      }
      break;
    }
  }

  return {
    type: "data-resource-refs",
    category,
    resources,
    total,
    page: safePage,
    limit: safeLimit,
    hasMore: total > safePage * safeLimit,
  };
}
