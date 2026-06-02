/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { captureStats } from "./capture-stats";

const mockDir = path.join(__dirname, "temp-capture-stats-test");
const mockDbPath = path.join(mockDir, "capture.db");

vi.mock("../../../captures/capture-store", () => ({
  getCaptureDir: () => mockDir,
  getDbPath: () => mockDbPath,
}));

describe("captureStats tool", () => {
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
      INSERT INTO entries (id, method, url, host, path, status, response_mime_type, response_body_size, time_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insert.run(1, "GET", "https://example.com/logo.png", "example.com", "/logo.png", 200, "image/png", 5000, 50);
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
    );
    db.close();
  });

  afterAll(() => {
    if (fs.existsSync(mockDir)) {
      fs.rmSync(mockDir, { recursive: true, force: true });
    }
  });

  it("calculates stats grouped by status", async () => {
    const context = { captureId: "active-capture", lens: "performance", role: "developer" };
    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const result = await (captureStats as any).execute({ groupBy: "status" }, { experimental_context: context });

    expect(result.type).toBe("data-capture-stats");
    expect(result.groupBy).toBe("status");
    expect(result.totals.count).toBe(2);
    expect(result.groups).toHaveLength(2);
    // biome-ignore lint/suspicious/noExplicitAny: test environment mapping
    const labels = result.groups.map((g: any) => g.label);
    expect(labels).toContain("200");
    expect(labels).toContain("401");
  });
});
