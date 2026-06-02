/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { searchRequests } from "./search-requests";

const mockDir = path.join(__dirname, "temp-capture-search-test");
const mockDbPath = path.join(mockDir, "capture.db");

vi.mock("../../../captures/capture-store", () => ({
  getCaptureDir: () => mockDir,
  getDbPath: () => mockDbPath,
}));

describe("searchRequests tool", () => {
  beforeAll(() => {
    if (fs.existsSync(mockDir)) {
      fs.rmSync(mockDir, { recursive: true, force: true });
    }
    fs.mkdirSync(mockDir, { recursive: true });

    const db = new Database(mockDbPath);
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
    `);

    const insert = db.prepare(`
      INSERT INTO entries (
        id, method, url, host, path, status, response_mime_type, response_body_size, time_ms, request_cookies
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insert.run(1, "GET", "https://example.com/logo.png", "example.com", "/logo.png", 200, "image/png", 5000, 50, null);
    insert.run(
      2,
      "POST",
      "https://example.com/api/login",
      "example.com",
      "/api/login",
      401,
      "application/json",
      120,
      10,
      JSON.stringify([{ name: "session", value: "redacted" }]),
    );
    insert.run(
      3,
      "GET",
      "https://example.com/unknown-size",
      "example.com",
      "/unknown-size",
      200,
      "text/plain",
      null,
      null,
      JSON.stringify([]),
    );
    db.close();
  });

  afterAll(() => {
    if (fs.existsSync(mockDir)) {
      fs.rmSync(mockDir, { recursive: true, force: true });
    }
  });

  it("searches requests by method and statusMin", async () => {
    const context = { captureId: "active-capture", lens: "performance", role: "developer" };
    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const result = await (searchRequests as any).execute(
      { method: "POST", statusMin: 400 },
      {
        experimental_context: context,
      },
    );

    expect(result.type).toBe("data-resource-refs");
    expect(result.category).toBe("requests");
    expect(result.resources).toHaveLength(1);
    expect(result.resources[0].ref.id).toBe("2");
    expect(result.resources[0].label).toBe("POST https://example.com/api/login");
    expect(result.resources[0].sublabel).toContain("10 ms");
    expect(result.resources[0].request).toMatchObject({
      id: "req_2",
      url: "https://example.com/api/login",
      timeMs: 10,
      timeLabel: "10 ms",
      size: 120,
      sizeLabel: "120 B",
    });
  });

  it("orders results by size ascending with null values last", async () => {
    const context = { captureId: "active-capture", lens: "performance", role: "developer" };
    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const result = await (searchRequests as any).execute(
      { orderBy: "size", order: "asc" },
      { experimental_context: context },
    );

    expect(result.resources.map((r: { ref: { id: string } }) => r.ref.id)).toEqual(["2", "1", "3"]);
  });

  it("titles fastest and slowest request searches from the sort intent", async () => {
    const context = { captureId: "active-capture", lens: "performance", role: "developer" };
    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const fastest = await (searchRequests as any).execute(
      { orderBy: "timeMs", order: "asc", limit: 1 },
      { experimental_context: context },
    );
    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const slowest = await (searchRequests as any).execute(
      { orderBy: "timeMs", order: "desc", limit: 1 },
      { experimental_context: context },
    );

    expect(fastest.title).toBe("Fastest request");
    expect(fastest.resources[0].ref.id).toBe("2");
    expect(slowest.title).toBe("Slowest request");
    expect(slowest.resources[0].ref.id).toBe("1");
  });

  it("filters to cookie-bearing requests", async () => {
    const context = { captureId: "active-capture", lens: "performance", role: "developer" };
    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const result = await (searchRequests as any).execute(
      { hasCookies: true, orderBy: "timeMs", order: "desc" },
      { experimental_context: context },
    );

    expect(result.resources.map((r: { ref: { id: string } }) => r.ref.id)).toEqual(["2"]);
  });
});
