import { describe, expect, it } from "vitest";
import { BLOCKED_TERM_PATTERN, BLOCKED_URL_PATTERN, inspectUserMessages, inspectUserText } from "./content-filter";

describe("content-filter regexes", () => {
  describe("BLOCKED_TERM_PATTERN", () => {
    it("matches blocked terms with word boundaries", () => {
      expect(BLOCKED_TERM_PATTERN.test("fuck")).toBe(true);
      expect(BLOCKED_TERM_PATTERN.test("FUCK")).toBe(true);
      expect(BLOCKED_TERM_PATTERN.test("some shit here")).toBe(true);
      expect(BLOCKED_TERM_PATTERN.test("don't be a bitch.")).toBe(true);
    });

    it("does not match when embedded in benign words (word boundary sanity)", () => {
      expect(BLOCKED_TERM_PATTERN.test("classic")).toBe(false); // contains "ass" if "ass" was a blocked term
      expect(BLOCKED_TERM_PATTERN.test("passion")).toBe(false); // contains "ass" if "ass" was a blocked term
      expect(BLOCKED_TERM_PATTERN.test("scunthorpe")).toBe(false); // contains "cunt"
      expect(BLOCKED_TERM_PATTERN.test("constitution")).toBe(false); // contains "tit"
    });
  });

  describe("BLOCKED_URL_PATTERN", () => {
    it("matches blocked URLs with explicit substrings", () => {
      expect(BLOCKED_URL_PATTERN.test("http://porn.com")).toBe(true);
      expect(BLOCKED_URL_PATTERN.test("https://xxxsite.org/index.html")).toBe(true);
      expect(BLOCKED_URL_PATTERN.test("www.xvideos.com")).toBe(true);
      expect(BLOCKED_URL_PATTERN.test("https://example.com/some/path/to/porn")).toBe(true);
      expect(BLOCKED_URL_PATTERN.test("Check this out: https://example.com/xxx")).toBe(true);
    });

    it("does not match benign URLs", () => {
      expect(BLOCKED_URL_PATTERN.test("http://google.com")).toBe(false);
      expect(BLOCKED_URL_PATTERN.test("https://wikipedia.org")).toBe(false);
      expect(BLOCKED_URL_PATTERN.test("www.github.com")).toBe(false);
    });

    it("does not match bare terms that are not URLs", () => {
      expect(BLOCKED_URL_PATTERN.test("porn")).toBe(false);
      expect(BLOCKED_URL_PATTERN.test("xxx")).toBe(false);
    });
  });
});

describe("inspectUserText", () => {
  it("returns ok: true for clean text", () => {
    expect(inspectUserText("Hello world! How can I help you inspect requests today?")).toEqual({ ok: true });
  });

  it("returns blocked_url first if text contains both blocked URL and blocked term", () => {
    // Contains a profane term "fuck" and a blocked URL "http://porn.com"
    expect(inspectUserText("fuck http://porn.com")).toEqual({
      ok: false,
      reason: "blocked_url",
    });
  });

  it("returns blocked_term if text only contains a blocked term", () => {
    expect(inspectUserText("What the fuck")).toEqual({
      ok: false,
      reason: "blocked_term",
    });
  });

  it("returns blocked_url if text only contains a blocked URL", () => {
    expect(inspectUserText("Check out http://porn.com")).toEqual({
      ok: false,
      reason: "blocked_url",
    });
  });
});

describe("inspectUserMessages", () => {
  it("passes clean messages", () => {
    const messages = [
      {
        id: "msg-1",
        role: "user",
        parts: [{ type: "text", text: "Please help me inspect this request." }],
      },
      {
        id: "msg-2",
        role: "assistant",
        parts: [{ type: "text", text: "Sure! Let's look at the cookies." }],
      },
    ];
    expect(inspectUserMessages(messages)).toEqual({ ok: true });
  });

  it("blocks user messages containing profane terms", () => {
    const messages = [
      {
        id: "msg-1",
        role: "user",
        parts: [{ type: "text", text: "This is shit" }],
      },
    ];
    expect(inspectUserMessages(messages)).toEqual({
      ok: false,
      reason: "blocked_term",
    });
  });

  it("blocks user messages containing blocked URLs", () => {
    const messages = [
      {
        id: "msg-1",
        role: "user",
        parts: [{ type: "text", text: "Look at www.xvideos.com" }],
      },
    ];
    expect(inspectUserMessages(messages)).toEqual({
      ok: false,
      reason: "blocked_url",
    });
  });

  it("ignores non-user messages", () => {
    const messages = [
      {
        id: "msg-1",
        role: "assistant",
        parts: [{ type: "text", text: "This contains a blocked term: shit" }],
      },
      {
        id: "msg-2",
        role: "system",
        parts: [{ type: "text", text: "fuck" }],
      },
    ];
    expect(inspectUserMessages(messages)).toEqual({ ok: true });
  });

  it("ignores non-text parts in user messages", () => {
    const messages = [
      {
        id: "msg-1",
        role: "user",
        parts: [
          { type: "image", image: "base64..." },
          { type: "tool-call", toolName: "someTool" },
        ],
      },
    ];
    expect(inspectUserMessages(messages)).toEqual({ ok: true });
  });

  it("handles non-array or invalid messages gracefully", () => {
    expect(inspectUserMessages(null)).toEqual({ ok: true });
    expect(inspectUserMessages(undefined)).toEqual({ ok: true });
    expect(inspectUserMessages("not an array")).toEqual({ ok: true });
  });
});
