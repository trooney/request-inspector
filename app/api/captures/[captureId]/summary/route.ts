import { NextResponse } from "next/server";
import { getReadyCapture, readyCaptureErrorResponse } from "@/lib/api/route-helpers";
import { getCaptureSummary } from "@/lib/captures/capture-store";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ captureId: string }> }) {
  try {
    const { captureId } = await params;
    const readyCapture = getReadyCapture(captureId);
    if (!readyCapture.ok) {
      return readyCaptureErrorResponse(readyCapture);
    }

    const summary = getCaptureSummary(captureId);

    if (!summary) {
      return NextResponse.json({ error: "Summary not found" }, { status: 404 });
    }

    return NextResponse.json({ summary });
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message || "Failed to load capture summary" }, { status: 400 });
  }
}
