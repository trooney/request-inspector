import { nanoid } from "nanoid";
import type { InspectorUIMessage } from "./inspector-agent";

/**
 * Provenance tag for messages the app injects directly into the transcript
 * (echoed steering choices, acknowledgements, skip notes, canned prompts)
 * rather than the model generating them.
 *
 * These are still first-class UIMessages: they render through the same path,
 * and travel to the model as context on the next live turn. The tag only
 * records *who authored the turn*, so we can style app-authored messages
 * distinctly or exclude them from model-only affordances (copy, regenerate)
 * later.
 *
 * `metadata` is safe to attach: the chat route validates messages without a
 * `metadataSchema`, so arbitrary metadata passes through untouched.
 */
type FixedMessageKind =
  | "choice" // a steering selection echoed as a user message
  | "ack" // the agent acknowledging a choice
  | "skip" // a step the user skipped
  | "prompt"; // a canned agent question

type FixedMessageMetadata = {
  authored: "app";
  kind: FixedMessageKind;
};

export function createFixedMessage(
  role: "user" | "assistant" | "system",
  text: string,
  kind: FixedMessageKind,
): InspectorUIMessage {
  return {
    id: `fixed-${kind}-${nanoid()}`,
    role,
    parts: [{ type: "text", text }],
    metadata: { authored: "app", kind } satisfies FixedMessageMetadata,
  } as InspectorUIMessage;
}

export function isFixedMessage(message: { metadata?: unknown }): boolean {
  const meta = message.metadata as Partial<FixedMessageMetadata> | undefined;
  return meta?.authored === "app";
}
