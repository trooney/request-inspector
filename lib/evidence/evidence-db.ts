import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { type CookieDetail, RESOURCE_DIRECTIONS, type RequestDetail } from "../types";

type NamedListItem = {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expires?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: string;
  [key: string]: unknown;
};

type RedactionRow = {
  id: number;
  request_headers: string | null;
  request_cookies: string | null;
  response_headers: string | null;
  response_cookies: string | null;
  query_string: string | null;
  url: string | null;
  path: string | null;
};

type RequestRow = RedactionRow & {
  method: string;
  host: string;
  status: number;
  response_mime_type: string | null;
  response_body_size: number | null;
  request_body_size: number | null;
  time_ms: number | null;
  request_body_hash: string | null;
  response_body_hash: string | null;
  http_version?: string | null;
  wait_ms?: number | null;
  receive_ms?: number | null;
  tls_version?: string | null;
  tls_cert_expiry?: string | null;
};

type CookieRow = Pick<RedactionRow, "id" | "url" | "request_cookies" | "response_cookies">;

// Sort an array in place by a string-valued field, case-insensitively. Defaults to descending.
function sortByStringField<T, K extends keyof T>(items: T[], field: K, order?: "asc" | "desc"): void {
  const dir = order === "asc" ? 1 : -1;
  items.sort((a, b) => {
    const av = String(a[field] ?? "").toLowerCase();
    const bv = String(b[field] ?? "").toLowerCase();
    if (av < bv) return -1 * dir;
    if (av > bv) return 1 * dir;
    return 0;
  });
}

function stringifyListValue(value: unknown): string {
  if (Array.isArray(value)) return value.map((item) => String(item ?? "")).join(", ");
  return String(value ?? "");
}

function hasText(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function hasPositiveNumber(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function parseNamedList(value: string | null | undefined): NamedListItem[] {
  if (!value) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }

  if (!parsed || typeof parsed !== "object") return [];

  if (Array.isArray(parsed)) {
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];

      const record = item as Record<string, unknown>;
      const name = stringifyListValue(record.name);
      if (!name) return [];

      return [
        {
          ...record,
          name,
          value: stringifyListValue(record.value),
        },
      ];
    });
  }

  return Object.entries(parsed).map(([name, itemValue]) => ({
    ...(itemValue && typeof itemValue === "object" && !Array.isArray(itemValue)
      ? (itemValue as Record<string, unknown>)
      : {}),
    name,
    value:
      itemValue && typeof itemValue === "object" && !Array.isArray(itemValue)
        ? stringifyListValue((itemValue as Record<string, unknown>).value)
        : stringifyListValue(itemValue),
  }));
}

function redactCookiePairValue(segment: string): string {
  const equalsIndex = segment.indexOf("=");
  if (equalsIndex === -1) return segment.trim();

  const name = segment.slice(0, equalsIndex).trim();
  if (!name) return segment.trim();

  return `${name}=[REDACTED]`;
}

function redactCookieHeaderValue(value: string, headerName: string): string {
  const segments = value.split(";").map((segment) => segment.trim());
  if (headerName.toLowerCase() === "set-cookie") {
    const [cookiePair, ...attributes] = segments;
    return [redactCookiePairValue(cookiePair), ...attributes].filter(Boolean).join("; ");
  }

  return segments.map(redactCookiePairValue).filter(Boolean).join("; ");
}

// Preflight check for harlite
export function harlitePreflight(): { available: boolean; path?: string; error?: string } {
  const configuredPath = process.env.HARLITE_PATH?.trim();
  const possiblePaths = configuredPath ? [configuredPath] : ["harlite"];

  for (const p of possiblePaths) {
    try {
      execSync(`${JSON.stringify(p)} --version`, { stdio: "ignore" });
      return { available: true, path: p };
    } catch {
      // continue
    }
  }

  return {
    available: false,
    error: configuredPath
      ? `harlite CLI binary not found at HARLITE_PATH: ${configuredPath}`
      : "harlite CLI binary not found. Please install it with 'cargo install harlite' and ensure it is in your PATH.",
  };
}

