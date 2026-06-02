import { randomUUID } from "node:crypto";
import { createAgentUIStreamResponse, safeValidateUIMessages } from "ai";
import { z } from "zod";
import { type InspectorUIMessage, inspectorAgent } from "@/lib/ai/inspector-agent";
import { sanitizeUIMessages } from "@/lib/ai/sanitize-ui-messages";
import { getReadyCapture } from "@/lib/api/route-helpers";
import { writeCaptureTranscript } from "@/lib/captures/capture-store";
import { CONFIG } from "@/lib/config";
import { ROLES } from "@/lib/constants";
import { appendCaptureLog, summarizeForLog } from "@/lib/logging/capture-log";
import { renderAnswerSelectedResource } from "@/lib/prompts/render";
import { resolveResourceContext } from "@/lib/resources/resolve-resource";
import { inspectUserMessagesWithModeration } from "@/lib/safety/content-filter";
import { captureIdSchema, lensSchema, resourceRefSchema, roleSchema } from "@/lib/validation";

export const runtime = "nodejs";

const chatRequestSchema = z.object({
  messages: z.array(z.unknown()).min(1).max(CONFIG.MAX_CHAT_MESSAGES),
  captureId: captureIdSchema,
  role: roleSchema.optional(),
  lens: lensSchema.optional(),
  selectedResource: resourceRefSchema.nullish(),
});

