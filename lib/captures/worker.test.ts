import { describe, expect, it } from "vitest";
import { detectChallengeSignals, getPageUsabilityFailure } from "./worker";

describe("capture worker gates", () => {
  it("rejects non-inspectable pages", () => {
    expect(getPageUsabilityFailure({ status: 200, bodyText: "", html: "<html><body></body></html>" })).toBe(
      "Captured page did not expose a usable rendered body.",
    );
  });

  it("rejects blocked HTTP status pages", () => {
    expect(
      getPageUsabilityFailure({ status: 404, bodyText: "not found", html: "<html><body>not found</body></html>" }),
    ).toBe("HTTP Status Blocked: Received status 404");
  });

  it("detects common challenge pages", () => {
    expect(
      detectChallengeSignals({
        title: "Just a moment...",
        finalUrl: "https://example.com/cdn-cgi/challenge-platform",
        bodyText: "Checking your browser before accessing the site. Cloudflare",
        html: "<html><body>Checking your browser</body></html>",
      }),
    ).toEqual(["title:just-a-moment", "url:challenge", "body:cloudflare"]);
  });
});
