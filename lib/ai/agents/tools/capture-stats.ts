import { z } from "zod";
import { getDbPath } from "../../../captures/capture-store";
import { CONFIG } from "../../../config";
import { getRequestStats } from "../../../evidence/evidence-db";
import { defineInspectorTool } from "./define-inspector-tool";

type CaptureStatsResult = ReturnType<typeof getRequestStats>;

export const captureStats = defineInspectorTool({
  name: "captureStats",
  description: "Get request counts and grouped breakdowns of captured network evidence.",
  inputSchema: z.object({
    groupBy: z.enum(["status", "host", "mime"]),
    limit: z.number().min(1).max(CONFIG.MAX_STATS_LIMIT).optional(),
  }),
  logInput: ({ groupBy, limit: inputLimit }) => ({ groupBy, limit: inputLimit }),
  logOutput: (result: CaptureStatsResult, { groupBy }) => ({ groupBy, groupCount: result.groups.length }),
  execute: async ({ groupBy, limit: inputLimit }, context) => {
    const captureId = context.captureId;
    const limit = inputLimit ?? CONFIG.DEFAULT_STATS_LIMIT;
    const dbPath = getDbPath(captureId);
    return getRequestStats(dbPath, groupBy, limit);
  },
});
