import fs from "node:fs";
import type { NextRequest } from "next/server";
import { getMetaPath, readMeta } from "@/lib/captures/capture-store";
import { CAPTURE_STATUSES } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: NextRequest, { params }: { params: Promise<{ captureId: string }> }) {
  const { captureId } = await params;
  let metaPath: string;
  try {
    metaPath = getMetaPath(captureId);
  } catch (err: unknown) {
    return new Response(JSON.stringify({ error: (err as Error).message || "Invalid capture ID" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!fs.existsSync(metaPath)) {
    return new Response(JSON.stringify({ error: "Capture not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      // Send initial status
      try {
        const meta = readMeta(captureId);
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(meta)}\n\n`));
        if (meta.status === CAPTURE_STATUSES.READY || meta.status === CAPTURE_STATUSES.FAILED) {
          controller.close();
          return;
        }
      } catch (err) {
        controller.error(err);
        return;
      }

      // Watch meta.json for changes
      const watcher = fs.watch(metaPath, (eventType) => {
        if (eventType === "change") {
          try {
            const meta = readMeta(captureId);
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(meta)}\n\n`));
            if (meta.status === CAPTURE_STATUSES.READY || meta.status === CAPTURE_STATUSES.FAILED) {
              watcher.close();
              controller.close();
            }
          } catch (err) {
            watcher.close();
            controller.error(err);
          }
        }
      });

      // Clean up watcher on close
      req.signal.addEventListener("abort", () => {
        watcher.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
