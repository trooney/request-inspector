import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { chromium } from "playwright";

const checks = [];

function pass(name, detail) {
  checks.push({ name, ok: true, detail });
}

function fail(name, detail) {
  checks.push({ name, ok: false, detail });
}

function assertEnv(name) {
  if (process.env[name]?.trim()) {
    pass(name, "set");
  } else {
    fail(name, "missing");
  }
}

function checkHarlite() {
  const harlitePath = process.env.HARLITE_PATH?.trim() || "harlite";
  try {
    const version = execFileSync(harlitePath, ["--version"], { encoding: "utf8" }).trim();
    pass("harlite", `${harlitePath} (${version})`);
  } catch (err) {
    fail("harlite", `could not run ${harlitePath}: ${err.message}`);
  }
}

function checkCapturesPath() {
  const configuredPath = process.env.CAPTURES_PATH?.trim();
  if (configuredPath && !path.isAbsolute(configuredPath)) {
    fail("CAPTURES_PATH", "must be an absolute path when set");
    return;
  }
  const capturesPath = configuredPath || path.join(process.cwd(), "captures");
  try {
    fs.mkdirSync(capturesPath, { recursive: true });
    const probePath = path.join(capturesPath, `.preflight-${process.pid}.tmp`);
    fs.writeFileSync(probePath, "ok", "utf8");
    fs.unlinkSync(probePath);
    pass("CAPTURES_PATH", capturesPath);
  } catch (err) {
    fail("CAPTURES_PATH", `not writable: ${err.message}`);
  }
}

function checkSqlite() {
  const dbPath = path.join(os.tmpdir(), `request-inspector-preflight-${process.pid}.db`);
  try {
    const db = new Database(dbPath);
    db.exec("CREATE TABLE preflight (id INTEGER PRIMARY KEY, value TEXT)");
    db.prepare("INSERT INTO preflight (value) VALUES (?)").run("ok");
    const row = db.prepare("SELECT value FROM preflight WHERE id = 1").get();
    db.close();
    fs.rmSync(dbPath, { force: true });

    if (row?.value === "ok") {
      pass("better-sqlite3", "opened writable temp database");
    } else {
      fail("better-sqlite3", "unexpected readback result");
    }
  } catch (err) {
    fail("better-sqlite3", err.message);
  }
}

async function checkPlaywright() {
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto("data:text/html,<title>preflight</title><main>ok</main>");
    const title = await page.title();
    if (title === "preflight") {
      pass("playwright", "Chromium launched");
    } else {
      fail("playwright", `unexpected page title: ${title}`);
    }
  } catch (err) {
    fail("playwright", err.message);
  } finally {
    await browser?.close().catch(() => {});
  }
}

assertEnv("OPENAI_API_KEY");
checkHarlite();
checkCapturesPath();
checkSqlite();
await checkPlaywright();

for (const check of checks) {
  const prefix = check.ok ? "ok" : "fail";
  console.log(`${prefix} ${check.name}: ${check.detail}`);
}

if (checks.some((check) => !check.ok)) {
  process.exitCode = 1;
}
