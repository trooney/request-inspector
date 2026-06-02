import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runFindersForLenses } from "./run-finders";

const tempDbPath = path.join(__dirname, "test-finders.db");

describe("runFindersForLenses", () => {
  beforeEach(() => {
    fs.rmSync(tempDbPath, { force: true });
    const db = new Database(tempDbPath);
    db.exec(`
      CREATE TABLE entries (
        id INTEGER PRIMARY KEY,
        url TEXT,
        host TEXT,
        time_ms REAL,
        response_body_size INTEGER,
        response_mime_type TEXT,
        response_headers TEXT,
        response_cookies TEXT,
        status INTEGER,
        status_text TEXT,
        redirect_url TEXT,
        is_redirect INTEGER
      );
    `);

    const insert = db.prepare(`
      INSERT INTO entries (
        id, url, host, time_ms, response_body_size, response_mime_type, response_headers,
        response_cookies, status, status_text, redirect_url, is_redirect
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insert.run(
      1,
      "https://example.com/",
      "example.com",
      12050,
      12000,
      "text/html",
      JSON.stringify([{ name: "Content-Type", value: "text/html" }]),
      JSON.stringify([{ name: "session", value: "[REDACTED]", secure: false, httpOnly: false }]),
      200,
      "OK",
      null,
      0,
    );
    insert.run(
      2,
      "https://google-analytics.com/collect",
      "google-analytics.com",
      80,
      100,
      "image/gif",
      "[]",
      "[]",
      200,
      "OK",
      null,
      0,
    );
    db.close();
  });

  afterEach(() => {
    fs.rmSync(tempDbPath, { force: true });
  });

  it("points missing security headers at the request resource", () => {
    const candidates = runFindersForLenses(tempDbPath, ["security"], "capture-1");
    const missingHeaders = candidates.find((candidate) => candidate.id === "sec-headers-1");

    expect(missingHeaders?.primaryRef).toEqual({
      captureId: "capture-1",
      table: "requests",
      kind: "request",
      id: "1",
    });
  });

  it("returns privacy cookie issue candidates", () => {
    const candidates = runFindersForLenses(tempDbPath, ["privacy"], "capture-1");

    expect(candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "priv-cookie-1-session",
          lens: "privacy",
          primaryRef: { captureId: "capture-1", table: "cookies", kind: "cookie", id: "1-res-session" },
        }),
      ]),
    );
  });

  it("returns timeout-like reliability candidates", () => {
    const candidates = runFindersForLenses(tempDbPath, ["reliability"], "capture-1");

    expect(candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "rel-timeout-like-1",
          lens: "reliability",
          primaryRef: { captureId: "capture-1", table: "requests", kind: "request", id: "1" },
        }),
      ]),
    );
  });
});
