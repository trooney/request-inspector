/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inspectResource } from "./inspect-resource";

const mockDir = path.join(__dirname, "temp-capture-inspect-test");
const mockDbPath = path.join(mockDir, "capture.db");

vi.mock("../../../captures/capture-store", () => ({
  getCaptureDir: () => mockDir,
  getDbPath: () => mockDbPath,
}));

describe("inspectResource tool", () => {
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

  it("binds the model ref to the active capture", async () => {
    const context = { captureId: "active-capture", lens: "performance", role: "developer" };
    const ref = { kind: "request" as const, id: "1" };

    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const result = await (inspectResource as any).execute({ ref }, { experimental_context: context });

    expect(result.type).toBe("data-resource-detail");
    expect(result.ref).toEqual({ captureId: "active-capture", table: "requests", kind: "request", id: "1" });
    expect(result.primary).toMatchObject({
      id: "1",
      method: "GET",
      url: "https://example.com/logo.png",
    });
  });

  it("returns a structured error instead of throwing for a missing ref", async () => {
    const context = { captureId: "active-capture", lens: "performance", role: "developer" };
    const ref = { kind: "request" as const, id: "999" };

    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const result = await (inspectResource as any).execute({ ref }, { experimental_context: context });

    expect(result.type).toBe("data-resource-error");
    expect(result.ref).toEqual({ captureId: "active-capture", table: "requests", kind: "request", id: "999" });
    expect(result.error).toMatch(/not found/i);
  });
});
