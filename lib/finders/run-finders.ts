import { LENSES } from "../constants";
import { formatBytes, formatMilliseconds } from "../display-formatting";
import { getDb, parseNamedList } from "../evidence/evidence-db";
import { type CandidateFinding, type Lens, RESOURCE_KINDS, RESOURCE_TABLES } from "../types";

type EntryRow = Record<string, unknown>;

function rowNumber(row: EntryRow, key: string): number {
  const value = row[key];
  return typeof value === "number" ? value : Number(value || 0);
}

function rowString(row: EntryRow, key: string): string {
  const value = row[key];
  return typeof value === "string" ? value : String(value ?? "");
}

export function runFindersForLenses(dbPath: string, lenses: Lens[], captureId: string): CandidateFinding[] {
  const candidates: CandidateFinding[] = [];
  const db = getDb(dbPath);

  try {
    // Get main document host for third-party checks
    const mainDocRow = db.prepare("SELECT host FROM entries ORDER BY id ASC LIMIT 1").get() as
      | { host: string }
      | undefined;
    const mainHost = mainDocRow?.host || "";

    // 1. Performance Lens
    if (lenses.includes(LENSES.PERFORMANCE)) {
      // Slow requests (time_ms > 300ms)
      const slowRows = db
        .prepare(`
        SELECT id, url, time_ms FROM entries
        WHERE time_ms > 300
        ORDER BY time_ms DESC LIMIT 3
      `)
        .all() as EntryRow[];
      for (const r of slowRows) {
        const id = rowString(r, "id");
        const timeMs = rowNumber(r, "time_ms");
        candidates.push({
          id: `perf-slow-${id}`,
          primaryRef: { captureId, table: RESOURCE_TABLES.REQUESTS, kind: RESOURCE_KINDS.REQUEST, id },
          lens: LENSES.PERFORMANCE,
          reason: `Slow request taking ${formatMilliseconds(timeMs)}.`,
          metric: formatMilliseconds(timeMs),
        });
      }

      // Large responses (size > 100KB)
      const largeRows = db
        .prepare(`
        SELECT id, url, response_body_size, response_mime_type FROM entries
        WHERE response_body_size > 102400
          AND (response_mime_type LIKE 'image/%' OR response_mime_type LIKE '%javascript%' OR response_mime_type LIKE 'text/css%')
        ORDER BY response_body_size DESC LIMIT 3
      `)
        .all() as EntryRow[];
      for (const r of largeRows) {
        const id = rowString(r, "id");
        const size = rowNumber(r, "response_body_size");
        const mimeType = rowString(r, "response_mime_type");
        candidates.push({
          id: `perf-large-${id}`,
          primaryRef: { captureId, table: RESOURCE_TABLES.REQUESTS, kind: RESOURCE_KINDS.REQUEST, id },
          lens: LENSES.PERFORMANCE,
          reason: `Large response of type ${mimeType} is ${formatBytes(size)}.`,
          metric: formatBytes(size),
        });
      }

      // Heavy payloads (size > 50KB)
      const heavyRows = db
        .prepare(`
        SELECT id, url, response_body_size FROM entries
        WHERE response_body_size > 51200
        ORDER BY response_body_size DESC LIMIT 3
      `)
        .all() as EntryRow[];
      for (const r of heavyRows) {
        const id = rowString(r, "id");
        const size = rowNumber(r, "response_body_size");
        candidates.push({
          id: `perf-heavy-${id}`,
          primaryRef: {
            captureId,
            table: RESOURCE_TABLES.REQUESTS,
            kind: RESOURCE_KINDS.REQUEST,
            id,
          },
          lens: LENSES.PERFORMANCE,
          reason: `Heavy response payload of ${formatBytes(size)}.`,
          metric: formatBytes(size),
        });
      }
    }

    // 2. Security Lens
    if (lenses.includes(LENSES.SECURITY)) {
      // Insecure requests (http://)
      const insecureRows = db
        .prepare(`
        SELECT id, url FROM entries
        WHERE url LIKE 'http://%'
        LIMIT 3
      `)
        .all() as EntryRow[];
      for (const r of insecureRows) {
        const id = rowString(r, "id");
        candidates.push({
          id: `sec-insecure-${id}`,
          primaryRef: { captureId, table: RESOURCE_TABLES.REQUESTS, kind: RESOURCE_KINDS.REQUEST, id },
          lens: LENSES.SECURITY,
          reason: "Insecure request loaded over unencrypted HTTP protocol.",
          metric: "HTTP",
        });
      }

      // Missing Security Headers on Main Document
      const mainDoc = db.prepare("SELECT id, url, response_headers FROM entries ORDER BY id ASC LIMIT 1").get() as
        | EntryRow
        | undefined;
      if (mainDoc) {
        const headers = parseNamedList(rowString(mainDoc, "response_headers"));
        const headerNames = headers.map((h) => h.name.toLowerCase());
        const missing = [];
        if (!headerNames.includes("content-security-policy")) missing.push("Content-Security-Policy");
        if (!headerNames.includes("x-frame-options")) missing.push("X-Frame-Options");
        if (!headerNames.includes("strict-transport-security")) missing.push("Strict-Transport-Security");

        if (missing.length > 0) {
          const id = rowString(mainDoc, "id");
          candidates.push({
            id: `sec-headers-${id}`,
            primaryRef: {
              captureId,
              table: RESOURCE_TABLES.REQUESTS,
              kind: RESOURCE_KINDS.REQUEST,
              id,
            },
            lens: LENSES.SECURITY,
            reason: `Main document is missing security headers: ${missing.join(", ")}.`,
            metric: `${missing.length} missing`,
          });
        }
      }

      // Cookie Issues (missing HttpOnly or Secure)
      const cookieRows = db
        .prepare(`
        SELECT id, url, response_cookies FROM entries
        WHERE response_cookies IS NOT NULL AND response_cookies != '[]'
      `)
        .all() as EntryRow[];
      for (const r of cookieRows) {
        const cookies = parseNamedList(rowString(r, "response_cookies"));
        const id = rowString(r, "id");
        for (const c of cookies) {
          if (!(c.httpOnly && c.secure)) {
            candidates.push({
              id: `sec-cookie-${id}-${c.name}`,
              primaryRef: {
                captureId,
                table: RESOURCE_TABLES.COOKIES,
                kind: RESOURCE_KINDS.COOKIE,
                id: `${id}-res-${c.name}`,
              },
              lens: LENSES.SECURITY,
              reason: `Cookie '${c.name}' is missing HttpOnly or Secure flags.`,
              metric: "Insecure Cookie",
            });
          }
        }
      }
    }

    // 3. Reliability Lens
    if (lenses.includes(LENSES.RELIABILITY)) {
      // Failed requests (status >= 400)
      const failedRows = db
        .prepare(`
        SELECT id, url, status, status_text FROM entries
        WHERE status >= 400
        ORDER BY status DESC LIMIT 3
      `)
        .all() as EntryRow[];
      for (const r of failedRows) {
        const id = rowString(r, "id");
        const status = rowNumber(r, "status");
        candidates.push({
          id: `rel-failed-${id}`,
          primaryRef: { captureId, table: RESOURCE_TABLES.REQUESTS, kind: RESOURCE_KINDS.REQUEST, id },
          lens: LENSES.RELIABILITY,
          reason: `Request failed with status ${status} (${rowString(r, "status_text") || "Error"}).`,
          metric: `Status ${status}`,
        });
      }

      // Redirect chains
      const redirectRows = db
        .prepare(`
        SELECT id, url, redirect_url, status
        FROM entries
        WHERE is_redirect = 1 OR (status >= 300 AND status < 400)
        LIMIT 3
      `)
        .all() as EntryRow[];
      for (const r of redirectRows) {
        const id = rowString(r, "id");
        const url = rowString(r, "url");
        const redirectUrl = rowString(r, "redirect_url");
        candidates.push({
          id: `rel-redirect-${id}`,
          primaryRef: { captureId, table: RESOURCE_TABLES.REQUESTS, kind: RESOURCE_KINDS.REQUEST, id },
          lens: LENSES.RELIABILITY,
          reason: `Redirect detected from ${new URL(url).pathname} to ${redirectUrl}.`,
          metric: "Redirect",
        });
      }

      // Timeout-like requests
      const timeoutLikeRows = db
        .prepare(`
        SELECT id, url, time_ms FROM entries
        WHERE time_ms > 10000
        ORDER BY time_ms DESC LIMIT 3
      `)
        .all() as EntryRow[];
      for (const r of timeoutLikeRows) {
        const id = rowString(r, "id");
        const timeMs = rowNumber(r, "time_ms");
        candidates.push({
          id: `rel-timeout-like-${id}`,
          primaryRef: { captureId, table: RESOURCE_TABLES.REQUESTS, kind: RESOURCE_KINDS.REQUEST, id },
          lens: LENSES.RELIABILITY,
          reason: `Request took ${formatMilliseconds(timeMs)}, which is timeout-like for a single-shot page capture.`,
          metric: formatMilliseconds(timeMs),
        });
      }
    }

    // 4. Privacy Lens
    if (lenses.includes(LENSES.PRIVACY)) {
      // Tracking hosts
      const trackingDomains = [
        "google-analytics.com",
        "doubleclick.net",
        "facebook.com",
        "mixpanel.com",
        "segment.io",
        "hotjar.com",
      ];
      const trackingRows = db
        .prepare(`
        SELECT id, url, host FROM entries
      `)
        .all() as EntryRow[];
      const seenHosts = new Set<string>();

      for (const r of trackingRows) {
        const host = rowString(r, "host");
        const hostLower = host.toLowerCase();
        if (trackingDomains.some((d) => hostLower.includes(d)) && !seenHosts.has(hostLower)) {
          seenHosts.add(hostLower);
          candidates.push({
            id: `priv-tracking-${rowString(r, "id")}`,
            primaryRef: {
              captureId,
              table: RESOURCE_TABLES.REQUESTS,
              kind: RESOURCE_KINDS.REQUEST,
              id: rowString(r, "id"),
            },
            lens: LENSES.PRIVACY,
            reason: `Third-party tracking host '${host}' detected.`,
            metric: "Tracker",
          });
        }
      }

      // Cookie issues with privacy wording
      const cookieRows = db
        .prepare(`
        SELECT id, url, response_cookies FROM entries
        WHERE response_cookies IS NOT NULL AND response_cookies != '[]'
      `)
        .all() as EntryRow[];
      for (const r of cookieRows) {
        const cookies = parseNamedList(rowString(r, "response_cookies"));
        const id = rowString(r, "id");
        for (const c of cookies) {
          if (!(c.httpOnly && c.secure)) {
            candidates.push({
              id: `priv-cookie-${id}-${c.name}`,
              primaryRef: {
                captureId,
                table: RESOURCE_TABLES.COOKIES,
                kind: RESOURCE_KINDS.COOKIE,
                id: `${id}-res-${c.name}`,
              },
              lens: LENSES.PRIVACY,
              reason: `Cookie '${c.name}' has weak security attributes that may increase privacy exposure.`,
              metric: "Cookie Scope",
            });
          }
        }
      }
    }

    // 5. Shared: Third-party hosts (Performance, Security, Privacy)
    const isPerformanceSecurityOrPrivacy = (
      l: Lens,
    ): l is typeof LENSES.PERFORMANCE | typeof LENSES.SECURITY | typeof LENSES.PRIVACY => {
      return l === LENSES.PERFORMANCE || l === LENSES.SECURITY || l === LENSES.PRIVACY;
    };

    if (lenses.some(isPerformanceSecurityOrPrivacy) && mainHost) {
      const thirdPartyRows = db
        .prepare(`
        SELECT id, host FROM entries
        WHERE host != ? AND host NOT LIKE ?
        LIMIT 3
      `)
        .all(mainHost, `%${mainHost}`) as EntryRow[];

      const seenThirdParty = new Set<string>();
      for (const r of thirdPartyRows) {
        const host = rowString(r, "host");
        if (!seenThirdParty.has(host)) {
          seenThirdParty.add(host);

          // Add candidate for each active lens that includes third-party hosts
          const activeLenses: Lens[] = [];
          if (lenses.includes(LENSES.PERFORMANCE)) activeLenses.push(LENSES.PERFORMANCE);
          if (lenses.includes(LENSES.SECURITY)) activeLenses.push(LENSES.SECURITY);
          if (lenses.includes(LENSES.PRIVACY)) activeLenses.push(LENSES.PRIVACY);

          for (const l of activeLenses) {
            candidates.push({
              id: `shared-thirdparty-${l}-${rowString(r, "id")}`,
              primaryRef: {
                captureId,
                table: RESOURCE_TABLES.REQUESTS,
                kind: RESOURCE_KINDS.REQUEST,
                id: rowString(r, "id"),
              },
              lens: l,
              reason: `Third-party host '${host}' loaded resources.`,
              metric: "Third-Party",
            });
          }
        }
      }
    }
  } finally {
    db.close();
  }

  // De-duplicate candidates sharing a primary ResourceRef across lenses
  const seenRefs = new Set<string>();
  const deduped: CandidateFinding[] = [];
  for (const c of candidates) {
    const refKey = `${c.lens}-${c.primaryRef.kind}-${c.primaryRef.id}`;
    if (!seenRefs.has(refKey)) {
      seenRefs.add(refKey);
      deduped.push(c);
    }
  }

  return deduped;
}
