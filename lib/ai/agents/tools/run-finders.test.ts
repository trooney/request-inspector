/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Lens } from "../../../types";
import { runFinders } from "./run-finders";

const mockDir = path.join(__dirname, "temp-capture-runfinders-test");
const mockDbPath = path.join(mockDir, "capture.db");

vi.mock("../../../captures/capture-store", () => ({
  getCaptureDir: () => mockDir,
  getDbPath: () => mockDbPath,
}));

// biome-ignore lint/suspicious/noExplicitAny: tools expose execute() at runtime for tests
const exec = (runFinders as any).execute as (
  input: Record<string, never>,
  opts: { experimental_context: unknown },
) => Promise<{ candidates: unknown[]; offLensCounts: Partial<Record<Lens, number>> }>;

describe("runFinders tool", () => {
  beforeAll(() => {
    if (fs.existsSync(mockDir)) fs.rmSync(mockDir, { recursive: true, force: true });
    fs.mkdirSync(mockDir, { recursive: true });

    const db = new Database(mockDbPath);
    db.exec(`
      CREATE TABLE entries (
        id INTEGER PRIMARY KEY,
        method TEXT, url TEXT, host TEXT, path TEXT, status INTEGER, status_text TEXT,
        response_mime_type TEXT, response_body_size INTEGER, request_body_size INTEGER, time_ms INTEGER,
        request_headers TEXT, response_headers TEXT, request_cookies TEXT, response_cookies TEXT,
        query_string TEXT, request_body_hash TEXT, response_body_hash TEXT, is_redirect INTEGER,
        redirect_url TEXT, http_version TEXT, wait_ms REAL, receive_ms REAL, tls_version TEXT, tls_cert_expiry TEXT
      );
    `);
    const insert = db.prepare(
      "INSERT INTO entries (id, method, url, host, status, response_mime_type, response_body_size, time_ms, response_headers) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    // Main doc on example.com — slow request drives the performance lens.
    insert.run(1, "GET", "https://example.com/", "example.com", 200, "text/html", 2000, 1500, "[]");
    // Third-party tracker drives the privacy lens.
    insert.run(
      2,
      "GET",
      "https://google-analytics.com/collect",
      "google-analytics.com",
      200,
      "text/javascript",
      500,
      40,
      "[]",
    );
    db.close();
  });

  afterAll(() => {
    if (fs.existsSync(mockDir)) fs.rmSync(mockDir, { recursive: true, force: true });
  });

  it("returns candidates for the active lens and offLensCounts for the rest", async () => {
    const context = { captureId: "active-capture", lens: "performance", role: "developer" };

    const result = await exec({}, { experimental_context: context });

    expect(Array.isArray(result.candidates)).toBe(true);
    // The active lens is excluded from offLensCounts.
    expect(result.offLensCounts.performance).toBeUndefined();
    // A non-selected lens with findings is reported.
    expect(result.offLensCounts.privacy).toBeGreaterThan(0);
  });
});
