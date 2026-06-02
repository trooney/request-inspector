import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getCaptureDir, getMetaPath, writeCaptureFailure, writeMeta } from "./capture-store";

const testCaptureId = "store-test-capture";
const testCaptureDir = path.join(process.cwd(), "captures", testCaptureId);

describe("capture store paths", () => {
  it("rejects path-like capture IDs", () => {
    expect(() => getCaptureDir("../outside")).toThrow("Invalid capture ID.");
    expect(() => getCaptureDir("capture/child")).toThrow("Invalid capture ID.");
  });
});

describe("capture store metadata and failures", () => {
  afterEach(() => {
    fs.rmSync(testCaptureDir, { recursive: true, force: true });
  });

  it("sets failureRef when capture failure is written", () => {
    writeMeta(testCaptureId, {
      targetUrl: "https://example.com",
      status: "failed",
      stage: "Capture failed",
    });
    writeCaptureFailure(testCaptureId, {
      captureId: testCaptureId,
      type: "timeout",
      url: "https://example.com",
      timeoutMs: 30000,
      lastKnownUrl: "https://example.com",
      reason: "Navigation timed out.",
    });

    const meta = JSON.parse(fs.readFileSync(getMetaPath(testCaptureId), "utf-8"));
    expect(meta.failureRef).toBe("failure.json");
  });
});
