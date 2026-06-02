import { openai } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { z } from "zod";
import { CONFIG } from "../../../config";
import { LENSES, ROLES } from "../../../constants";
import { appendCaptureLog } from "../../../logging/capture-log";
import { renderFocusItemsCurate } from "../../../prompts/render";
import { hydrateResourceRef } from "../../../resources/resolve-resource";
import type { CandidateFinding, Lens, PublishedFinding, Role } from "../../../types";
import { withDevTools } from "../../devtools";
import { modelCandidateFindingSchema, publishedFindingSchema } from "./context";
import { defineInspectorTool } from "./define-inspector-tool";
import { filterPublishedFindingsForCapture } from "./filter-published-findings";

type CurateFocusItemsResult = {
  type: "data-findings";
  items: PublishedFinding[];
};

/**
 * Deterministic baseline: pick up to three candidates by role-lens priority and write
 * regex-derived titles/descriptions. Serves as the seed for, and fallback from, the
 * reflective LLM pass below.
 */
function selectDeterministic(candidates: CandidateFinding[], activeRole: Role): PublishedFinding[] {
  const byLens: { [key in Lens]?: CandidateFinding[] } = {};
  for (const c of candidates) {
    if (!byLens[c.lens as Lens]) byLens[c.lens as Lens] = [];
    byLens[c.lens as Lens]?.push(c);
  }

  let lensPriority: Lens[] = [LENSES.PERFORMANCE, LENSES.SECURITY, LENSES.RELIABILITY, LENSES.PRIVACY];
  switch (activeRole) {
    case ROLES.DEVELOPER:
      lensPriority = [LENSES.PERFORMANCE, LENSES.SECURITY, LENSES.RELIABILITY, LENSES.PRIVACY];
      break;
    case ROLES.CUSTOMER_SUCCESS:
      lensPriority = [LENSES.RELIABILITY, LENSES.PERFORMANCE, LENSES.SECURITY, LENSES.PRIVACY];
      break;
    case ROLES.BUSINESS_DEVELOPMENT:
      // Lead with what the customer actually experiences (slow, broken) so findings
      // become account-conversation talking points; vendor/privacy is one angle, not the identity.
      lensPriority = [LENSES.PERFORMANCE, LENSES.RELIABILITY, LENSES.PRIVACY, LENSES.SECURITY];
      break;
  }

  const selectedCandidates: CandidateFinding[] = [];
  for (const l of lensPriority) {
    const list = byLens[l];
    if (list && list.length > 0) {
      selectedCandidates.push(list[0]);
      if (selectedCandidates.length === 3) break;
    }
  }

  if (selectedCandidates.length < 3) {
    for (const l of lensPriority) {
      const list = byLens[l];
      if (list) {
        for (let i = 1; i < list.length; i++) {
          selectedCandidates.push(list[i]);
          if (selectedCandidates.length === 3) break;
        }
      }
      if (selectedCandidates.length === 3) break;
    }
  }

  const curated: PublishedFinding[] = [];
  for (const c of selectedCandidates) {
    let title = `Notable ${c.lens} signal`;
    let claim = c.reason;
    let description = c.reason;

    if (c.id.includes("slow")) {
      title = "Slow Network Request";
      claim = `Request ${c.primaryRef.id} is slower than expected.`;
      description = `The request to ${c.primaryRef.id} took exceptionally long (${c.metric}). This can delay page load and hurt user experience.`;
    } else if (c.id.includes("large")) {
      title = "Large Asset Payload";
      claim = `Request ${c.primaryRef.id} transferred a large payload.`;
      description = `A heavy asset of size ${c.metric} was loaded. Consider compressing or lazy-loading this resource to optimize performance.`;
    } else if (c.id.includes("failed")) {
      title = "Failed Network Request";
      claim = `Request ${c.primaryRef.id} failed during the capture.`;
      description = `The request failed with ${c.metric}. This indicates a reliability issue that might break page functionality.`;
    } else if (c.id.includes("tracking")) {
      title = "Third-Party Tracker Detected";
      claim = `A third-party tracking host was loaded.`;
      description = `A known tracking host (${c.primaryRef.id}) was loaded, which may capture user behavior and raise privacy concerns.`;
    } else if (c.id.includes("cookie")) {
      title = "Insecure Cookie Settings";
      claim = `Cookie ${c.primaryRef.id} is missing a protective setting.`;
      description =
        "The cookie was set without HttpOnly or Secure flags, making it vulnerable to cross-site scripting (XSS) or interception.";
    } else if (c.id.includes("headers")) {
      title = "Missing Security Headers";
      claim = `The main document is missing expected security headers.`;
      description = `The main document is missing key security headers (${c.metric}), reducing protection against clickjacking or code injection.`;
    }

    curated.push({
      id: c.id,
      title,
      claim,
      description,
      primaryRef: c.primaryRef,
      supportingRefs: [],
      lens: c.lens,
      reason: c.reason,
      metric: c.metric,
    });
  }

  return curated;
}

export const curateFocusItems = defineInspectorTool({
  name: "curateFocusItems",
  description: "Curate candidate findings into exactly three user-facing focus items.",
  inputSchema: z.object({
    candidates: z.array(modelCandidateFindingSchema),
  }),
  logInput: ({ candidates }, context) => ({ role: context.role, candidateCount: candidates.length }),
  logOutput: (result: CurateFocusItemsResult) => ({ itemCount: result.items.length }),
  execute: async ({ candidates: modelCandidates }, context) => {
    const activeRole = context.role;
    // Candidates are round-tripped from runFinders; re-bind their refs to the active
    // capture so the rest of the pipeline always works with full, verified ResourceRefs.
    const candidates: CandidateFinding[] = modelCandidates.map((candidate) => ({
      ...candidate,
      primaryRef: hydrateResourceRef(candidate.primaryRef, context.captureId),
    }));
    const baseline = selectDeterministic(candidates, activeRole);
    let items = baseline;

    // Reflective pass: let the model re-pick from the full pool and rewrite titles /
    // descriptions in the role's voice. Verify every ref and fall back to the
    // deterministic baseline on any failure so a bad LLM turn never breaks curation.
    if (candidates.length > 0) {
      try {
        const reflection = await generateObject({
          model: withDevTools(openai(CONFIG.FOCUS_ITEMS_MODEL)),
          schema: z.object({ items: z.array(publishedFindingSchema).max(3) }),
          prompt: renderFocusItemsCurate({ role: activeRole, lens: context.lens, candidates }),
        });
        const verified = filterPublishedFindingsForCapture(
          reflection.object.items.map((item) => ({ ...item, claim: item.claim || item.reason })),
          context.captureId,
        );
        if (verified.length > 0) {
          items = verified;
        } else {
          appendCaptureLog(context.captureId, "curateFocusItems.reflection_unverified", {
            returned: reflection.object.items.length,
          });
        }
      } catch (reflectionErr) {
        appendCaptureLog(context.captureId, "curateFocusItems.reflection_failed", {
          error: reflectionErr instanceof Error ? reflectionErr.message : String(reflectionErr),
        });
      }
    }

    return {
      type: "data-findings" as const,
      items,
    };
  },
});
