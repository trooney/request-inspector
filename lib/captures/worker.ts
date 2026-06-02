import fs from "node:fs";
import path from "node:path";
import { type Browser, chromium } from "playwright";
import { CONFIG } from "../config";
import { getDb, harlitePreflight, importHar, redactDb } from "../evidence/evidence-db";
import { appendCaptureLog } from "../logging/capture-log";
import { CAPTURE_FAILURE_TYPES, CAPTURE_STATUSES, type CaptureFailure } from "../types";
import { getCaptureDir, getDbPath, writeCaptureFailure, writeCaptureSummary, writeMeta } from "./capture-store";

const NAVIGATION_TIMEOUT_MS = CONFIG.NAVIGATION_TIMEOUT_MS;

export type PageSnapshot = {
  title: string;
  finalUrl: string;
  bodyText: string;
  html: string;
};

function deleteFileIfExists(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  try {
    fs.unlinkSync(filePath);
  } catch {
    // Best effort cleanup only.
  }
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function errorStack(err: unknown): string | undefined {
  return err instanceof Error ? err.stack : undefined;
}

export function getPageUsabilityFailure({
  status,
  bodyText,
  html,
}: {
  status?: number;
  bodyText: string;
  html: string;
}): string | null {
  if (typeof status === "number" && status >= 400) {
    return `HTTP Status Blocked: Received status ${status}`;
  }

  const hasBodyText = bodyText.trim().length > 0;
  const hasInspectableHtml = html.includes("<body") && html.replace(/\s/g, "").length > 120;
  if (!(hasBodyText || hasInspectableHtml)) {
    return "Captured page did not expose a usable rendered body.";
  }

  return null;
}

export function detectChallengeSignals(snapshot: PageSnapshot): string[] {
  const title = snapshot.title.toLowerCase();
  const finalUrl = snapshot.finalUrl.toLowerCase();
  const bodyText = snapshot.bodyText.toLowerCase();
  const signals: string[] = [];

  const checks: Array<[string, boolean]> = [
    ["title:attention-required", title.includes("attention required")],
    ["title:just-a-moment", title.includes("just a moment")],
    ["title:checking-browser", title.includes("checking your browser")],
    ["url:challenge", finalUrl.includes("challenge") || finalUrl.includes("captcha")],
    ["body:cloudflare", bodyText.includes("cloudflare") && bodyText.includes("checking")],
    ["body:captcha", bodyText.includes("captcha") || bodyText.includes("verify you are human")],
    ["body:bot-protection", bodyText.includes("bot protection") || bodyText.includes("automated requests")],
  ];

  for (const [signal, matched] of checks) {
    if (matched) signals.push(signal);
  }

  return signals;
}

export async function runCaptureWorker(captureId: string, url: string): Promise<void> {
  const captureDir = getCaptureDir(captureId);
  const harPath = path.join(captureDir, "capture.har");
  const dbPath = getDbPath(captureId);
  appendCaptureLog(captureId, "capture.worker_started", { url });

  // 1. Preflight check
  const preflight = harlitePreflight();
  if (!preflight.available) {
    const errMsg = preflight.error || "harlite CLI not available";
    appendCaptureLog(captureId, "capture.failed", {
      stage: "Setup failed",
      type: CAPTURE_FAILURE_TYPES.SETUP_FAILED,
      reason: errMsg,
    });
    writeMeta(captureId, {
      status: CAPTURE_STATUSES.FAILED,
      stage: "Setup failed",
      error: errMsg,
    });
    writeCaptureFailure(captureId, {
      captureId,
      type: CAPTURE_FAILURE_TYPES.SETUP_FAILED,
      url,
      reason: errMsg,
    });
    return;
  }

  writeMeta(captureId, {
    status: CAPTURE_STATUSES.CAPTURING,
    stage: "Navigating to target...",
  });
  appendCaptureLog(captureId, "capture.stage", {
    status: CAPTURE_STATUSES.CAPTURING,
    stage: "Navigating to target...",
  });

  let browser: Browser | null = null;
  let pageTitle = "";
  let pageSize = 0;
  let loadTime = 0;
  let status: number | undefined;
  let finalUrl: string | undefined;
  let lastKnownUrl = url;
  const startTime = Date.now();

  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      recordHar: { path: harPath },
      serviceWorkers: "block",
    });

    const page = await context.newPage();
    const response = await page.goto(url, {
      timeout: NAVIGATION_TIMEOUT_MS,
      waitUntil: "load",
    });

    loadTime = Date.now() - startTime;
    finalUrl = page.url();
    lastKnownUrl = finalUrl;

    if (!response) {
      throw new Error("No response received from target URL");
    }

    status = response.status();
    pageTitle = await page.title();
    appendCaptureLog(captureId, "capture.navigation_completed", {
      status,
      finalUrl,
      loadTime,
      title: pageTitle,
    });

    // Settle wait
    writeMeta(captureId, {
      status: CAPTURE_STATUSES.CAPTURING,
      stage: "Waiting for network to settle...",
    });
    appendCaptureLog(captureId, "capture.stage", {
      status: CAPTURE_STATUSES.CAPTURING,
      stage: "Waiting for network to settle...",
    });
    await page.waitForTimeout(2000);

    const snapshot: PageSnapshot = {
      title: pageTitle,
      finalUrl,
      bodyText: (await page.textContent("body").catch(() => "")) || "",
      html: await page.content().catch(() => ""),
    };

    const challengeSignals = detectChallengeSignals(snapshot);
    if (challengeSignals.length > 0) {
      throw new Error(`Bot protection or challenge page detected: ${challengeSignals.join(", ")}`);
    }

    const unusableReason = getPageUsabilityFailure({
      status,
      bodyText: snapshot.bodyText,
      html: snapshot.html,
    });
    if (unusableReason) {
      throw new Error(unusableReason);
    }

    // Close context to flush HAR
    await context.close();
    await browser.close();
    browser = null;
  } catch (err: unknown) {
    if (browser) {
      try {
        await browser.close();
      } catch {
        // ignore
      }
    }

    deleteFileIfExists(harPath);

    // Classify failures
    let failureType: CaptureFailure["type"] = CAPTURE_FAILURE_TYPES.NAVIGATION_FAILED;
    let reason = errorMessage(err, "Navigation failed");

    if (reason.toLowerCase().includes("timeout")) {
      failureType = CAPTURE_FAILURE_TYPES.TIMEOUT;
      reason = `Navigation timed out after ${NAVIGATION_TIMEOUT_MS / 1000} seconds.`;
    } else if (reason.toLowerCase().includes("status 404")) {
      failureType = CAPTURE_FAILURE_TYPES.NOT_FOUND;
      reason = "Target URL returned a 404 Not Found status.";
    } else if (reason.toLowerCase().includes("status")) {
      failureType = CAPTURE_FAILURE_TYPES.HTTP_STATUS_BLOCKED;
    } else if (
      reason.toLowerCase().includes("ssl") ||
      reason.toLowerCase().includes("cert") ||
      reason.toLowerCase().includes("net::")
    ) {
      failureType = CAPTURE_FAILURE_TYPES.SSL_OR_NETWORK_ERROR;
      reason = "SSL handshake or network connection failed.";
    } else if (
      reason.toLowerCase().includes("challenge") ||
      reason.toLowerCase().includes("cloudflare") ||
      pageTitle.toLowerCase().includes("attention required")
    ) {
      failureType = CAPTURE_FAILURE_TYPES.CHALLENGE_OR_BOT_PROTECTION;
      reason = "Bot protection or challenge page detected.";
    }

    writeMeta(captureId, {
      status: CAPTURE_STATUSES.FAILED,
      stage: "Capture failed",
      error: reason,
    });
    appendCaptureLog(captureId, "capture.failed", {
      stage: "Capture failed",
      type: failureType,
      reason,
      finalUrl,
      status,
      lastKnownUrl,
    });

    writeCaptureFailure(captureId, {
      captureId,
      type: failureType,
      url,
      finalUrl,
      status,
      timeoutMs: failureType === CAPTURE_FAILURE_TYPES.TIMEOUT ? NAVIGATION_TIMEOUT_MS : undefined,
      lastKnownUrl,
      reason,
      details: errorStack(err),
    });
    return;
  }

  // 2. Import HAR
  writeMeta(captureId, {
    status: CAPTURE_STATUSES.IMPORTING,
    stage: "Importing network archive...",
  });
  appendCaptureLog(captureId, "capture.stage", {
    status: CAPTURE_STATUSES.IMPORTING,
    stage: "Importing network archive...",
  });

  try {
    importHar(harPath, dbPath);
    appendCaptureLog(captureId, "capture.import_completed", {
      harPath: path.relative(captureDir, harPath),
      dbPath: path.relative(captureDir, dbPath),
    });
  } catch (err: unknown) {
    const reason = errorMessage(err, "Failed to import HAR file.");
    deleteFileIfExists(harPath);
    deleteFileIfExists(dbPath);
    writeMeta(captureId, {
      status: CAPTURE_STATUSES.FAILED,
      stage: "Import failed",
      error: reason,
    });
    appendCaptureLog(captureId, "capture.failed", {
      stage: "Import failed",
      type: CAPTURE_FAILURE_TYPES.SETUP_FAILED,
      reason,
    });
    writeCaptureFailure(captureId, {
      captureId,
      type: CAPTURE_FAILURE_TYPES.SETUP_FAILED,
      url,
      reason,
    });
    return;
  }

  // 3. Redact Database
  writeMeta(captureId, {
    status: CAPTURE_STATUSES.IMPORTING,
    stage: "Redacting sensitive data...",
  });
  appendCaptureLog(captureId, "capture.stage", {
    status: CAPTURE_STATUSES.IMPORTING,
    stage: "Redacting sensitive data...",
  });

  try {
    redactDb(dbPath);
    appendCaptureLog(captureId, "capture.redaction_completed");
  } catch (err: unknown) {
    const reason = errorMessage(err, "Failed to redact database.");
    deleteFileIfExists(dbPath);
    writeMeta(captureId, {
      status: CAPTURE_STATUSES.FAILED,
      stage: "Redaction failed",
      error: reason,
    });
    appendCaptureLog(captureId, "capture.failed", {
      stage: "Redaction failed",
      type: CAPTURE_FAILURE_TYPES.SETUP_FAILED,
      reason,
    });
    writeCaptureFailure(captureId, {
      captureId,
      type: CAPTURE_FAILURE_TYPES.SETUP_FAILED,
      url,
      reason,
    });
    return;
  }

  // 4. Compute Summary & Metadata
  try {
    const db = getDb(dbPath);
    const totalRequestsRow = db.prepare("SELECT COUNT(*) as count FROM entries").get() as { count: number };
    const totalCookiesRow = db
      .prepare(`
      SELECT COUNT(*) as count FROM (
        SELECT DISTINCT request_cookies FROM entries WHERE request_cookies IS NOT NULL AND request_cookies != '[]'
        UNION
        SELECT DISTINCT response_cookies FROM entries WHERE response_cookies IS NOT NULL AND response_cookies != '[]'
      )
    `)
      .get() as { count: number };
    const totalHostsRow = db.prepare("SELECT COUNT(DISTINCT host) as count FROM entries").get() as { count: number };
    const totalSizeRow = db.prepare("SELECT SUM(response_body_size) as size FROM entries").get() as { size: number };

    db.close();

    pageSize = totalSizeRow.size || 0;

    // Guess vertical category based on domain TLD/known domain heuristic
    let verticalCategory = "General";
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      if (host.endsWith(".gov")) {
        verticalCategory = "Government";
      } else if (host.endsWith(".edu")) {
        verticalCategory = "Education";
      } else if (host.includes("github.com") || host.includes("gitlab.com") || host.includes("npm")) {
        verticalCategory = "Developer Tools";
      } else if (host.includes("google.com") || host.includes("bing.com")) {
        verticalCategory = "Search Engine";
      } else if (host.includes("amazon.com") || host.includes("shopify.com")) {
        verticalCategory = "E-Commerce";
      }
    } catch {
      // ignore
    }

    writeCaptureSummary(captureId, {
      captureId,
      targetUrl: url,
      siteName: (() => {
        try {
          return new URL(url).hostname.replace(/^www\./i, "");
        } catch {
          return pageTitle || url;
        }
      })(),
      pageSize,
      loadTime,
      verticalCategory,
      totalRequests: totalRequestsRow.count,
      totalCookies: totalCookiesRow.count,
      totalHosts: totalHostsRow.count,
    });

    writeMeta(captureId, {
      status: CAPTURE_STATUSES.READY,
      stage: "Capture complete",
      summaryRef: "summary.json",
    });
    appendCaptureLog(captureId, "capture.ready", {
      totalRequests: totalRequestsRow.count,
      totalCookies: totalCookiesRow.count,
      totalHosts: totalHostsRow.count,
      pageSize,
      loadTime,
    });
  } catch (err: unknown) {
    const reason = errorMessage(err, "Failed to generate capture summary.");
    writeMeta(captureId, {
      status: CAPTURE_STATUSES.FAILED,
      stage: "Metadata generation failed",
      error: reason,
    });
    appendCaptureLog(captureId, "capture.failed", {
      stage: "Metadata generation failed",
      type: CAPTURE_FAILURE_TYPES.SETUP_FAILED,
      reason,
    });
    writeCaptureFailure(captureId, {
      captureId,
      type: CAPTURE_FAILURE_TYPES.SETUP_FAILED,
      url,
      reason,
    });
  }
}
