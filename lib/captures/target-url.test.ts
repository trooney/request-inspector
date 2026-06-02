/* eslint-disable @typescript-eslint/no-explicit-any */
import { lookup } from "node:dns/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { validatePublicHttpsUrl } from "./target-url";

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(),
}));

describe("validatePublicHttpsUrl", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("accepts a normal public https://example.com", async () => {
    // biome-ignore lint/suspicious/noExplicitAny: test environment mock
    (vi.mocked(lookup) as any).mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);

    const result = await validatePublicHttpsUrl("https://example.com");
    expect(result.toString()).toBe("https://example.com/");
    expect(lookup).toHaveBeenCalledWith("example.com", { all: true, verbatim: true });
  });

  it("rejects http URLs", async () => {
    await expect(validatePublicHttpsUrl("http://example.com")).rejects.toThrow("Only secure HTTPS URLs are supported.");
  });

  it("rejects malformed URLs", async () => {
    await expect(validatePublicHttpsUrl("not-a-url")).rejects.toThrow(
      "Malformed URL. Please provide a valid public HTTPS target.",
    );
  });

  it("rejects localhost, .local, .internal, and single-label hosts", async () => {
    await expect(validatePublicHttpsUrl("https://localhost")).rejects.toThrow(
      "Localhost, private, and internal hostnames are rejected for safety.",
    );
    await expect(validatePublicHttpsUrl("https://my-app.local")).rejects.toThrow(
      "Localhost, private, and internal hostnames are rejected for safety.",
    );
    await expect(validatePublicHttpsUrl("https://service.internal")).rejects.toThrow(
      "Localhost, private, and internal hostnames are rejected for safety.",
    );
    await expect(validatePublicHttpsUrl("https://singlelabel")).rejects.toThrow(
      "Localhost, private, and internal hostnames are rejected for safety.",
    );
  });

  it("rejects private/reserved IPv4 directly in URL", async () => {
    await expect(validatePublicHttpsUrl("https://127.0.0.1")).rejects.toThrow(
      "Localhost, private, and reserved IP targets are rejected for safety.",
    );
    await expect(validatePublicHttpsUrl("https://10.0.0.1")).rejects.toThrow(
      "Localhost, private, and reserved IP targets are rejected for safety.",
    );
    await expect(validatePublicHttpsUrl("https://192.168.1.1")).rejects.toThrow(
      "Localhost, private, and reserved IP targets are rejected for safety.",
    );
    await expect(validatePublicHttpsUrl("https://172.16.0.1")).rejects.toThrow(
      "Localhost, private, and reserved IP targets are rejected for safety.",
    );
  });

  it("accepts public IPv6 directly in URL", async () => {
    const result = await validatePublicHttpsUrl("https://[2606:4700:4700::1111]");

    expect(result.toString()).toBe("https://[2606:4700:4700::1111]/");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("rejects private/reserved IPv6 directly in URL", async () => {
    await expect(validatePublicHttpsUrl("https://[::1]")).rejects.toThrow(
      "Localhost, private, and reserved IP targets are rejected for safety.",
    );
    await expect(validatePublicHttpsUrl("https://[fe90::1]")).rejects.toThrow(
      "Localhost, private, and reserved IP targets are rejected for safety.",
    );
    await expect(validatePublicHttpsUrl("https://[::ffff:172.16.0.1]")).rejects.toThrow(
      "Localhost, private, and reserved IP targets are rejected for safety.",
    );
  });

  it("rejects hostnames that DNS-resolve to private IPs", async () => {
    // biome-ignore lint/suspicious/noExplicitAny: test environment mock
    (vi.mocked(lookup) as any).mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);

    await expect(validatePublicHttpsUrl("https://malicious.com")).rejects.toThrow(
      "Hostnames resolving to private or reserved IPs are rejected for safety.",
    );

    // biome-ignore lint/suspicious/noExplicitAny: test environment mock
    (vi.mocked(lookup) as any).mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ]);

    await expect(validatePublicHttpsUrl("https://malicious2.com")).rejects.toThrow(
      "Hostnames resolving to private or reserved IPs are rejected for safety.",
    );
  });

  it("rejects hostnames that DNS-resolve to IPv4-mapped private IPv6 addresses", async () => {
    // biome-ignore lint/suspicious/noExplicitAny: test environment mock
    (vi.mocked(lookup) as any).mockResolvedValue([{ address: "::ffff:192.168.1.1", family: 6 }]);

    await expect(validatePublicHttpsUrl("https://malicious3.com")).rejects.toThrow(
      "Hostnames resolving to private or reserved IPs are rejected for safety.",
    );
  });
});
