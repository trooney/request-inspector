import { z } from "zod";
import { hydrateResourceRef, resolveResourceContext } from "../../../resources/resolve-resource";
import { verifyResourceRef } from "../../../resources/verify-refs";
import { modelResourceRefSchema, type resourceRefSchema } from "../../../validation";
import { defineInspectorTool } from "./define-inspector-tool";

type ResolvedResourceContext = ReturnType<typeof resolveResourceContext>;
type InspectResourceResult =
  | {
      type: "data-resource-error";
      ref: z.infer<typeof resourceRefSchema>;
      error: string;
    }
  | {
      type: "data-resource-detail";
      ref: z.infer<typeof resourceRefSchema>;
      primary: ResolvedResourceContext["primary"];
      related: ResolvedResourceContext["related"];
    };

export const inspectResource = defineInspectorTool({
  name: "inspectResource",
  description: "Drill into one resource with existing resolver context to get detailed primary and related evidence.",
  inputSchema: z.object({
    ref: modelResourceRefSchema,
  }),
  logInput: ({ ref }) => ({ ref }),
  logOutput: (result: InspectResourceResult) => {
    if (result.type === "data-resource-error") {
      return { ref: result.ref, found: false };
    }
    return { ref: result.ref, primaryId: result.ref.id, relatedCount: result.related.length };
  },
  execute: async ({ ref: modelRef }, context) => {
    // The model supplies only { kind, id }; bind it to the active capture here so a bad
    // captureId can never be expressed.
    const ref = hydrateResourceRef(modelRef, context.captureId);

    // Return a structured error rather than throwing so the model can self-correct mid-loop.
    if (!verifyResourceRef(ref)) {
      return {
        type: "data-resource-error" as const,
        ref,
        error:
          "Resource not found in this capture. Use an id returned by listResources, searchRequests, or searchCookies — do not guess ids.",
      };
    }

    const { primary, related } = resolveResourceContext(ref);
    return {
      type: "data-resource-detail" as const,
      ref,
      primary,
      related,
    };
  },
});
