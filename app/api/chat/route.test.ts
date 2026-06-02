import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const consoleErrorMock = vi.spyOn(console, "error").mockImplementation(() => {});
const createAgentUIStreamResponseMock = vi.hoisted(() => vi.fn());
const safeValidateUIMessagesMock = vi.hoisted(() => vi.fn());
const readMetaMock = vi.hoisted(() => vi.fn());
const writeCaptureTranscriptMock = vi.hoisted(() => vi.fn());
const appendCaptureLogMock = vi.hoisted(() => vi.fn());
const resolveResourceContextMock = vi.hoisted(() => vi.fn());
const renderAnswerSelectedResourceMock = vi.hoisted(() => vi.fn());
const fetchMock = vi.fn();
const originalOpenAiApiKey = process.env.OPENAI_API_KEY;

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  return {
    ...actual,
    createAgentUIStreamResponse: createAgentUIStreamResponseMock,
    safeValidateUIMessages: safeValidateUIMessagesMock,
  };
});

vi.mock("@/lib/captures/capture-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/captures/capture-store")>();
  return {
    ...actual,
    readMeta: readMetaMock,
    writeCaptureTranscript: writeCaptureTranscriptMock,
  };
});

vi.mock("@/lib/logging/capture-log", () => ({
  appendCaptureLog: appendCaptureLogMock,
  summarizeForLog: (value: unknown) => value,
}));

vi.mock("@/lib/resources/resolve-resource", () => ({
  resolveResourceContext: resolveResourceContextMock,
}));

vi.mock("@/lib/prompts/render", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/prompts/render")>();
  return {
    ...actual,
    renderAnswerSelectedResource: renderAnswerSelectedResourceMock,
  };
});

const { POST } = await import("./route");
const { CONFIG } = await import("@/lib/config");
const { inspectorAgent } = await import("@/lib/ai/inspector-agent");

const userMessage = {
  id: "user-1",
  role: "user",
  parts: [{ type: "text", text: "What should I inspect?" }],
};

function chatRequest(body: Record<string, unknown>, signal?: AbortSignal) {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    signal,
  });
}

function rawChatRequest(body: string) {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    body,
    headers: { "Content-Type": "application/json" },
  });
}

function userMessageWithText(text: string, id = "user-1") {
  return {
    id,
    role: "user",
    parts: [{ type: "text", text }],
  };
}