// Import HAR using harlite
export function importHar(harPath: string, dbPath: string): void {
  const preflight = harlitePreflight();
  if (!(preflight.available && preflight.path)) {
    throw new Error(preflight.error || "harlite CLI not available");
  }

  try {
    const targetDir = path.dirname(dbPath);
    const harName = path.basename(harPath);

    // Copy HAR to target directory temporarily
    const tempHarPath = path.join(targetDir, harName);
    fs.copyFileSync(harPath, tempHarPath);

    // Run harlite import in the target directory
    execSync(`"${preflight.path}" import "${harName}"`, {
      cwd: targetDir,
      stdio: "inherit",
    });

    // Clean up temp HAR
    if (fs.existsSync(tempHarPath)) {
      fs.unlinkSync(tempHarPath);
    }

    const files = fs.readdirSync(targetDir);
    const dbFile = files.find((f) => f.endsWith(".db"));
    if (dbFile && dbFile !== "capture.db") {
      fs.renameSync(path.join(targetDir, dbFile), dbPath);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to import HAR with harlite: ${message}`);
  }
}

// Redact database
export function redactDb(dbPath: string): void {
  const db = new Database(dbPath);
  try {
    const rows = db
      .prepare(
        "SELECT id, request_headers, request_cookies, response_headers, response_cookies, query_string, url, path FROM entries",
      )
      .all() as RedactionRow[];

    const updateStmt = db.prepare(`
      UPDATE entries 
      SET request_headers = ?, request_cookies = ?, response_headers = ?, response_cookies = ?, query_string = ?, url = ?, path = ?
      WHERE id = ?
    `);

    db.transaction(() => {
      for (const row of rows) {
        let reqHeaders = parseNamedList(row.request_headers);
        let reqCookies = parseNamedList(row.request_cookies);
        let resHeaders = parseNamedList(row.response_headers);
        let resCookies = parseNamedList(row.response_cookies);
        let queryString = parseNamedList(row.query_string);
        let url = row.url || "";
        const pathStr = row.path || "";

        const sensitiveHeaders = ["authorization", "cookie", "set-cookie", "x-api-key", "apikey", "token"];

        reqHeaders = reqHeaders.map((h) => {
          const nameLower = h.name.toLowerCase();
          if (nameLower === "cookie" || nameLower === "set-cookie") {
            return { ...h, value: redactCookieHeaderValue(h.value, h.name) };
          }
          if (sensitiveHeaders.includes(nameLower) || nameLower.includes("secret") || nameLower.includes("key")) {
            return { ...h, value: "[REDACTED]" };
          }
          return h;
        });
        resHeaders = resHeaders.map((h) => {
          const nameLower = h.name.toLowerCase();
          if (nameLower === "cookie" || nameLower === "set-cookie") {
            return { ...h, value: redactCookieHeaderValue(h.value, h.name) };
          }
          if (sensitiveHeaders.includes(nameLower) || nameLower.includes("secret") || nameLower.includes("key")) {
            return { ...h, value: "[REDACTED]" };
          }
          return h;
        });

        reqCookies = reqCookies.map((c) => ({ ...c, value: "[REDACTED]" }));
        resCookies = resCookies.map((c) => ({ ...c, value: "[REDACTED]" }));

        const sensitiveQuery = ["token", "key", "password", "secret", "auth", "signature", "apikey"];
        queryString = queryString.map((q) => {
          const nameLower = q.name.toLowerCase();
          if (sensitiveQuery.some((s) => nameLower.includes(s))) {
            return { ...q, value: "[REDACTED]" };
          }
          return q;
        });

        if (url.includes("?")) {
          const [base, query] = url.split("?");
          try {
            const params = new URLSearchParams(query);
            let changed = false;
            for (const key of Array.from(params.keys())) {
              const keyLower = key.toLowerCase();
              if (sensitiveQuery.some((s) => keyLower.includes(s))) {
                params.set(key, "[REDACTED]");
                changed = true;
              }
            }
            if (changed) {
              url = `${base}?${params.toString()}`;
            }
          } catch {
            // ignore malformed query strings
          }
        }

        updateStmt.run(
          JSON.stringify(reqHeaders),
          JSON.stringify(reqCookies),
          JSON.stringify(resHeaders),
          JSON.stringify(resCookies),
          JSON.stringify(queryString),
          url,
          pathStr,
          row.id,
        );
      }

      // Delete all raw bodies from blobs to ensure no raw body content is stored on disk
      db.prepare("DELETE FROM blobs").run();
    })();
  } finally {
    db.close();
  }
}

// Query Helpers
export function getDb(dbPath: string): Database.Database {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Database not found at path: ${dbPath}`);
  }
  return new Database(dbPath, { readonly: true });
}

