import { NextResponse } from "next/server";
import { getReadyCapture, parseResourceRefSearchParams, readyCaptureErrorResponse } from "@/lib/api/route-helpers";
import { CONFIG } from "@/lib/config";
import { isResourceListCategory, listResourceRefs } from "@/lib/resources/list-resource-refs";
import { resolveResourceRef } from "@/lib/resources/resolve-resource";
import { captureIdSchema } from "@/lib/validation";

export const runtime = "nodejs";

function parsePositiveInt(value: string | null, fallback: number, max: number): number {
  const parsed = value ? Number.parseInt(value, 10) : fallback;
  if (!(Number.isFinite(parsed) && parsed > 0)) return fallback;
  return Math.min(parsed, max);
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    if (category) {
      const captureId = captureIdSchema.parse(searchParams.get("captureId"));
      if (!isResourceListCategory(category)) {
        return NextResponse.json({ error: "Unsupported resource category" }, { status: 400 });
      }

      const readyCapture = getReadyCapture(captureId);
      if (!readyCapture.ok) {
        return readyCaptureErrorResponse(readyCapture);
      }

      const page = parsePositiveInt(searchParams.get("page"), 1, Number.MAX_SAFE_INTEGER);
      const limit = parsePositiveInt(
        searchParams.get("limit"),
        CONFIG.INLINE_RESOURCE_REF_LIMIT,
        CONFIG.MAX_RESOURCE_REF_PAGE_LIMIT,
      );
      return NextResponse.json(listResourceRefs({ captureId, category, page, limit }));
    }

    const parsedRef = parseResourceRefSearchParams(searchParams);
    if (!parsedRef.ok) return parsedRef.response;

    const ref = parsedRef.ref;
    const readyCapture = getReadyCapture(ref.captureId);
    if (!readyCapture.ok) {
      return readyCaptureErrorResponse(readyCapture);
    }

    const detail = resolveResourceRef(ref);

    return NextResponse.json(detail);
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message || "Failed to resolve resource" }, { status: 400 });
  }
}
