import { z } from "zod";
import { getDbPath } from "../../../captures/capture-store";
import { LENSES } from "../../../constants";
import { runFindersForLenses } from "../../../finders/run-finders";
import type { Lens } from "../../../types";
import { defineInspectorTool } from "./define-inspector-tool";

const ALL_LENSES: Lens[] = [LENSES.PERFORMANCE, LENSES.SECURITY, LENSES.RELIABILITY, LENSES.PRIVACY];
type RunFindersResult = {
  candidates: ReturnType<typeof runFindersForLenses>;
  offLensCounts: Partial<Record<Lens, number>>;
};

export const runFinders = defineInspectorTool({
  name: "runFinders",
  description: "Run deterministic finders for the active lens to get candidate findings.",
  inputSchema: z.object({}),
  logInput: (_, context) => ({ lens: context.lens }),
  logOutput: (result: RunFindersResult) => ({
    candidateCount: result.candidates.length,
    offLensCounts: result.offLensCounts,
  }),
  execute: async (_, context) => {
    const dbPath = getDbPath(context.captureId);
    const candidates = runFindersForLenses(dbPath, [context.lens], context.captureId);

    // Count findings for other lens options so the model can offer a nudge.
    const offLenses = ALL_LENSES.filter((l) => l !== context.lens);
    const offLensCounts: Partial<Record<Lens, number>> = {};
    if (offLenses.length > 0) {
      const offCandidates = runFindersForLenses(dbPath, offLenses, context.captureId);
      for (const c of offCandidates) {
        offLensCounts[c.lens] = (offLensCounts[c.lens] ?? 0) + 1;
      }
    }

    return { candidates, offLensCounts };
  },
});
