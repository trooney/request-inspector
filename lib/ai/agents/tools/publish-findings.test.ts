/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { modelPublishedFindingSchema } from "./context";
import { publishFindings } from "./publish-findings";

const mockDir = path.join(__dirname, "temp-capture-publish-findings-test");
const mockDbPath = path.join(mockDir, "capture.db");

vi.mock("../../../captures/capture-store", () => ({
  getCaptureDir: () => mockDir,
  getDbPath: () => mockDbPath,
}));

// biome-ignore lint/suspicious/noExplicitAny: tools expose execute() at runtime for tests
const exec = (publishFindings as any).execute as (
  input: { findings: unknown[] },
  opts: { experimental_context: unknown },
) => Promise<{ type: string; items: { title: string; supportingRefs: unknown[] }[] }>;

const context = { captureId: "active-capture", lens: "performance", role: "developer" };
const validRef = { kind: "request", id: "1" };
const invalidRef = { kind: "request", id: "999" };
const hydratedValidRef = { captureId: "active-capture", table: "requests", kind: "request", id: "1" };
const validFinding = {
  id: "finding-1",
  title: "Slow request",
  claim: "Request 1 is slower than expected.",
  primaryRef: validRef,
  supportingRefs: [],
  lens: "performance",
  reason: "Request 1 took 1500 ms.",
  metric: "1500 ms",
};

describe("publishFindings tool", () => {
  beforeAll(() => {
    if (fs.existsSync(mockDir)) fs.rmSync(mockDir, { recursive: true, force: true });
    fs.mkdirSync(mockDir, { recursive: true });

    const db = new Database(mockDbPath);
    db.exec(`
      CREATE TABLE entries (
        id INTEGER PRIMARY KEY,
        method TEXT, url TEXT, host TEXT, path TEXT, status INTEGER,
        response_mime_type TEXT, response_body_size INTEGER, request_body_size INTEGER, time_ms INTEGER,
        request_headers TEXT, response_headers TEXT, request_cookies TEXT, response_cookies TEXT,
        query_string TEXT, request_body_hash TEXT, response_body_hash TEXT, is_redirect INTEGER,
        redirect_url TEXT, http_version TEXT, wait_ms REAL, receive_ms REAL, tls_version TEXT, tls_cert_expiry TEXT
      );
    `);
    db.prepare(
      "INSERT INTO entries (id, method, url, host, path, status, response_mime_type, response_body_size, time_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(1, "GET", "https://example.com/app.js", "example.com", "/app.js", 200, "text/javascript", 5000, 1500);
    db.close();
  });

  afterAll(() => {
    if (fs.existsSync(mockDir)) fs.rmSync(mockDir, { recursive: true, force: true });
  });

  it("emits valid findings as data-findings", async () => {
    const result = await exec({ findings: [validFinding] }, { experimental_context: context });

    expect(result.type).toBe("data-findings");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Slow request");
  });

  it("drops findings with invalid primary refs", async () => {
    const result = await exec(
      { findings: [{ ...validFinding, id: "ghost", primaryRef: invalidRef }] },
      { experimental_context: context },
    );

    expect(result.items).toHaveLength(0);
  });

  it("binds primary refs to the active capture regardless of any stray captureId", async () => {
    const result = await exec(
      {
        findings: [
          { ...validFinding, id: "strayed", primaryRef: { captureId: "other-capture", kind: "request", id: "1" } },
        ],
      },
      { experimental_context: context },
    );

    expect(result.items).toHaveLength(1);
    expect((result.items[0] as unknown as { primaryRef: { captureId: string } }).primaryRef.captureId).toBe(
      "active-capture",
    );
  });

  it("drops invalid supporting refs while keeping the finding", async () => {
    const result = await exec(
      { findings: [{ ...validFinding, supportingRefs: [validRef, invalidRef] }] },
      { experimental_context: context },
    );

    expect(result.items).toHaveLength(1);
    expect(result.items[0].supportingRefs).toEqual([hydratedValidRef]);
  });

  it("reuses lensSchema for finding validation", () => {
    expect(modelPublishedFindingSchema.safeParse(validFinding).success).toBe(true);
    expect(modelPublishedFindingSchema.safeParse({ ...validFinding, lens: "made-up-lens" }).success).toBe(false);
  });
});
