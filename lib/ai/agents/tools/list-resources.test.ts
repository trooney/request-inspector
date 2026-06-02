/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { listResources } from "./list-resources";

const mockDir = path.join(__dirname, "temp-capture-list-test");
const mockDbPath = path.join(mockDir, "capture.db");

vi.mock("../../../captures/capture-store", () => ({
  getCaptureDir: () => mockDir,
  getDbPath: () => mockDbPath,
}));

describe("listResources tool", () => {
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
    db.close();
  });

  afterAll(() => {
    if (fs.existsSync(mockDir)) {
      fs.rmSync(mockDir, { recursive: true, force: true });
    }
  });

  it("lists requests correctly", async () => {
    const context = { captureId: "test-capture", lens: "performance", role: "developer" };
    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const result = await (listResources as any).execute(
      { category: "requests", limit: 10 },
      {
        experimental_context: context,
      },
    );

    expect(result.type).toBe("data-resource-refs");
    expect(result.category).toBe("requests");
    expect(result.resources).toHaveLength(1);
    expect(result.resources[0].label).toBe("GET example.com");
    expect(result.resources[0].ref.kind).toBe("request");
  });
});
