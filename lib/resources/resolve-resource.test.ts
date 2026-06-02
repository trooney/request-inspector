import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDbPath } from "../captures/capture-store";
import { resolveResourceContext, resolveResourceRef, summarizeCaptureEvidence } from "./resolve-resource";

// Mock getDbPath to return our temporary test database path
vi.mock("../captures/capture-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../captures/capture-store")>();
  return {
    ...actual,
    getDbPath: vi.fn(),
  };
});

const tempDbPath = path.join(__dirname, "test-resources.db");

describe("Resource reference validation and context", () => {
  beforeAll(() => {
    // Ensure any leftover file is deleted
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }

    // Create a temporary SQLite database and populate it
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

    // Insert some mock entries
    const insert = db.prepare(`
      INSERT INTO entries (
        id, method, url, host, path, status, response_mime_type, response_body_size, request_body_size, time_ms,
        request_headers, response_headers, request_cookies, response_cookies, request_body_hash, response_body_hash,
        is_redirect, redirect_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // 1. A standard request
    insert.run(
      1,
      "GET",
      "https://example.com/api/users",
      "example.com",
      "/api/users",
      200,
      "application/json",
      150,
      0,
      45,
      JSON.stringify([{ name: "Accept", value: "application/json" }]),
      JSON.stringify([{ name: "Content-Type", value: "application/json" }]),
      JSON.stringify([{ name: "session", value: "123", domain: "example.com" }]),
      null,
      null,
      null,
      0,
      null,
    );

    // 2. A redirect request
    insert.run(
      2,
      "GET",
      "https://example.com/old-path",
      "example.com",
      "/old-path",
      301,
      "text/html",
      0,
      0,
      12,
      null,
      JSON.stringify([{ name: "Location", value: "https://example.com/new-path" }]),
      null,
      null,
      null,
      null,
      1,
      "https://example.com/new-path",
    );

    db.close();

    // Mock getDbPath to return our temp DB path
    vi.mocked(getDbPath).mockReturnValue(tempDbPath);
  });

  afterAll(() => {
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  describe("resolveResourceRef", () => {
    it("resolves a request resource correctly", () => {
      const ref = { captureId: "test-capture", kind: "request" as const, table: "requests" as const, id: "1" };
      const resource = resolveResourceRef(ref);
      expect(resource).toBeDefined();
      expect(resource).toMatchObject({
        id: "1",
        method: "GET",
        url: "https://example.com/api/users",
      });
    });

    it("resolves a cookie resource correctly", () => {
      const ref = {
        captureId: "test-capture",
        kind: "cookie" as const,
        table: "cookies" as const,
        id: "1-req-session",
      };
      const resource = resolveResourceRef(ref);
      expect(resource).toBeDefined();
      expect(resource).toMatchObject({
        id: "1-req-session",
        name: "session",
        value: "123",
      });
    });

    it("throws for invalid kind or table", () => {
      const ref = {
        captureId: "test-capture",
        kind: "invalid" as unknown as "request",
        table: "requests" as const,
        id: "1",
      };
      expect(() => resolveResourceRef(ref)).toThrow("Invalid resource kind/table mapping");
    });

    it("throws for mismatched resource kind and table", () => {
      const ref = { captureId: "test-capture", kind: "request" as const, table: "cookies" as const, id: "1" };
      expect(() => resolveResourceRef(ref)).toThrow("Invalid resource kind/table mapping: request/cookies");
    });

    it("throws for missing resource", () => {
      const ref = { captureId: "test-capture", kind: "request" as const, table: "requests" as const, id: "999" };
      expect(() => resolveResourceRef(ref)).toThrow("Request not found: 999");
    });
  });

  describe("resolveResourceContext", () => {
    it("resolves related headers for a request ref", () => {
      const ref = { captureId: "test-capture", kind: "request" as const, table: "requests" as const, id: "1" };
      const { primary, related } = resolveResourceContext(ref);
      expect(primary).toBeDefined();
      expect(related).toHaveLength(2);
      expect(related[0]).toEqual({ name: "Accept", value: "application/json", direction: "request" });
      expect(related[1]).toEqual({ name: "Content-Type", value: "application/json", direction: "response" });
    });

    it("resolves related cookies by domain", () => {
      const ref = {
        captureId: "test-capture",
        kind: "cookie" as const,
        table: "cookies" as const,
        id: "1-req-session",
      };
      const { primary, related } = resolveResourceContext(ref);
      expect(primary).toBeDefined();
      expect(related).toHaveLength(1);
      expect(related[0]).toMatchObject({ name: "session", value: "123", domain: "example.com" });
    });
  });

  describe("summarizeCaptureEvidence", () => {
    it("returns bounded redacted evidence for broad chat grounding", () => {
      const evidence = summarizeCaptureEvidence("test-capture");

      expect(evidence.requests).toHaveLength(2);
      expect(evidence.requests[0]).toMatchObject({
        id: "1",
        method: "GET",
        url: "https://example.com/api/users",
        host: "example.com",
        status: 200,
      });
      expect(evidence.cookies).toEqual([
        {
          id: "1-req-session",
          name: "session",
          value: "123",
          domain: "example.com",
          path: "",
          httpOnly: false,
          secure: false,
          sameSite: undefined,
          direction: "request",
          requestId: "1",
        },
      ]);
      expect("hosts" in evidence).toBe(false);
    });
  });
});
