/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { searchCookies } from "./search-cookies";

const mockDir = path.join(__dirname, "temp-capture-search-cookies-test");
const mockDbPath = path.join(mockDir, "capture.db");

vi.mock("../../../captures/capture-store", () => ({
  getCaptureDir: () => mockDir,
  getDbPath: () => mockDbPath,
}));

describe("searchCookies tool", () => {
  beforeAll(() => {
    if (fs.existsSync(mockDir)) {
      fs.rmSync(mockDir, { recursive: true, force: true });
    }
    fs.mkdirSync(mockDir, { recursive: true });

    const db = new Database(mockDbPath);
    db.exec(`
      CREATE TABLE entries (
        id INTEGER PRIMARY KEY,
        url TEXT,
        request_cookies TEXT,
        response_cookies TEXT
      );
    `);

    const insert = db.prepare(`
      INSERT INTO entries (id, url, request_cookies, response_cookies)
      VALUES (?, ?, ?, ?)
    `);
    insert.run(
      1,
      "https://example.com/",
      JSON.stringify([{ name: "session", value: "abc", domain: "example.com", secure: true, httpOnly: true }]),
      JSON.stringify([{ name: "tracking", value: "xyz", domain: "ads.example.com", secure: false }]),
    );
    db.close();
  });

  afterAll(() => {
    if (fs.existsSync(mockDir)) {
      fs.rmSync(mockDir, { recursive: true, force: true });
    }
  });

  it("filters cookies by name and direction", async () => {
    const context = { captureId: "active-capture", lens: "privacy", role: "developer" };
    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const result = await (searchCookies as any).execute(
      { nameContains: "session", direction: "request" },
      { experimental_context: context },
    );

    expect(result.type).toBe("data-resource-refs");
    expect(result.category).toBe("cookies");
    expect(result.resources).toHaveLength(1);
    expect(result.resources[0].ref.kind).toBe("cookie");
    expect(result.resources[0].ref.id).toBe("1-req-session");
  });

  it("filters cookies by secure flag", async () => {
    const context = { captureId: "active-capture", lens: "security", role: "developer" };
    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const result = await (searchCookies as any).execute({ secure: false }, { experimental_context: context });

    expect(result.resources).toHaveLength(1);
    expect(result.resources[0].ref.id).toBe("1-res-tracking");
  });

  it("orders cookies by name descending", async () => {
    const context = { captureId: "active-capture", lens: "privacy", role: "developer" };
    // biome-ignore lint/suspicious/noExplicitAny: test environment execution
    const result = await (searchCookies as any).execute(
      { orderBy: "name", order: "desc" },
      { experimental_context: context },
    );

    expect(result.resources.map((r: { ref: { id: string } }) => r.ref.id)).toEqual(["1-res-tracking", "1-req-session"]);
  });
});
