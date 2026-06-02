import { NextResponse } from "next/server";
import { getReadyCapture, readyCaptureErrorResponse } from "@/lib/api/route-helpers";
import { getCaptureTranscript } from "@/lib/captures/capture-store";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ captureId: string }> }) {
  try {
    const { captureId } = await params;
    const readyCapture = getReadyCapture(captureId);
    if (!readyCapture.ok) {
      return readyCaptureErrorResponse(readyCapture);
    }

    return NextResponse.json({ messages: getCaptureTranscript(captureId) });
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message || "Failed to load capture transcript" }, { status: 400 });
  }
}
