import { NextResponse } from "next/server";
import { readMeta } from "@/lib/captures/capture-store";
import { CAPTURE_STATUSES, type CaptureMeta, type ResourceRef } from "@/lib/types";
import { resourceRefSchema } from "@/lib/validation";

export type ReadyCaptureResult = { ok: true; meta: CaptureMeta } | { ok: false; message: string; status: 400 | 409 };

export function getReadyCapture(captureId: string): ReadyCaptureResult {
  try {
    const meta = readMeta(captureId);
    if (meta.status !== CAPTURE_STATUSES.READY) {
      return { ok: false, message: "Capture is not ready.", status: 409 };
    }
    return { ok: true, meta };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Failed to load capture.",
      status: 400,
    };
  }
}

export function readyCaptureErrorResponse(result: Extract<ReadyCaptureResult, { ok: false }>) {
  return NextResponse.json({ error: result.message }, { status: result.status });
}

export function parseResourceRefSearchParams(
  searchParams: URLSearchParams,
): { ok: true; ref: ResourceRef } | { ok: false; response: NextResponse } {
  const parseResult = resourceRefSchema.safeParse({
    captureId: searchParams.get("captureId"),
    table: searchParams.get("table"),
    kind: searchParams.get("kind"),
    id: searchParams.get("id"),
  });

  if (!parseResult.success) {
    return { ok: false, response: NextResponse.json({ error: "Missing required parameters" }, { status: 400 }) };
  }

  return { ok: true, ref: parseResult.data };
}