function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function checkUserTextBudget(
  messages: unknown[],
):
  | { ok: true }
  | { ok: false; reason: "message_text_too_large" | "total_text_too_large"; size: number; limit: number } {
  let totalTextLength = 0;

  for (const message of messages) {
    if (!(message && typeof message === "object" && "role" in message && message.role === "user")) {
      continue;
    }

    const parts = "parts" in message ? message.parts : undefined;
    if (!Array.isArray(parts)) {
      continue;
    }

    for (const part of parts) {
      if (!(part && typeof part === "object" && "type" in part && part.type === "text" && "text" in part)) {
        continue;
      }

      const text = part.text;
      if (typeof text !== "string") {
        continue;
      }

      if (text.length > CONFIG.MAX_CHAT_MESSAGE_TEXT_CHARS) {
        return {
          ok: false,
          reason: "message_text_too_large",
          size: text.length,
          limit: CONFIG.MAX_CHAT_MESSAGE_TEXT_CHARS,
        };
      }

      totalTextLength += text.length;
      if (totalTextLength > CONFIG.MAX_CHAT_TOTAL_TEXT_CHARS) {
        return {
          ok: false,
          reason: "total_text_too_large",
          size: totalTextLength,
          limit: CONFIG.MAX_CHAT_TOTAL_TEXT_CHARS,
        };
      }
    }
  }

  return { ok: true };
}

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    if (rawBody.length > CONFIG.MAX_CHAT_REQUEST_BODY_CHARS) {
      console.error("Chat request body exceeded configured limit.", {
        size: rawBody.length,
        limit: CONFIG.MAX_CHAT_REQUEST_BODY_CHARS,
      });
      return jsonError("Chat request is too large.", 413);
    }

    const { messages, captureId, role, lens, selectedResource } = chatRequestSchema.parse(JSON.parse(rawBody));
    const requestId = randomUUID();
    const validatedMessages = await safeValidateUIMessages<InspectorUIMessage>({
      messages,
      tools: inspectorAgent.tools,
    });
    if (!validatedMessages.success) {
      appendCaptureLog(captureId, "chat.validation_failed", {
        requestId,
        messageCount: messages.length,
      });
      return new Response(JSON.stringify({ error: "Invalid chat messages." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const sanitizedMessages = sanitizeUIMessages(validatedMessages.data);

    const textBudget = checkUserTextBudget(sanitizedMessages);
    if (!textBudget.ok) {
      console.error("Chat request text exceeded configured limit.", {
        captureId,
        reason: textBudget.reason,
        size: textBudget.size,
        limit: textBudget.limit,
      });
      return jsonError("Chat request is too large.", 400);
    }

    const verdict = await inspectUserMessagesWithModeration(sanitizedMessages);
    if (!verdict.ok) {
      if (verdict.reason === "moderation_unavailable") {
        appendCaptureLog(captureId, "chat.moderation_failed", { requestId });
        return jsonError("Content safety check unavailable.", 503);
      }

      appendCaptureLog(captureId, "chat.input_blocked", { requestId, reason: verdict.reason });
      return jsonError("Message blocked by content policy.", 400);
    }

    const readyCapture = getReadyCapture(captureId);
    if (!readyCapture.ok) {
      return jsonError(readyCapture.message, readyCapture.status);
    }

    appendCaptureLog(captureId, "chat.requested", {
      requestId,
      messageCount: sanitizedMessages.length,
      role,
      lens,
      selectedResource,
    });
    console.info("OpenAI runtime configuration", {
      requestId,
      hasOpenAiApiKey: Boolean(process.env.OPENAI_API_KEY?.trim()),
      defaultModel: CONFIG.DEFAULT_MODEL,
      focusItemsModel: CONFIG.FOCUS_ITEMS_MODEL,
      moderationModel: CONFIG.MODERATION_MODEL,
      nodeEnv: process.env.NODE_ENV,
    });

    let selectedResourceContext: string | undefined;
    if (selectedResource) {
      if (selectedResource.captureId !== captureId) {
        appendCaptureLog(captureId, "chat.selected_resource_mismatch", {
          requestId,
          selectedResource,
        });
        return jsonError("Selected resource does not belong to the active capture.", 400);
      }

      let resourceContext: ReturnType<typeof resolveResourceContext>;
      try {
        resourceContext = resolveResourceContext(selectedResource);
      } catch (err) {
        appendCaptureLog(captureId, "chat.selected_resource_failed", {
          requestId,
          selectedResource,
          error: err instanceof Error ? err.message : String(err),
        });
        return jsonError((err as Error).message || "Selected resource is unsupported or stale.", 400);
      }
      selectedResourceContext = renderAnswerSelectedResource({
        role: role || ROLES.DEVELOPER,
        resourceKind: selectedResource.kind,
        resourceId: selectedResource.id,
        primaryResource: resourceContext.primary,
        relatedResources: resourceContext.related,
      });
    }

    return createAgentUIStreamResponse({
      agent: inspectorAgent,
      uiMessages: sanitizedMessages,
      abortSignal: req.signal,
      sendReasoning: true,
      onStepFinish: (step) => {
        appendCaptureLog(captureId, "agent.step_finished", {
          requestId,
          stepNumber: step.stepNumber,
          finishReason: step.finishReason,
          textLength: step.text.length,
          reasoningLength: step.reasoningText?.length ?? 0,
          toolCallCount: step.toolCalls.length,
          toolResultCount: step.toolResults.length,
          usage: summarizeForLog(step.usage),
          warnings: summarizeForLog(step.warnings),
        });
      },
      onFinish: ({ messages: finishedMessages, responseMessage, finishReason, isAborted }) => {
        writeCaptureTranscript(captureId, sanitizeUIMessages(finishedMessages));
        appendCaptureLog(captureId, "agent.run_completed", {
          requestId,
          finishReason,
          isAborted,
          messageCount: finishedMessages.length,
          responseMessageId: responseMessage.id,
          responsePartCount: responseMessage.parts.length,
        });
      },
      onError: (error) => {
        appendCaptureLog(captureId, "agent.run_failed", {
          requestId,
          error: error instanceof Error ? error.message : String(error),
        });
        return error instanceof Error ? error.message : "Internal server error";
      },
      options: {
        captureId,
        role,
        lens,
        selectedResource,
        selectedResourceContext,
      },
    });
  } catch (err: unknown) {
    if (err instanceof z.ZodError) {
      return jsonError("Invalid chat request.", 400);
    }
    return jsonError((err as Error).message || "Internal server error", 500);
  }
}
