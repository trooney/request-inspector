import { describe, expect, it } from "vitest";
import { createFixedMessage, isFixedMessage } from "./fixed-messages";

describe("fixed-messages", () => {
  it("builds a tagged UIMessage with a single text part", () => {
    const msg = createFixedMessage("assistant", "Got it.", "ack");
    expect(msg.role).toBe("assistant");
    expect(msg.parts).toEqual([{ type: "text", text: "Got it." }]);
    expect(msg.metadata).toEqual({ authored: "app", kind: "ack" });
    expect(msg.id.startsWith("fixed-ack-")).toBe(true);
  });

  it("gives each message a unique id", () => {
    const a = createFixedMessage("system", "Skipped.", "skip");
    const b = createFixedMessage("system", "Skipped.", "skip");
    expect(a.id).not.toBe(b.id);
  });

  it("recognizes app-authored messages and ignores model output", () => {
    expect(isFixedMessage(createFixedMessage("user", "hi", "choice"))).toBe(true);
    expect(isFixedMessage({})).toBe(false);
    expect(isFixedMessage({ metadata: undefined })).toBe(false);
    expect(isFixedMessage({ metadata: { authored: "model" } })).toBe(false);
  });
});
