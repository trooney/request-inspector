import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDbPath } from "../captures/capture-store";
import type { ResourceRef } from "../types";
import { partitionByRef, verifyResourceRef } from "./verify-refs";

vi.mock("../captures/capture-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../captures/capture-store")>();
  return { ...actual, getDbPath: vi.fn() };
});

const tempDbPath = path.join(__dirname, "test-verify-refs.db");

function requestRef(id: string): ResourceRef {
  return { captureId: "test-capture", table: "requests", kind: "request", id };
}

describe("verify-refs", () => {
  beforeAll(() => {
    if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
    const db = new Database(tempDbPath);
    db.exec(`
      CREATE TABLE entries (
        id INTEGER PRIMARY KEY,
        method TEXT, url TEXT, host TEXT, path TEXT, status INTEGER,
        response_mime_type TEXT, response_body_size INTEGER, request_body_size INTEGER, time_ms INTEGER,
        request_headers TEXT, response_headers TEXT, request_cookies TEXT, response_cookies TEXT,
        request_body_hash TEXT, response_body_hash TEXT, is_redirect INTEGER, redirect_url TEXT,
        http_version TEXT, wait_ms REAL, receive_ms REAL, tls_version TEXT, tls_cert_expiry TEXT
      );
    `);
    db.prepare(
      "INSERT INTO entries (id, method, url, host, path, status, response_mime_type, response_body_size, time_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(1, "GET", "https://example.com/", "example.com", "/", 200, "text/html", 100, 20);
    db.close();
    vi.mocked(getDbPath).mockReturnValue(tempDbPath);
  });

  afterAll(() => {
    if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
  });

  it("returns true for a ref that resolves", () => {
    expect(verifyResourceRef(requestRef("1"))).toBe(true);
  });

  it("returns false for a missing ref", () => {
    expect(verifyResourceRef(requestRef("999"))).toBe(false);
  });

  it("partitions a mixed list into valid and invalid", () => {
    const items = [requestRef("1"), requestRef("999")];
    const { valid, invalid } = partitionByRef(items, (r) => r);
    expect(valid).toEqual([requestRef("1")]);
    expect(invalid).toEqual([requestRef("999")]);
  });
});
