import type { ChatStatus } from "ai";

export type ReasoningPhase = "idle" | "thinking" | "answering" | "done";

export const REASONING_PHASE_RANK: Record<ReasoningPhase, number> = {
  idle: 0,
  thinking: 1,
  answering: 2,
  done: 3,
};

export function isReasoningPart(part: unknown): part is { type: "reasoning"; text?: string } {
  return Boolean(part && typeof part === "object" && (part as { type?: unknown }).type === "reasoning");
}

function isTextPart(part: unknown): part is { type: "text"; text: string } {
  const record = part as { type?: unknown; text?: unknown };
  return Boolean(part && typeof part === "object" && record.type === "text" && typeof record.text === "string");
}

export function getReasoningTextFromParts(parts: unknown[]): string {
  return parts
    .filter(isReasoningPart)
    .map((part) => part.text?.trim() ?? "")
    .filter(Boolean)
    .join("\n\n");
}

export function getReasoningPhase({
  parts,
  isLastMessage,
  status,
}: {
  parts: unknown[];
  isLastMessage: boolean;
  status: ChatStatus;
}): ReasoningPhase {
  if (!parts.some(isReasoningPart)) return "idle";

  const live = isLastMessage && status === "streaming";
  if (parts.some(isTextPart)) return live ? "answering" : "done";
  return live ? "thinking" : "done";
}

// Reasoning is "streaming" while the assistant is producing output and has not
// started its visible answer. Tool parts can arrive between reasoning bursts, so
// the first text part is the stable boundary.
export function getIsReasoningStreaming(args: {
  parts: unknown[];
  isLastMessage: boolean;
  status: ChatStatus;
}): boolean {
  return getReasoningPhase(args) === "thinking";
}
