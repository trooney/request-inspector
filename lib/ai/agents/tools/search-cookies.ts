import { z } from "zod";
import { getDbPath } from "../../../captures/capture-store";
import { CONFIG } from "../../../config";
import { RESOURCE_CATEGORIES } from "../../../constants";
import { searchCookies as dbSearchCookies } from "../../../evidence/evidence-db";
import { RESOURCE_DIRECTION_VALUES, RESOURCE_KINDS, RESOURCE_TABLES, type ResourceRef } from "../../../types";
import { defineInspectorTool } from "./define-inspector-tool";

type SearchCookiesResult = {
  type: "data-resource-refs";
  category: typeof RESOURCE_CATEGORIES.COOKIES;
  resources: { ref: ResourceRef; label: string; sublabel?: string }[];
  total: number;
  limit: number;
  hasMore: boolean;
};

export const searchCookies = defineInspectorTool({
  name: "searchCookies",
  description:
    "Filter and search captured cookies using specific criteria, returning them as clickable resource references.",
  inputSchema: z.object({
    nameContains: z.string().optional(),
    valueContains: z.string().optional(),
    domain: z.string().optional(),
    secure: z.boolean().optional(),
    httpOnly: z.boolean().optional(),
    sameSite: z.enum(["Strict", "Lax", "None"]).optional(),
    direction: z.enum(RESOURCE_DIRECTION_VALUES).optional(),
    orderBy: z.enum(["name", "domain", "expires"]).optional(),
    order: z.enum(["asc", "desc"]).optional(),
    limit: z.number().min(1).max(CONFIG.MAX_TERMS_LIMIT).optional(),
  }),
  logOutput: (result: SearchCookiesResult, filters) => ({
    filterKeys: Object.keys(filters),
    resourceCount: result.resources.length,
    total: result.total,
  }),
  execute: async (filters, context) => {
    const captureId = context.captureId;
    const limit = Math.min(filters.limit ?? CONFIG.INLINE_RESOURCE_REF_LIMIT, CONFIG.INLINE_RESOURCE_REF_LIMIT);
    const dbPath = getDbPath(captureId);
    const { total, items, hasMore } = dbSearchCookies(dbPath, filters, limit);

    const resources: { ref: ResourceRef; label: string; sublabel?: string }[] = [];
    for (const c of items) {
      const flags = [c.secure ? "Secure" : null, c.httpOnly ? "HttpOnly" : null].filter(Boolean).join(" · ");
      const displayValue = c.value.length > 24 ? `${c.value.slice(0, 24)}...` : c.value;
      resources.push({
        ref: { captureId, table: RESOURCE_TABLES.COOKIES, kind: RESOURCE_KINDS.COOKIE, id: c.id },
        label: `${c.name}: ${displayValue}`,
        sublabel: [c.isRequestCookie ? "Request" : "Response", c.domain, flags].filter(Boolean).join(" · "),
      });
    }

    return {
      type: "data-resource-refs" as const,
      category: RESOURCE_CATEGORIES.COOKIES,
      resources,
      total,
      limit,
      hasMore,
    };
  },
});
