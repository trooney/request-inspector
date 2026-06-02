import { NextResponse } from "next/server";
import { createCapture, writeCaptureFailure, writeMeta } from "@/lib/captures/capture-store";
import { validatePublicHttpsUrl } from "@/lib/captures/target-url";
import { runCaptureWorker } from "@/lib/captures/worker";
import { appendCaptureLog } from "@/lib/logging/capture-log";
import { CAPTURE_FAILURE_TYPES, CAPTURE_STATUSES } from "@/lib/types";

export const runtime = "nodejs";

function validationError(message: string) {
  return NextResponse.json({ error: { code: "invalid_target_url", field: "url", message } }, { status: 400 });
}

/**
 * BUILD NOTE: Server-side pending approval token/nonce enforcement is deliberately
 * skipped in v1 to limit build time. Approval is enforced by the workflow UI in v1,
 * while direct API hardening is deferred.
 */
export async function POST(req: Request) {
  try {
    const { url } = await req.json();

    if (!url) {
      return validationError("URL is required");
    }

    let parsedUrl: URL;
    try {
      parsedUrl = await validatePublicHttpsUrl(url);
    } catch (err) {
      return validationError((err as Error).message);
    }

    // Create capture record and set to capturing
    const meta = createCapture(parsedUrl.toString());
    const captureId = meta.captureId;
    appendCaptureLog(captureId, "capture.created", {
      targetUrl: parsedUrl.toString(),
    });

    writeMeta(captureId, {
      status: CAPTURE_STATUSES.CAPTURING,
      stage: "Starting browser context...",
    });
    appendCaptureLog(captureId, "capture.stage", {
      status: CAPTURE_STATUSES.CAPTURING,
      stage: "Starting browser context...",
    });

    // Run capture worker in the background (unawaited)
    // This relies on the long-lived local Node.js process.
    runCaptureWorker(captureId, parsedUrl.toString()).catch((err) => {
      console.error(`Background capture worker failed for ${captureId}:`, err);
      appendCaptureLog(captureId, "capture.worker_unhandled_error", {
        error: err instanceof Error ? err.message : String(err),
      });
      writeMeta(captureId, {
        status: CAPTURE_STATUSES.FAILED,
        stage: "Capture failed",
        error: err.message || "An unexpected error occurred during capture.",
      });
      writeCaptureFailure(captureId, {
        captureId,
        type: CAPTURE_FAILURE_TYPES.NAVIGATION_FAILED,
        url: parsedUrl.toString(),
        reason: err.message || "An unexpected error occurred during capture.",
      });
    });

    return NextResponse.json({ captureId, status: CAPTURE_STATUSES.CAPTURING });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: { code: "capture_start_failed", message: (err as Error).message || "Internal server error" } },
      { status: 500 },
    );
  }
}
