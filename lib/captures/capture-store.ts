import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { CAPTURE_STATUSES, type CaptureFailure, type CaptureMeta, type CaptureSummary } from "../types";
import { assertValidCaptureId } from "./capture-id";

function resolveCapturesRoot(): string {
  const configuredPath = process.env.CAPTURES_PATH?.trim();
  if (!configuredPath) {
    return path.join(/* turbopackIgnore: true */ process.cwd(), "captures");
  }
  if (!path.isAbsolute(configuredPath)) {
    throw new Error("CAPTURES_PATH must be an absolute path.");
  }
  return configuredPath;
}

const CAPTURES_ROOT = resolveCapturesRoot();

function ensureCapturesRoot() {
  if (!fs.existsSync(CAPTURES_ROOT)) {
    fs.mkdirSync(CAPTURES_ROOT, { recursive: true });
  }
}

export function getCaptureDir(captureId: string): string {
  assertValidCaptureId(captureId);

  const captureDir = path.resolve(CAPTURES_ROOT, captureId);
  if (!captureDir.startsWith(`${CAPTURES_ROOT}${path.sep}`)) {
    throw new Error("Invalid capture ID.");
  }

  return captureDir;
}

export function getMetaPath(captureId: string): string {
  return path.join(getCaptureDir(captureId), "meta.json");
}

export function getDbPath(captureId: string): string {
  return path.join(getCaptureDir(captureId), "capture.db");
}

function getFailurePath(captureId: string): string {
  return path.join(getCaptureDir(captureId), "failure.json");
}

function getSummaryPath(captureId: string): string {
  return path.join(getCaptureDir(captureId), "summary.json");
}

function getTranscriptPath(captureId: string): string {
  return path.join(getCaptureDir(captureId), "chat-transcript.json");
}

export function readMeta(captureId: string): CaptureMeta {
  const metaPath = getMetaPath(captureId);
  if (!fs.existsSync(metaPath)) {
    throw new Error(`Capture meta not found for ID: ${captureId}`);
  }
  const content = fs.readFileSync(metaPath, "utf-8");
  return JSON.parse(content);
}

export function writeMeta(captureId: string, meta: Partial<CaptureMeta>): CaptureMeta {
  ensureCapturesRoot();
  const captureDir = getCaptureDir(captureId);
  if (!fs.existsSync(captureDir)) {
    fs.mkdirSync(captureDir, { recursive: true });
  }

  const metaPath = getMetaPath(captureId);
  let current: Partial<CaptureMeta> = {};
  if (fs.existsSync(metaPath)) {
    try {
      current = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
    } catch {
      // ignore malformed meta
    }
  }

  const updated: CaptureMeta = {
    captureId: current.captureId || captureId,
    targetUrl: current.targetUrl || meta.targetUrl || "",
    status: meta.status !== undefined ? meta.status : current.status || CAPTURE_STATUSES.PENDING,
    stage: meta.stage !== undefined ? meta.stage : current.stage || "Pending approval",
    error: meta.error !== undefined ? meta.error : current.error,
    failureRef: meta.failureRef !== undefined ? meta.failureRef : current.failureRef,
    summaryRef: meta.summaryRef !== undefined ? meta.summaryRef : current.summaryRef,
    createdAt: current.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(metaPath, JSON.stringify(updated, null, 2), "utf-8");
  return updated;
}

export function createCapture(targetUrl: string): CaptureMeta {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const seconds = String(now.getSeconds()).padStart(2, "0");

  const timestamp = `${year}-${month}-${day}-${hours}${minutes}${seconds}`;
  const captureId = `${timestamp}-${nanoid(5)}`;

  return writeMeta(captureId, {
    targetUrl,
    status: CAPTURE_STATUSES.PENDING,
    stage: "Pending approval",
  });
}

export function getCaptureFailure(captureId: string): CaptureFailure | null {
  const failurePath = getFailurePath(captureId);
  if (!fs.existsSync(failurePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(failurePath, "utf-8"));
  } catch {
    return null;
  }
}

export function writeCaptureFailure(captureId: string, failure: CaptureFailure): void {
  ensureCapturesRoot();
  const captureDir = getCaptureDir(captureId);
  if (!fs.existsSync(captureDir)) {
    fs.mkdirSync(captureDir, { recursive: true });
  }
  fs.writeFileSync(getFailurePath(captureId), JSON.stringify(failure, null, 2), "utf-8");
  writeMeta(captureId, { failureRef: "failure.json" });
}

export function getCaptureSummary(captureId: string): CaptureSummary | null {
  const summaryPath = getSummaryPath(captureId);
  if (!fs.existsSync(summaryPath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(summaryPath, "utf-8"));
  } catch {
    return null;
  }
}

export function writeCaptureSummary(captureId: string, summary: CaptureSummary): void {
  ensureCapturesRoot();
  const captureDir = getCaptureDir(captureId);
  if (!fs.existsSync(captureDir)) {
    fs.mkdirSync(captureDir, { recursive: true });
  }
  fs.writeFileSync(getSummaryPath(captureId), JSON.stringify(summary, null, 2), "utf-8");
}

export function getCaptureTranscript(captureId: string): unknown[] {
  const transcriptPath = getTranscriptPath(captureId);
  if (!fs.existsSync(transcriptPath)) {
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(transcriptPath, "utf-8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeCaptureTranscript(captureId: string, messages: unknown[]): void {
  ensureCapturesRoot();
  const captureDir = getCaptureDir(captureId);
  if (!fs.existsSync(captureDir)) {
    fs.mkdirSync(captureDir, { recursive: true });
  }
  fs.writeFileSync(getTranscriptPath(captureId), JSON.stringify(messages, null, 2), "utf-8");
}