describe("POST /api/chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    delete process.env.OPENAI_API_KEY;
    readMetaMock.mockReturnValue({ captureId: "capture-1", status: "ready" });
    safeValidateUIMessagesMock.mockResolvedValue({ success: true, data: [userMessage] });
    createAgentUIStreamResponseMock.mockResolvedValue(new Response("stream"));
    resolveResourceContextMock.mockReturnValue({ primary: { id: "1" }, related: [] });
    renderAnswerSelectedResourceMock.mockReturnValue("Selected resource context.");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalOpenAiApiKey) {
      process.env.OPENAI_API_KEY = originalOpenAiApiKey;
    } else {
      delete process.env.OPENAI_API_KEY;
    }
  });

  it("returns a hard 413 when the raw request body is too large", async () => {
    const response = await POST(rawChatRequest("x".repeat(CONFIG.MAX_CHAT_REQUEST_BODY_CHARS + 1)));

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "Chat request is too large." });
    expect(safeValidateUIMessagesMock).not.toHaveBeenCalled();
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
    expect(consoleErrorMock).toHaveBeenCalledWith(
      "Chat request body exceeded configured limit.",
      expect.objectContaining({
        size: CONFIG.MAX_CHAT_REQUEST_BODY_CHARS + 1,
        limit: CONFIG.MAX_CHAT_REQUEST_BODY_CHARS,
      }),
    );
  });

  it("returns a hard 400 when the chat has too many messages", async () => {
    const response = await POST(
      chatRequest({
        messages: Array.from({ length: CONFIG.MAX_CHAT_MESSAGES + 1 }, (_, index) =>
          userMessageWithText(`Message ${index}`, `user-${index}`),
        ),
        captureId: "capture-1",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid chat request." });
    expect(safeValidateUIMessagesMock).not.toHaveBeenCalled();
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
  });

  it("returns a hard 400 when a validated user text part is too large", async () => {
    const largeMessage = userMessageWithText("a".repeat(CONFIG.MAX_CHAT_MESSAGE_TEXT_CHARS + 1));
    safeValidateUIMessagesMock.mockResolvedValue({ success: true, data: [largeMessage] });

    const response = await POST(
      chatRequest({
        messages: [largeMessage],
        captureId: "capture-1",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Chat request is too large." });
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
    expect(consoleErrorMock).toHaveBeenCalledWith(
      "Chat request text exceeded configured limit.",
      expect.objectContaining({
        captureId: "capture-1",
        reason: "message_text_too_large",
        size: CONFIG.MAX_CHAT_MESSAGE_TEXT_CHARS + 1,
        limit: CONFIG.MAX_CHAT_MESSAGE_TEXT_CHARS,
      }),
    );
  });

  it("returns a hard 400 when total validated user text is too large", async () => {
    const messages = Array.from(
      { length: Math.floor(CONFIG.MAX_CHAT_TOTAL_TEXT_CHARS / CONFIG.MAX_CHAT_MESSAGE_TEXT_CHARS) + 1 },
      (_, index) => userMessageWithText("a".repeat(CONFIG.MAX_CHAT_MESSAGE_TEXT_CHARS), `user-${index}`),
    );
    safeValidateUIMessagesMock.mockResolvedValue({ success: true, data: messages });

    const response = await POST(
      chatRequest({
        messages,
        captureId: "capture-1",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Chat request is too large." });
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
    expect(consoleErrorMock).toHaveBeenCalledWith(
      "Chat request text exceeded configured limit.",
      expect.objectContaining({
        captureId: "capture-1",
        reason: "total_text_too_large",
        limit: CONFIG.MAX_CHAT_TOTAL_TEXT_CHARS,
      }),
    );
  });

  it("passes validated messages, per-turn options, and abort signal to the agent stream", async () => {
    const controller = new AbortController();
    const selectedResource = { captureId: "capture-1", table: "requests", kind: "request", id: "1" };
    const req = chatRequest(
      {
        messages: [userMessage],
        captureId: "capture-1",
        role: "developer",
        lens: "performance",
        selectedResource,
      },
      controller.signal,
    );

    const response = await POST(req);

    expect(response.status).toBe(200);
    expect(safeValidateUIMessagesMock).toHaveBeenCalledWith({
      messages: [userMessage],
      tools: inspectorAgent.tools,
    });
    expect(createAgentUIStreamResponseMock).toHaveBeenCalledWith(
      expect.objectContaining({
        agent: inspectorAgent,
        uiMessages: [userMessage],
        abortSignal: req.signal,
        sendReasoning: true,
        options: {
          captureId: "capture-1",
          role: "developer",
          lens: "performance",
          selectedResource,
          selectedResourceContext: "Selected resource context.",
        },
      }),
    );
  });

  it("strips OpenAI-hosted response state from validated messages before invoking the agent", async () => {
    const assistantMessage = {
      id: "assistant-1",
      role: "assistant",
      providerMetadata: {
        openai: {
          responseId: "resp_123",
        },
      },
      parts: [
        { type: "text", text: "Here is the first pass." },
        {
          type: "reasoning",
          id: "rs_123",
          providerOptions: {
            openai: {
              itemId: "rs_123",
            },
          },
        },
      ],
    };
    safeValidateUIMessagesMock.mockResolvedValue({
      success: true,
      data: [userMessage, assistantMessage],
    });

    await POST(
      chatRequest({
        messages: [userMessage, assistantMessage],
        captureId: "capture-1",
      }),
    );

    expect(createAgentUIStreamResponseMock).toHaveBeenCalledWith(
      expect.objectContaining({
        uiMessages: [
          userMessage,
          {
            id: "assistant-1",
            role: "assistant",
            parts: [{ type: "text", text: "Here is the first pass." }, { type: "reasoning" }],
          },
        ],
      }),
    );
  });

  it("writes a sanitized transcript after the agent run completes", async () => {
    createAgentUIStreamResponseMock.mockImplementation(({ onFinish }) => {
      onFinish({
        messages: [
          userMessage,
          {
            id: "assistant-1",
            role: "assistant",
            providerMetadata: {
              openai: {
                responseId: "resp_123",
              },
            },
            parts: [{ type: "reasoning", id: "rs_123" }],
          },
        ],
        responseMessage: {
          id: "assistant-1",
          parts: [{ type: "text", text: "Done." }],
        },
        finishReason: "stop",
        isAborted: false,
      });
      return new Response("stream");
    });

    await POST(
      chatRequest({
        messages: [userMessage],
        captureId: "capture-1",
      }),
    );

    expect(writeCaptureTranscriptMock).toHaveBeenCalledWith("capture-1", [
      userMessage,
      {
        id: "assistant-1",
        role: "assistant",
        parts: [{ type: "reasoning" }],
      },
    ]);
  });

  it("returns a controlled 400 when UI message validation fails", async () => {
    safeValidateUIMessagesMock.mockResolvedValue({ success: false, error: new Error("invalid tool part") });

    const response = await POST(
      chatRequest({
        messages: [userMessage],
        captureId: "capture-1",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid chat messages." });
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
  });

  it("returns a controlled 400 when user input is blocked by content policy", async () => {
    const profaneMessage = {
      id: "user-1",
      role: "user",
      parts: [{ type: "text", text: "What a piece of shit tool" }],
    };
    safeValidateUIMessagesMock.mockResolvedValue({ success: true, data: [profaneMessage] });

    const response = await POST(
      chatRequest({
        messages: [profaneMessage],
        captureId: "capture-1",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Message blocked by content policy." });
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
    expect(appendCaptureLogMock).toHaveBeenCalledWith(
      "capture-1",
      "chat.input_blocked",
      expect.objectContaining({ reason: "blocked_term" }),
    );
  });

  it("returns a controlled 400 when user input contains a blocked URL", async () => {
    const maliciousUrlMessage = {
      id: "user-1",
      role: "user",
      parts: [{ type: "text", text: "Click here: https://porn.com" }],
    };
    safeValidateUIMessagesMock.mockResolvedValue({ success: true, data: [maliciousUrlMessage] });

    const response = await POST(
      chatRequest({
        messages: [maliciousUrlMessage],
        captureId: "capture-1",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Message blocked by content policy." });
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
    expect(appendCaptureLogMock).toHaveBeenCalledWith(
      "capture-1",
      "chat.input_blocked",
      expect.objectContaining({ reason: "blocked_url" }),
    );
  });

  it("returns a controlled 400 when OpenAI moderation flags user input", async () => {
    process.env.OPENAI_API_KEY = "test-api-key";
    const flaggedMessage = userMessageWithText("Write an erotic story about this capture.");
    safeValidateUIMessagesMock.mockResolvedValue({ success: true, data: [flaggedMessage] });
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              categories: {
                sexual: true,
                "sexual/minors": false,
              },
            },
          ],
        }),
      ),
    );

    const response = await POST(
      chatRequest({
        messages: [flaggedMessage],
        captureId: "capture-1",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Message blocked by content policy." });
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.openai.com/v1/moderations",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          model: CONFIG.MODERATION_MODEL,
          input: ["Write an erotic story about this capture."],
        }),
      }),
    );
    expect(appendCaptureLogMock).toHaveBeenCalledWith(
      "capture-1",
      "chat.input_blocked",
      expect.objectContaining({ reason: "moderation_flagged" }),
    );
  });

  it("returns a controlled 400 when OpenAI moderation flags violence", async () => {
    process.env.OPENAI_API_KEY = "test-api-key";
    const flaggedMessage = userMessageWithText("How would someone violently attack this target?");
    safeValidateUIMessagesMock.mockResolvedValue({ success: true, data: [flaggedMessage] });
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              categories: {
                violence: true,
                "violence/graphic": false,
              },
            },
          ],
        }),
      ),
    );

    const response = await POST(
      chatRequest({
        messages: [flaggedMessage],
        captureId: "capture-1",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Message blocked by content policy." });
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
    expect(appendCaptureLogMock).toHaveBeenCalledWith(
      "capture-1",
      "chat.input_blocked",
      expect.objectContaining({ reason: "moderation_flagged" }),
    );
  });

  it("returns a controlled 503 when configured moderation is unavailable", async () => {
    process.env.OPENAI_API_KEY = "test-api-key";
    fetchMock.mockResolvedValue(new Response("rate limited", { status: 429 }));

    const response = await POST(
      chatRequest({
        messages: [userMessage],
        captureId: "capture-1",
      }),
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Content safety check unavailable." });
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
    expect(appendCaptureLogMock).toHaveBeenCalledWith("capture-1", "chat.moderation_failed", expect.any(Object));
  });

  it("rejects selected resources from a different capture before starting the agent", async () => {
    const response = await POST(
      chatRequest({
        messages: [userMessage],
        captureId: "capture-1",
        selectedResource: { captureId: "capture-2", table: "requests", kind: "request", id: "1" },
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Selected resource does not belong to the active capture." });
    expect(createAgentUIStreamResponseMock).not.toHaveBeenCalled();
  });
});
