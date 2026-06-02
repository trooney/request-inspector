import { describe, expect, it } from "vitest";
import {
  getIsReasoningStreaming,
  getReasoningPhase,
  getReasoningTextFromParts,
  isReasoningPart,
  REASONING_PHASE_RANK,
  type ReasoningPhase,
} from "./reasoning-message-parts";

const reasoning = { type: "reasoning", text: "thinking" };
const tool = { type: "tool-listResources", state: "output-available" };
const text = { type: "text", text: "Final answer." };
type StreamPart = typeof reasoning | typeof tool | typeof text;

const growStream = <T>(finalParts: T[]): T[][] => finalParts.map((_, index) => finalParts.slice(0, index + 1));

const phaseTrajectory = (finalParts: StreamPart[]): ReasoningPhase[] =>
  growStream(finalParts).map((parts) => getReasoningPhase({ parts, status: "streaming", isLastMessage: true }));

const isMonotonic = (phases: ReasoningPhase[]): boolean =>
  phases.every((phase, index) => index === 0 || REASONING_PHASE_RANK[phases[index - 1]] <= REASONING_PHASE_RANK[phase]);

const closingTransitions = (flags: boolean[]): number =>
  flags.reduce((count, flag, index) => count + (index > 0 && flags[index - 1] && !flag ? 1 : 0), 0);

const streamingTrajectoryFor = (finalParts: unknown[]): boolean[] =>
  growStream(finalParts).map((parts) => getIsReasoningStreaming({ parts, isLastMessage: true, status: "streaming" }));

describe("reasoning message parts", () => {
  it("identifies reasoning parts", () => {
    expect(isReasoningPart({ type: "reasoning", text: "thinking" })).toBe(true);
    expect(isReasoningPart({ type: "text", text: "answer" })).toBe(false);
    expect(isReasoningPart(null)).toBe(false);
  });

  it("consolidates multiple reasoning parts into one block", () => {
    expect(
      getReasoningTextFromParts([
        { type: "reasoning", text: "First thought." },
        { type: "tool-listResources", state: "output-available" },
        { type: "reasoning", text: "Second thought." },
        { type: "text", text: "Final answer." },
      ]),
    ).toBe("First thought.\n\nSecond thought.");
  });

  it("classifies reasoning lifecycle phases", () => {
    const live = { status: "streaming" as const, isLastMessage: true };
    expect(getReasoningPhase({ parts: [tool], ...live })).toBe("idle");
    expect(getReasoningPhase({ parts: [reasoning], ...live })).toBe("thinking");
    expect(getReasoningPhase({ parts: [reasoning, tool], ...live })).toBe("thinking");
    expect(getReasoningPhase({ parts: [reasoning, text], ...live })).toBe("answering");
    expect(getReasoningPhase({ parts: [reasoning], status: "ready", isLastMessage: true })).toBe("done");
    expect(getReasoningPhase({ parts: [reasoning], status: "streaming", isLastMessage: false })).toBe("done");
  });

  it("keeps streaming true through reasoning/tool/reasoning bursts before the answer", () => {
    expect(getIsReasoningStreaming({ parts: [reasoning], isLastMessage: true, status: "streaming" })).toBe(true);
    expect(getIsReasoningStreaming({ parts: [reasoning, tool], isLastMessage: true, status: "streaming" })).toBe(true);
    expect(
      getIsReasoningStreaming({ parts: [reasoning, tool, reasoning], isLastMessage: true, status: "streaming" }),
    ).toBe(true);
  });

  it("turns false once the answer text appears", () => {
    expect(
      getIsReasoningStreaming({
        parts: [reasoning, tool, reasoning, text],
        isLastMessage: true,
        status: "streaming",
      }),
    ).toBe(false);
  });

  it("is false for non-last messages, non-streaming status, or no reasoning", () => {
    expect(getIsReasoningStreaming({ parts: [reasoning], isLastMessage: false, status: "streaming" })).toBe(false);
    expect(getIsReasoningStreaming({ parts: [reasoning], isLastMessage: true, status: "ready" })).toBe(false);
    expect(getIsReasoningStreaming({ parts: [tool], isLastMessage: true, status: "streaming" })).toBe(false);
  });

  it("closes exactly once for a reasoning/tool/reasoning/answer stream", () => {
    const trajectory = streamingTrajectoryFor([reasoning, tool, reasoning, text]);
    expect(trajectory).toEqual([true, true, true, false]);
    expect(closingTransitions(trajectory)).toBe(1);
  });

  it("never reopens after the answer begins, even with trailing parts", () => {
    const trailingTool = { type: "tool-captureStats", state: "output-available" };
    const trajectory = streamingTrajectoryFor([reasoning, tool, reasoning, text, trailingTool]);
    expect(closingTransitions(trajectory)).toBe(1);
  });

  it("stays open until the answer when reasoning leads straight into text", () => {
    const trajectory = streamingTrajectoryFor([reasoning, text]);
    expect(trajectory).toEqual([true, false]);
    expect(closingTransitions(trajectory)).toBe(1);
  });
});

describe("reasoning phase properties over every append-only stream", () => {
  const alphabet: StreamPart[] = [reasoning, tool, text];

  function* enumerate(maxLen: number): Generator<StreamPart[]> {
    let frontier: StreamPart[][] = [[]];
    for (let len = 0; len < maxLen; len++) {
      const next: StreamPart[][] = [];
      for (const seq of frontier) {
        for (const sym of alphabet) {
          const grown = [...seq, sym];
          yield grown;
          next.push(grown);
        }
      }
      frontier = next;
    }
  }

  const allStreams = [...enumerate(6)];

  it("covers a meaningful stream space", () => {
    expect(allStreams.length).toBe(1092);
  });

  it("phase never moves backward", () => {
    for (const stream of allStreams) {
      const phases = phaseTrajectory(stream);
      phases.push(getReasoningPhase({ parts: stream, status: "ready", isLastMessage: true }));
      expect(isMonotonic(phases)).toBe(true);
    }
  });
});
