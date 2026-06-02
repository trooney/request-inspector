import { z } from "zod";
import { hydrateResourceRef } from "../../../resources/resolve-resource";
import type { PublishedFinding } from "../../../types";
import { modelPublishedFindingSchema } from "./context";
import { defineInspectorTool } from "./define-inspector-tool";
import { filterPublishedFindingsForCapture } from "./filter-published-findings";

type PublishFindingsInput = {
  findings: z.infer<typeof modelPublishedFindingSchema>[];
};

type PublishFindingsResult = {
  type: "data-findings";
  items: PublishedFinding[];
};

export const publishFindings = defineInspectorTool({
  name: "publishFindings",
  description:
    "Publish 2-4 evidence-backed findings after a multi-step investigation. " +
    "Use this to present conclusions as an inline findings block instead of markdown bullets.",
  inputSchema: z.object({
    findings: z.array(modelPublishedFindingSchema).min(1).max(4),
  }),
  logInput: ({ findings }: PublishFindingsInput) => ({
    inputCount: findings.length,
    supportingRefCount: findings.reduce((count, finding) => count + finding.supportingRefs.length, 0),
  }),
  logOutput: (result: PublishFindingsResult, { findings }: PublishFindingsInput) => {
    const inputSupportingCount = findings.reduce((count, finding) => count + finding.supportingRefs.length, 0);
    const outputSupportingCount = result.items.reduce((count, finding) => count + finding.supportingRefs.length, 0);

    return {
      inputCount: findings.length,
      emittedCount: result.items.length,
      droppedPrimaryCount: findings.length - result.items.length,
      droppedSupportingCount: inputSupportingCount - outputSupportingCount,
    };
  },
  execute: async ({ findings }: PublishFindingsInput, context) => {
    // Bind model-supplied { kind, id } refs to the active capture before verifying them.
    const hydrated: PublishedFinding[] = findings.map((finding) => ({
      ...finding,
      primaryRef: hydrateResourceRef(finding.primaryRef, context.captureId),
      supportingRefs: (finding.supportingRefs ?? []).map((ref) => hydrateResourceRef(ref, context.captureId)),
    }));
    const items = filterPublishedFindingsForCapture(hydrated, context.captureId);

    return {
      type: "data-findings" as const,
      items,
    };
  },
});
