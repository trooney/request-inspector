import { NextResponse } from "next/server";
import { getCaptureFailure } from "@/lib/captures/capture-store";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ captureId: string }> }) {
  try {
    const { captureId } = await params;
    const failure = getCaptureFailure(captureId);

    if (!failure) {
      return NextResponse.json({ error: "Failure details not found" }, { status: 404 });
    }

    return NextResponse.json({ failure });
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message || "Failed to load capture failure" }, { status: 400 });
  }
}
