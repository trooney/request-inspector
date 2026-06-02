import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getRequestStats,
  harlitePreflight,
  importHar,
  parseNamedList,
  queryCookies,
  queryRequests,
  redactDb,
  searchRequests,
} from "./evidence-db";

vi.mock("node:child_process", () => ({
  execSync: vi.fn(),
}));

const tempDbPath = path.join(__dirname, "test-evidence.db");

type StoredHeader = { name: string; value: string };
type RedactedEntry = {
  url: string;
  request_headers: string;
  response_headers: string;
  request_cookies: string;
  response_cookies: string;
  query_string: string;
};

describe("parseNamedList", () => {
  it("returns [] for empty, null, or undefined input", () => {
    expect(parseNamedList(null)).toEqual([]);
    expect(parseNamedList(undefined)).toEqual([]);
    expect(parseNamedList("")).toEqual([]);
  });

  it("returns [] for invalid JSON", () => {
    expect(parseNamedList("{invalid-json}")).toEqual([]);
    expect(parseNamedList("123")).toEqual([]);
    expect(parseNamedList('"string"')).toEqual([]);
  });

  it("parses array format [{ name, value }]", () => {
    const input = JSON.stringify([
      { name: "Content-Type", value: "application/json" },
      { name: "X-Custom", value: "custom-value", extra: "foo" },
    ]);
    const result = parseNamedList(input);
    expect(result).toEqual([
      { name: "Content-Type", value: "application/json" },
      { name: "X-Custom", value: "custom-value", extra: "foo" },
    ]);
  });

  it("ignores entries without name in array form", () => {
    const input = JSON.stringify([
      { name: "Valid", value: "yes" },
      { value: "no-name" },
      { name: "", value: "empty-name" },
    ]);
    const result = parseNamedList(input);
    expect(result).toEqual([{ name: "Valid", value: "yes" }]);
  });

  it("parses simple object/map format { key: value }", () => {
    const input = JSON.stringify({
      cookieName: "cookieValue",
      anotherCookie: 123,
    });
    const result = parseNamedList(input);
    expect(result).toEqual([
      { name: "cookieName", value: "cookieValue" },
      { name: "anotherCookie", value: "123" },
    ]);
  });

  it("parses object/map with nested objects { key: { value, domain, secure } }", () => {
    const input = JSON.stringify({
      session: {
        value: "session-secret",
        domain: "example.com",
        secure: true,
        httpOnly: true,
      },
      simple: "simple-val",
    });
    const result = parseNamedList(input);
    expect(result).toEqual([
      {
        name: "session",
        value: "session-secret",
        domain: "example.com",
        secure: true,
        httpOnly: true,
      },
      {
        name: "simple",
        value: "simple-val",
      },
    ]);
  });
});

describe("harlitePreflight", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns available: true when execSync succeeds", () => {
    vi.mocked(execSync).mockReturnValue(Buffer.from("harlite 0.1.0"));
    const result = harlitePreflight();
    expect(result.available).toBe(true);
    expect(execSync).toHaveBeenCalled();
  });

  it("returns available: false when execSync throws", () => {
    vi.mocked(execSync).mockImplementation(() => {
      throw new Error("command not found");
    });
    const result = harlitePreflight();
    expect(result.available).toBe(false);
    expect(result.error).toContain("harlite CLI binary not found");
  });
});

describe("importHar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("throws if harlite is not available", () => {
    vi.mocked(execSync).mockImplementation(() => {
      throw new Error("command not found");
    });
    expect(() => importHar("dummy.har", "dummy.db")).toThrow("harlite CLI binary not found");
  });
});

