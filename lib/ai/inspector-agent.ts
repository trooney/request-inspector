import { openai } from "@ai-sdk/openai";
import { type InferAgentUIMessage, ToolLoopAgent } from "ai";
import { z } from "zod";
import { getCaptureSummary } from "../captures/capture-store";
import { CONFIG } from "../config";
import { LENSES, ROLES } from "../constants";
import { renderRoleSystemPrompt } from "../prompts/render";
import { summarizeCaptureEvidence } from "../resources/resolve-resource";
import { captureIdSchema, lensSchema, resourceRefSchema, roleSchema } from "../validation";
import { inspectorTools } from "./agents/tools/registry";
import { withDevTools } from "./devtools";

const callOptionsSchema = z.object({
  captureId: captureIdSchema.optional(),
  role: roleSchema.optional(),
  lens: lensSchema.optional(),
  selectedResource: resourceRefSchema.optional().nullable(),
  selectedResourceContext: z.string().optional(),
});

export const inspectorAgent = new ToolLoopAgent({
  model: withDevTools(openai(CONFIG.DEFAULT_MODEL)),
  instructions: "You are a Request Inspector AI agent. Guide the user through analyzing network traffic.",
  callOptionsSchema,
  stopWhen: ({ steps }) => steps.length >= CONFIG.MAX_AGENT_STEPS, // bounded loop
  prepareCall: ({ options, ...settings }) => {
    let instructions = settings.instructions || "You are a Request Inspector AI agent.";
    if (options.captureId) {
      try {
        const summary = getCaptureSummary(options.captureId);
        if (summary) {
          const activeRole = options.role || ROLES.DEVELOPER;
          const activeLens = options.lens || LENSES.GENERAL_KNOWLEDGE;
          instructions = renderRoleSystemPrompt({
            role: activeRole,
            lens: activeLens,
            captureSummary: summary,
            captureEvidence: summarizeCaptureEvidence(options.captureId),
            responseMode: options.selectedResourceContext ? "selected-resource" : "capture",
            selectedResource: options.selectedResource
              ? { kind: options.selectedResource.kind, id: options.selectedResource.id }
              : undefined,
          });
        }
      } catch (err) {
        console.error("Failed to render dynamic system prompt:", err);
      }
    }
    if (options.selectedResourceContext) {
      instructions = `${instructions}\n\n${options.selectedResourceContext}`;
    }
    return {
      ...settings,
      instructions,
      providerOptions: {
        openai: {
          store: false,
          reasoningSummary: "auto",
          reasoningEffort: "medium",
        },
      },
      experimental_context: {
        captureId: options.captureId,
        lens: options.lens || LENSES.GENERAL_KNOWLEDGE,
        role: options.role || ROLES.DEVELOPER,
      },
    };
  },
  tools: inspectorTools,
});

export type InspectorUIMessage = InferAgentUIMessage<typeof inspectorAgent>;