function payloadMetadata({
  direction,
  size,
  hash,
  contentType,
}: {
  direction: typeof RESOURCE_DIRECTIONS.REQUEST | typeof RESOURCE_DIRECTIONS.RESPONSE;
  size: number | null;
  hash: string | null;
  contentType?: string | null;
}): RequestDetail["requestPayload"] | undefined {
  if (!((size && size > 0) || hash)) return undefined;
  return {
    direction,
    contentType: contentType || undefined,
    hasBody: true,
    size: size || 0,
    hash: hash || undefined,
  };
}

function mapRequestRow(r: RequestRow): RequestDetail {
  return {
    id: String(r.id),
    method: r.method,
    url: r.url || "",
    host: r.host,
    path: r.path || "",
    status: r.status,
    mimeType: r.response_mime_type || "",
    size: r.response_body_size || 0,
    timeMs: r.time_ms || 0,
    requestHeaders: parseNamedList(r.request_headers),
    responseHeaders: parseNamedList(r.response_headers),
    requestCookies: parseNamedList(r.request_cookies),
    responseCookies: parseNamedList(r.response_cookies),
    httpVersion: r.http_version || undefined,
    waitMs: r.wait_ms !== null && r.wait_ms !== undefined ? r.wait_ms : undefined,
    receiveMs: r.receive_ms !== null && r.receive_ms !== undefined ? r.receive_ms : undefined,
    tlsVersion: r.tls_version || undefined,
    tlsCertExpiry: r.tls_cert_expiry || undefined,
    requestPayload: payloadMetadata({
      direction: RESOURCE_DIRECTIONS.REQUEST,
      size: r.request_body_size,
      hash: r.request_body_hash,
    }),
    responsePayload: payloadMetadata({
      direction: RESOURCE_DIRECTIONS.RESPONSE,
      size: r.response_body_size,
      hash: r.response_body_hash,
      contentType: r.response_mime_type,
    }),
  };
}

function cookieDetailsFromRows(rows: CookieRow[]): CookieDetail[] {
  const cookies: CookieDetail[] = [];

  for (const r of rows) {
    const reqCookies = parseNamedList(r.request_cookies);
    const resCookies = parseNamedList(r.response_cookies);

    for (const c of reqCookies) {
      cookies.push({
        id: `${r.id}-req-${c.name}`,
        name: c.name,
        value: c.value,
        domain: c.domain || "",
        path: c.path || "",
        expires: c.expires,
        httpOnly: !!c.httpOnly,
        secure: !!c.secure,
        sameSite: c.sameSite,
        isRequestCookie: true,
        requestId: String(r.id),
      });
    }

    for (const c of resCookies) {
      cookies.push({
        id: `${r.id}-res-${c.name}`,
        name: c.name,
        value: c.value,
        domain: c.domain || "",
        path: c.path || "",
        expires: c.expires,
        httpOnly: !!c.httpOnly,
        secure: !!c.secure,
        sameSite: c.sameSite,
        isRequestCookie: false,
        requestId: String(r.id),
      });
    }
  }

  return cookies;
}

export function queryRequests(dbPath: string, page = 1, limit = 50): { total: number; items: RequestDetail[] } {
  const db = getDb(dbPath);
  try {
    const totalRow = db.prepare("SELECT COUNT(*) as count FROM entries").get() as { count: number };
    const offset = (page - 1) * limit;
    const rows = db
      .prepare(`
      SELECT id, method, url, host, path, status, response_mime_type, response_body_size, request_body_size, time_ms,
             request_headers, response_headers, request_cookies, response_cookies,
             request_body_hash, response_body_hash,
             http_version, wait_ms, receive_ms, tls_version, tls_cert_expiry
      FROM entries
      LIMIT ? OFFSET ?
    `)
      .all(limit, offset) as RequestRow[];

    const items = rows.map(mapRequestRow);

    return { total: totalRow.count, items };
  } finally {
    db.close();
  }
}

