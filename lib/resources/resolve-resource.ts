import { getDbPath } from "../captures/capture-store";
import { getDb, parseNamedList, queryCookies, queryRequests } from "../evidence/evidence-db";
import {
  type CaptureEvidenceSummary,
  RESOURCE_DIRECTIONS,
  RESOURCE_KINDS,
  RESOURCE_TABLES,
  type ResourceKind,
  type ResourceRef,
  type ResourceTableName,
} from "../types";

type DbRow = Record<string, unknown>;

function rowString(row: DbRow, key: string): string {
  const value = row[key];
  return typeof value === "string" ? value : String(value ?? "");
}

export type ResolvedResource =
  ReturnType<typeof queryRequests | typeof queryCookies> extends infer Result
    ? Result extends { items: Array<infer Item> }
      ? Item
      : Result extends Array<infer Item>
        ? Item
        : never
    : never;

const resourceTableByKind = {
  [RESOURCE_KINDS.REQUEST]: RESOURCE_TABLES.REQUESTS,
  [RESOURCE_KINDS.COOKIE]: RESOURCE_TABLES.COOKIES,
} satisfies Record<ResourceKind, ResourceTableName>;

function validateResourceRefMapping(ref: ResourceRef): void {
  if (resourceTableByKind[ref.kind] !== ref.table) {
    throw new Error(`Invalid resource kind/table mapping: ${ref.kind}/${ref.table}`);
  }
}

/**
 * Expand a model-facing `{ kind, id }` reference into a full ResourceRef for the active
 * capture. The model never supplies `captureId` or `table`, so this is the single place
 * those fields are derived — eliminating the class of malformed refs the agent used to
 * fabricate (e.g. copying a resource id into `captureId`).
 */
export function hydrateResourceRef(ref: { kind: ResourceKind; id: string }, captureId: string): ResourceRef {
  return { captureId, table: resourceTableByKind[ref.kind], kind: ref.kind, id: ref.id };
}

export function resolveResourceRef(ref: ResourceRef): ResolvedResource {
  const dbPath = getDbPath(ref.captureId);
  validateResourceRefMapping(ref);

  switch (ref.kind) {
    case RESOURCE_KINDS.REQUEST: {
      const { items } = queryRequests(dbPath, 1, 1000);
      const item = items.find((r) => r.id === ref.id);
      if (!item) throw new Error(`Request not found: ${ref.id}`);
      return item;
    }
    case RESOURCE_KINDS.COOKIE: {
      const { items } = queryCookies(dbPath, 1, 1000);
      const item = items.find((c) => c.id === ref.id);
      if (!item) throw new Error(`Cookie not found: ${ref.id}`);
      return item;
    }
    default:
      throw new Error(`Unsupported resource kind: ${ref.kind}`);
  }
}

export function resolveResourceContext(ref: ResourceRef): { primary: ResolvedResource; related: DbRow[] } {
  const dbPath = getDbPath(ref.captureId);
  const primary = resolveResourceRef(ref);

  if (ref.kind === RESOURCE_KINDS.REQUEST) {
    return { primary, related: getRelatedHeadersByRequest(dbPath, ref.id) };
  }

  if (ref.kind === RESOURCE_KINDS.COOKIE && "domain" in primary && typeof primary.domain === "string") {
    return { primary, related: getRelatedCookiesByDomain(dbPath, primary.domain) };
  }

  return { primary, related: [] };
}

export function summarizeCaptureEvidence(captureId: string): CaptureEvidenceSummary {
  const dbPath = getDbPath(captureId);
  const { items: requests } = queryRequests(dbPath, 1, 10);
  const { items: cookies } = queryCookies(dbPath, 1, 10);

  return {
    requests: requests.map((request) => ({
      id: request.id,
      method: request.method,
      url: request.url,
      host: request.host,
      status: request.status,
      mimeType: request.mimeType,
      size: request.size,
      timeMs: request.timeMs,
    })),
    cookies: cookies.map((cookie) => ({
      id: cookie.id,
      name: cookie.name,
      value: cookie.value,
      domain: cookie.domain,
      path: cookie.path,
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      sameSite: cookie.sameSite,
      direction: cookie.isRequestCookie ? RESOURCE_DIRECTIONS.REQUEST : RESOURCE_DIRECTIONS.RESPONSE,
      requestId: cookie.requestId,
    })),
  };
}

// Deterministic Relation Helpers
function getRelatedCookiesByDomain(dbPath: string, domain: string): DbRow[] {
  const db = getDb(dbPath);
  try {
    const rows = db
      .prepare(`
      SELECT id, request_cookies, response_cookies
      FROM entries
      WHERE request_cookies IS NOT NULL OR response_cookies IS NOT NULL
    `)
      .all() as DbRow[];

    const related: DbRow[] = [];
    for (const r of rows) {
      const reqCookies = parseNamedList(rowString(r, "request_cookies"));
      const resCookies = parseNamedList(rowString(r, "response_cookies"));

      for (const c of reqCookies) {
        if (c.domain && (c.domain === domain || domain.endsWith(c.domain))) {
          related.push({ ...c, requestId: rowString(r, "id"), direction: RESOURCE_DIRECTIONS.REQUEST });
        }
      }
      for (const c of resCookies) {
        if (c.domain && (c.domain === domain || domain.endsWith(c.domain))) {
          related.push({ ...c, requestId: rowString(r, "id"), direction: RESOURCE_DIRECTIONS.RESPONSE });
        }
      }
    }
    return related;
  } finally {
    db.close();
  }
}

function getRelatedHeadersByRequest(dbPath: string, requestId: string): DbRow[] {
  const db = getDb(dbPath);
  try {
    const r = db
      .prepare(`
      SELECT request_headers, response_headers
      FROM entries
      WHERE id = ?
    `)
      .get(Number(requestId)) as DbRow | undefined;

    if (!r) return [];
    return [
      ...parseNamedList(rowString(r, "request_headers")).map((h) => ({ ...h, direction: RESOURCE_DIRECTIONS.REQUEST })),
      ...parseNamedList(rowString(r, "response_headers")).map((h) => ({
        ...h,
        direction: RESOURCE_DIRECTIONS.RESPONSE,
      })),
    ];
  } finally {
    db.close();
  }
}
