/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import { generateObject } from "ai";
import Database from "better-sqlite3";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { curateFocusItems } from "./curate-focus-items";

const mockDir = path.join(__dirname, "temp-capture-curate-test");
const mockDbPath = path.join(mockDir, "capture.db");

vi.mock("../../../captures/capture-store", () => ({
  getCaptureDir: () => mockDir,
  getDbPath: () => mockDbPath,
}));

vi.mock("@ai-sdk/openai", () => ({ openai: () => ({}) }));

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  return { ...actual, generateObject: vi.fn() };
});

type CurateResult = { type: string; items: { title: string; claim?: string; description?: string }[] };
// biome-ignore lint/suspicious/noExplicitAny: tools expose execute() at runtime for tests
const exec = (curateFocusItems as any).execute as (
  input: { candidates: unknown[] },
  opts: { experimental_context: unknown },
) => Promise<CurateResult>;

const reflectionOf = (items: unknown[]) =>
  ({ object: { items } }) as unknown as Awaited<ReturnType<typeof generateObject>>;

const context = { captureId: "active-capture", lens: "performance", role: "developer" };
const candidates = [
  {
    id: "perf-slow-1",
    primaryRef: { captureId: "active-capture", table: "requests", kind: "request", id: "1" },
    lens: "performance",
    reason: "Slow request.",
    metric: "1500 ms",
  },
];

describe("curateFocusItems tool", () => {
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
      "INSERT INTO entries (id, method, url, host, status, response_mime_type, response_body_size, time_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(1, "GET", "https://example.com/", "example.com", 200, "text/html", 2000, 1500);
    db.close();
  });

  afterAll(() => {
    if (fs.existsSync(mockDir)) fs.rmSync(mockDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    vi.mocked(generateObject).mockReset();
  });

  it("falls back to the deterministic baseline when the reflective pass throws", async () => {
    vi.mocked(generateObject).mockRejectedValue(new Error("model down"));

    const result = await exec({ candidates }, { experimental_context: context });

    expect(result.type).toBe("data-findings");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Slow Network Request");
    expect((result.items[0] as { claim?: string }).claim).toBe("Request 1 is slower than expected.");
  });

  it("uses the reflective output when items verify", async () => {
    vi.mocked(generateObject).mockResolvedValue(
      reflectionOf([{ ...candidates[0], title: "Voiced title", description: "Voiced description" }]),
    );

    const result = await exec({ candidates }, { experimental_context: context });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Voiced title");
  });

  it("drops reflective items with unresolvable refs and falls back", async () => {
    vi.mocked(generateObject).mockResolvedValue(
      reflectionOf([
        {
          id: "perf-slow-999",
          title: "Hallucinated",
          description: "Should be dropped",
          primaryRef: { captureId: "active-capture", table: "requests", kind: "request", id: "999" },
          lens: "performance",
          reason: "ghost",
        },
      ]),
    );

    const result = await exec({ candidates }, { experimental_context: context });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Slow Network Request");
  });

  it("drops reflective request items with unsupported blocked labels and falls back", async () => {
    vi.mocked(generateObject).mockResolvedValue(
      reflectionOf([
        {
          ...candidates[0],
          title: "Blocked long pole",
          claim: "req_1 [blocked] is the long pole.",
          description: "req_1 [blocked] transferred the largest response.",
        },
      ]),
    );

    const result = await exec({ candidates }, { experimental_context: context });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Slow Network Request");
    expect(result.items[0].claim).toBe("Request 1 is slower than expected.");
  });
});
