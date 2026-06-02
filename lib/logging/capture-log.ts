import fs from "node:fs";
import path from "node:path";
import { getCaptureDir } from "../captures/capture-store";
import { sanitizeValue } from "./log-sanitizer";

export { summarizeForLog } from "./log-sanitizer";

export function appendCaptureLog(captureId: string, type: string, data: Record<string, unknown> = {}): void {
  const logsDir = path.join(getCaptureDir(captureId), "logs");
  fs.mkdirSync(logsDir, { recursive: true });

  const eventsPath = path.join(logsDir, "events.jsonl");
  const event = sanitizeValue({
    sequence: nextSequence(eventsPath),
    timestamp: new Date().toISOString(),
    captureId,
    type,
    data,
  });

  fs.appendFileSync(eventsPath, `${JSON.stringify(event)}\n`, "utf-8");
}

function nextSequence(eventsPath: string): number {
  if (!fs.existsSync(eventsPath)) {
    return 1;
  }

  const lines = fs.readFileSync(eventsPath, "utf-8").trim().split("\n").filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      const parsed = JSON.parse(lines[index] || "{}") as { sequence?: unknown };
      if (typeof parsed.sequence === "number") {
        return parsed.sequence + 1;
      }
    } catch {
      // Keep scanning for the last valid event.
    }
  }
  return 1;
}
