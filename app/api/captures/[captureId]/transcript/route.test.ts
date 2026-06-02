import { describe, expect, it, vi } from "vitest";

const readMetaMock = vi.hoisted(() => vi.fn());
const getCaptureTranscriptMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/captures/capture-store", () => ({
  getCaptureTranscript: getCaptureTranscriptMock,
  readMeta: readMetaMock,
}));

const { GET } = await import("./route");

function params(captureId: string) {
  return { params: Promise.resolve({ captureId }) };
}

describe("GET /api/captures/[captureId]/transcript", () => {
  it("returns 409 when the capture is not ready yet", async () => {
    readMetaMock.mockReturnValue({ captureId: "capture-1", status: "importing" });

    const response = await GET(new Request("http://localhost"), params("capture-1"));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Capture is not ready." });
    expect(getCaptureTranscriptMock).not.toHaveBeenCalled();
  });

  it("returns stored messages for ready captures", async () => {
    const messages = [{ id: "message-1", role: "assistant", parts: [{ type: "text", text: "Ready." }] }];
    readMetaMock.mockReturnValue({ captureId: "capture-1", status: "ready" });
    getCaptureTranscriptMock.mockReturnValue(messages);

    const response = await GET(new Request("http://localhost"), params("capture-1"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ messages });
  });
});