describe("Database operations and redaction", () => {
  beforeAll(() => {
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }

    const db = new Database(tempDbPath);
    db.exec(`
      CREATE TABLE entries (
        id INTEGER PRIMARY KEY,
        method TEXT,
        url TEXT,
        host TEXT,
        path TEXT,
        status INTEGER,
        response_mime_type TEXT,
        response_body_size INTEGER,
        request_body_size INTEGER,
        time_ms INTEGER,
        request_headers TEXT,
        response_headers TEXT,
        request_cookies TEXT,
        response_cookies TEXT,
        query_string TEXT,
        request_body_hash TEXT,
        response_body_hash TEXT,
        is_redirect INTEGER,
        redirect_url TEXT,
        http_version TEXT,
        wait_ms REAL,
        receive_ms REAL,
        tls_version TEXT,
        tls_cert_expiry TEXT
      );

      CREATE TABLE blobs (
        id INTEGER PRIMARY KEY,
        body BLOB
      );
    `);

    // Insert sensitive data to test redaction
    const insert = db.prepare(`
      INSERT INTO entries (
        id, method, url, host, path, status, response_mime_type, response_body_size, request_body_size, time_ms,
        request_headers, response_headers, request_cookies, response_cookies, query_string, request_body_hash, response_body_hash,
        is_redirect, redirect_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insert.run(
      1,
      "POST",
      "https://example.com/api/login?token=supersecret123",
      "example.com",
      "/api/login",
      200,
      "application/json",
      150,
      50,
      45,
      JSON.stringify([
        { name: "Authorization", value: "Bearer secret-token" },
        { name: "Cookie", value: "session=secret-cookie-val; theme=dark" },
        { name: "Content-Type", value: "application/json" },
      ]),
      JSON.stringify([
        { name: "Set-Cookie", value: "session=secret-cookie-val; Path=/; HttpOnly; Secure; SameSite=Lax" },
        { name: "X-API-Key", value: "sensitive-key" },
      ]),
      JSON.stringify([{ name: "session", value: "secret-cookie-val" }]),
      JSON.stringify([{ name: "session", value: "secret-cookie-val" }]),
      JSON.stringify([{ name: "token", value: "supersecret123" }]),
      "req-hash-123",
      "res-hash-456",
      0,
      null,
    );

    // Insert an asset
    insert.run(
      2,
      "GET",
      "https://example.com/static/logo.png",
      "example.com",
      "/static/logo.png",
      200,
      "image/png",
      50000,
      0,
      100,
      null,
      null,
      null,
      null,
      null,
      null,
      "img-hash",
      0,
      null,
    );

    // Insert a redirect
    insert.run(
      3,
      "GET",
      "https://example.com/old-page",
      "example.com",
      "/old-page",
      302,
      "text/html",
      0,
      0,
      10,
      null,
      JSON.stringify([{ name: "Location", value: "https://example.com/new-page" }]),
      null,
      null,
      null,
      null,
      null,
      1,
      "https://example.com/new-page",
    );

    // Insert into blobs
    db.prepare("INSERT INTO blobs (id, body) VALUES (1, ?)").run(Buffer.from("sensitive body content"));

    db.close();
  });

  afterAll(() => {
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  it("redactDb should scrub sensitive headers, cookies, query strings, and clear blobs", () => {
    redactDb(tempDbPath);

    const db = new Database(tempDbPath, { readonly: true });
    const entry = db.prepare("SELECT * FROM entries WHERE id = 1").get() as RedactedEntry;
    const blobsCount = db.prepare("SELECT COUNT(*) as count FROM blobs").get() as { count: number };
    db.close();

    // Verify blobs are deleted
    expect(blobsCount.count).toBe(0);

    // Verify URL query param is redacted
    expect(entry.url).toBe("https://example.com/api/login?token=%5BREDACTED%5D");

    // Verify headers are redacted
    const reqHeaders = JSON.parse(entry.request_headers) as StoredHeader[];
    expect(reqHeaders.find((h) => h.name === "Authorization")?.value).toBe("[REDACTED]");
    expect(reqHeaders.find((h) => h.name === "Cookie")?.value).toBe("session=[REDACTED]; theme=[REDACTED]");
    expect(reqHeaders.find((h) => h.name === "Content-Type")?.value).toBe("application/json");

    const resHeaders = JSON.parse(entry.response_headers) as StoredHeader[];
    expect(resHeaders.find((h) => h.name === "Set-Cookie")?.value).toBe(
      "session=[REDACTED]; Path=/; HttpOnly; Secure; SameSite=Lax",
    );
    expect(resHeaders.find((h) => h.name === "X-API-Key")?.value).toBe("[REDACTED]");

    // Verify cookies are redacted
    const reqCookies = JSON.parse(entry.request_cookies);
    expect(reqCookies[0].value).toBe("[REDACTED]");

    const resCookies = JSON.parse(entry.response_cookies);
    expect(resCookies[0].value).toBe("[REDACTED]");

    // Verify query string is redacted
    const queryString = JSON.parse(entry.query_string);
    expect(queryString[0].value).toBe("[REDACTED]");
  });

  it("queryRequests returns mapped requests", () => {
    const result = queryRequests(tempDbPath);
    expect(result.total).toBe(3);
    expect(result.items).toHaveLength(3);
    expect(result.items[0]).toMatchObject({
      id: "1",
      method: "POST",
      url: "https://example.com/api/login?token=%5BREDACTED%5D",
      host: "example.com",
      path: "/api/login",
      status: 200,
    });
  });

  it("queryCookies returns mapped cookies", () => {
    const result = queryCookies(tempDbPath);
    expect(result.total).toBe(2); // 1 request cookie, 1 response cookie
    expect(result.items[0]).toMatchObject({
      name: "session",
      value: "[REDACTED]",
      isRequestCookie: true,
    });
    expect(result.items[1]).toMatchObject({
      name: "session",
      value: "[REDACTED]",
      isRequestCookie: false,
    });
  });

  it("queryRequests returns request and response payload metadata", () => {
    const result = queryRequests(tempDbPath);
    expect(result.items[0].requestPayload).toMatchObject({
      direction: "request",
      hasBody: true,
      size: 50,
      hash: "req-hash-123",
    });
    expect(result.items[0].responsePayload).toMatchObject({
      direction: "response",
      contentType: "application/json",
      hasBody: true,
      size: 150,
      hash: "res-hash-456",
    });
  });

  describe("searchRequests", () => {
    function insertSearchRequestOverride(values: {
      id: number;
      responseBodySize?: number | null;
      timeMs?: number | null;
    }): () => void {
      const db = new Database(tempDbPath);
      db.prepare(`
        INSERT INTO entries (id, method, url, host, path, status, response_mime_type, response_body_size, time_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        values.id,
        "GET",
        `https://example.com/search-test-${values.id}`,
        "example.com",
        `/search-test-${values.id}`,
        200,
        "text/plain",
        values.responseBodySize ?? null,
        values.timeMs ?? null,
      );
      db.close();

      return () => {
        const cleanupDb = new Database(tempDbPath);
        cleanupDb.prepare("DELETE FROM entries WHERE id = ?").run(values.id);
        cleanupDb.close();
      };
    }

    it("filters requests by method", () => {
      const result = searchRequests(tempDbPath, { method: "POST" });
      expect(result.total).toBe(1);
      expect(result.items[0].id).toBe("1");
    });

    it("filters requests by status range", () => {
      const result = searchRequests(tempDbPath, { statusMin: 300, statusMax: 399 });
      expect(result.total).toBe(1);
      expect(result.items[0].id).toBe("3");
    });

    it("filters requests by size and speed", () => {
      const result = searchRequests(tempDbPath, { slowerThanMs: 40, largerThanBytes: 100 });
      // Request 1 has time_ms = 45, response_body_size = 150
      // Request 2 has time_ms = 100, response_body_size = 50000
      expect(result.total).toBe(2);
    });

    it("treats model-default numeric ranges as no-op filters", () => {
      const cleanup = insertSearchRequestOverride({ id: 99, responseBodySize: null, timeMs: 12 });
      try {
        const result = searchRequests(tempDbPath, { statusMin: 0, statusMax: 999, largerThanBytes: 0 });

        expect(result.items.map((item) => item.id)).toContain("99");
      } finally {
        cleanup();
      }
    });

    it("keeps real size thresholds null-safe", () => {
      const cleanup = insertSearchRequestOverride({ id: 99, responseBodySize: null, timeMs: 12 });
      try {
        const result = searchRequests(tempDbPath, { largerThanBytes: 1 });

        expect(result.items.map((item) => item.id)).not.toContain("99");
        expect(result.total).toBe(2);
      } finally {
        cleanup();
      }
    });

    it("orders metric sorts with null values last", () => {
      const cleanup = insertSearchRequestOverride({ id: 99, responseBodySize: 10, timeMs: null });
      try {
        const result = searchRequests(tempDbPath, { orderBy: "timeMs", order: "asc" }, 1);

        expect(result.items[0].id).toBe("3");
      } finally {
        cleanup();
      }
    });
  });

  describe("getRequestStats", () => {
    it("groups requests by status", () => {
      const result = getRequestStats(tempDbPath, "status");
      expect(result.groupBy).toBe("status");
      expect(result.totals.count).toBe(3);
      expect(result.groups).toHaveLength(2); // status 200, status 302
      expect(result.groups[0].label).toBe("200");
      expect(result.groups[0].count).toBe(2);
    });

    it("groups requests by host", () => {
      const result = getRequestStats(tempDbPath, "host");
      expect(result.groupBy).toBe("host");
      expect(result.groups).toHaveLength(1);
      expect(result.groups[0].label).toBe("example.com");
      expect(result.groups[0].count).toBe(3);
    });
  });
});