export function queryCookies(dbPath: string, page = 1, limit = 50): { total: number; items: CookieDetail[] } {
  const db = getDb(dbPath);
  try {
    const rows = db
      .prepare(`
      SELECT id, url, request_cookies, response_cookies
      FROM entries
      WHERE request_cookies IS NOT NULL OR response_cookies IS NOT NULL
    `)
      .all() as CookieRow[];

    const allCookies = cookieDetailsFromRows(rows);

    const total = allCookies.length;
    const offset = (page - 1) * limit;
    const items = allCookies.slice(offset, offset + limit);

    return { total, items };
  } finally {
    db.close();
  }
}

export function searchRequests(
  dbPath: string,
  filters: {
    host?: string;
    urlContains?: string;
    method?: string;
    statusMin?: number;
    statusMax?: number;
    mimeContains?: string;
    slowerThanMs?: number;
    largerThanBytes?: number;
    hasCookies?: boolean;
    orderBy?: "status" | "timeMs" | "size" | "host" | "method" | "url";
    order?: "asc" | "desc";
  },
  limit = 50,
): { total: number; items: RequestDetail[]; limit: number; hasMore: boolean } {
  const db = getDb(dbPath);
  try {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (hasText(filters.host)) {
      conditions.push("host = ?");
      params.push(filters.host.trim());
    }
    if (hasText(filters.urlContains)) {
      conditions.push("url LIKE ?");
      params.push(`%${filters.urlContains.trim()}%`);
    }
    if (hasText(filters.method)) {
      conditions.push("method = ?");
      params.push(filters.method.trim().toUpperCase());
    }
    if (hasPositiveNumber(filters.statusMin)) {
      conditions.push("status >= ?");
      params.push(filters.statusMin);
    }
    if (
      typeof filters.statusMax === "number" &&
      Number.isFinite(filters.statusMax) &&
      filters.statusMax > 0 &&
      filters.statusMax < 999
    ) {
      conditions.push("status <= ?");
      params.push(filters.statusMax);
    }
    if (hasText(filters.mimeContains)) {
      conditions.push("response_mime_type LIKE ?");
      params.push(`%${filters.mimeContains.trim()}%`);
    }
    if (hasPositiveNumber(filters.slowerThanMs)) {
      conditions.push("time_ms >= ?");
      params.push(filters.slowerThanMs);
    }
    if (hasPositiveNumber(filters.largerThanBytes)) {
      conditions.push("response_body_size >= ?");
      params.push(filters.largerThanBytes);
    }
    if (filters.hasCookies === true) {
      conditions.push(`
        (
          request_cookies IS NOT NULL AND request_cookies NOT IN ('[]', '{}')
          OR response_cookies IS NOT NULL AND response_cookies NOT IN ('[]', '{}')
        )
      `);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const orderColumns: Record<NonNullable<typeof filters.orderBy>, string> = {
      status: "status",
      timeMs: "time_ms",
      size: "response_body_size",
      host: "host",
      method: "method",
      url: "url",
    };
    const orderColumn = filters.orderBy ? orderColumns[filters.orderBy] : undefined;
    const orderDir = filters.order === "asc" ? "ASC" : "DESC";
    const orderClause = orderColumn ? `ORDER BY ${orderColumn} IS NULL ASC, ${orderColumn} ${orderDir}` : "";

    const totalRow = db.prepare(`SELECT COUNT(*) as count FROM entries ${whereClause}`).get(...params) as {
      count: number;
    };
    const total = totalRow.count;

    const queryParams = [...params, limit];
    const rows = db
      .prepare(`
      SELECT id, method, url, host, path, status, response_mime_type, response_body_size, request_body_size, time_ms,
             request_headers, response_headers, request_cookies, response_cookies,
             request_body_hash, response_body_hash,
             http_version, wait_ms, receive_ms, tls_version, tls_cert_expiry
      FROM entries
      ${whereClause}
      ${orderClause}
      LIMIT ?
    `)
      .all(...queryParams) as RequestRow[];

    const items = rows.map(mapRequestRow);

    const hasMore = total > limit;

    return { total, items, limit, hasMore };
  } finally {
    db.close();
  }
}

export function searchCookies(
  dbPath: string,
  filters: {
    nameContains?: string;
    valueContains?: string;
    domain?: string;
    secure?: boolean;
    httpOnly?: boolean;
    sameSite?: string;
    direction?: "request" | "response";
    orderBy?: "name" | "domain" | "expires";
    order?: "asc" | "desc";
  },
  limit = 50,
): { total: number; items: CookieDetail[]; limit: number; hasMore: boolean } {
  const db = getDb(dbPath);
  try {
    const rows = db
      .prepare(`
      SELECT id, url, request_cookies, response_cookies
      FROM entries
      WHERE request_cookies IS NOT NULL OR response_cookies IS NOT NULL
    `)
      .all() as CookieRow[];

    const allCookies = cookieDetailsFromRows(rows);

    const nameContains = filters.nameContains?.toLowerCase();
    const valueContains = filters.valueContains?.toLowerCase();
    const sameSite = filters.sameSite?.toLowerCase();
    const filtered = allCookies.filter((c) => {
      if (nameContains && !c.name.toLowerCase().includes(nameContains)) return false;
      if (valueContains && !c.value.toLowerCase().includes(valueContains)) return false;
      if (filters.domain && c.domain !== filters.domain) return false;
      if (filters.secure !== undefined && c.secure !== filters.secure) return false;
      if (filters.httpOnly !== undefined && c.httpOnly !== filters.httpOnly) return false;
      if (sameSite && (c.sameSite || "").toLowerCase() !== sameSite) return false;
      if (
        filters.direction &&
        (c.isRequestCookie ? RESOURCE_DIRECTIONS.REQUEST : RESOURCE_DIRECTIONS.RESPONSE) !== filters.direction
      ) {
        return false;
      }
      return true;
    });

    if (filters.orderBy) {
      sortByStringField(filtered, filters.orderBy, filters.order);
    }

    const total = filtered.length;
    const items = filtered.slice(0, limit);
    const hasMore = total > limit;

    return { total, items, limit, hasMore };
  } finally {
    db.close();
  }
}

interface CaptureStatsGroup {
  label: string;
  count: number;
  totalBytes: number;
  avgTimeMs: number;
}

interface CaptureStatsResult {
  type: "data-capture-stats";
  groupBy: "status" | "host" | "mime";
  totals: {
    count: number;
    totalBytes: number;
    avgTimeMs: number;
  };
  groups: CaptureStatsGroup[];
}

export function getRequestStats(dbPath: string, groupBy: "status" | "host" | "mime", limit = 10): CaptureStatsResult {
  const db = getDb(dbPath);
  try {
    const totalsRow = db
      .prepare(`
      SELECT
        COUNT(*) as count,
        COALESCE(SUM(response_body_size), 0) as totalBytes,
        COALESCE(AVG(time_ms), 0) as avgTimeMs
      FROM entries
    `)
      .get() as { count: number; totalBytes: number; avgTimeMs: number };

    const totals = {
      count: totalsRow.count,
      totalBytes: totalsRow.totalBytes,
      avgTimeMs: Math.round(totalsRow.avgTimeMs * 10) / 10,
    };

    let selectColumn = "";
    if (groupBy === "status") {
      selectColumn = "status";
    } else if (groupBy === "host") {
      selectColumn = "host";
    } else if (groupBy === "mime") {
      selectColumn = "COALESCE(response_mime_type, '')";
    }

    const rows = db
      .prepare(`
      SELECT
        ${selectColumn} as label,
        COUNT(*) as count,
        COALESCE(SUM(response_body_size), 0) as totalBytes,
        COALESCE(AVG(time_ms), 0) as avgTimeMs
      FROM entries
      GROUP BY ${selectColumn}
      ORDER BY count DESC
      LIMIT ?
    `)
      .all(limit) as { label: unknown; count: number; totalBytes: number; avgTimeMs: number }[];

    const groups: CaptureStatsGroup[] = rows.map((r) => ({
      label: String(r.label),
      count: r.count,
      totalBytes: r.totalBytes,
      avgTimeMs: Math.round(r.avgTimeMs * 10) / 10,
    }));

    return {
      type: "data-capture-stats",
      groupBy,
      totals,
      groups,
    };
  } finally {
    db.close();
  }
}
