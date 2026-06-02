import { NextResponse } from "next/server";
import { getReadyCapture, parseResourceRefSearchParams, readyCaptureErrorResponse } from "@/lib/api/route-helpers";
import { resolveResourceContext } from "@/lib/resources/resolve-resource";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const parsedRef = parseResourceRefSearchParams(searchParams);
    if (!parsedRef.ok) return parsedRef.response;

    const ref = parsedRef.ref;
    const readyCapture = getReadyCapture(ref.captureId);
    if (!readyCapture.ok) {
      return readyCaptureErrorResponse(readyCapture);
    }

    const { primary, related } = resolveResourceContext(ref);

    return NextResponse.json({
      primary,
      related,
      redactionStatus: "Sensitive headers, cookie values, query-string secrets, and raw bodies are redacted.",
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: (err as Error).message || "Failed to resolve resource context" },
      { status: 400 },
    );
  }
}
