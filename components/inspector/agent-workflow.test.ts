import { describe, expect, it } from "vitest";
import {
  collectInlineResourceRefs,
  getErrorMessage,
  getFinderCandidatesToolTitle,
  getFindingTooltipText,
  getInspectResourceToolTitle,
  getResourceRefsToolTitle,
  getSelectedResourcePlaceholder,
  getSiteMetricsDescription,
  getUniqueMessageKey,
  resolveInlineResourceRef,
} from "./agent-workflow";

describe("AgentWorkflow helpers", () => {
  describe("getErrorMessage", () => {
    it("returns fallback for non-object or null error", () => {
      expect(getErrorMessage(null, "fallback")).toBe("fallback");
      expect(getErrorMessage(undefined, "fallback")).toBe("fallback");
      expect(getErrorMessage("string-error", "fallback")).toBe("fallback");
    });

    it("returns error string if error has error field as string", () => {
      expect(getErrorMessage({ error: "Something went wrong" }, "fallback")).toBe("Something went wrong");
    });

    it("returns nested message if error has nested message object", () => {
      expect(getErrorMessage({ error: { message: "Nested error message" } }, "fallback")).toBe("Nested error message");
    });

    it("returns fallback if error object doesn't match expected structure", () => {
      expect(getErrorMessage({ other: "field" }, "fallback")).toBe("fallback");
    });
  });

  describe("getFinderCandidatesToolTitle", () => {
    it("includes the candidate count", () => {
      expect(getFinderCandidatesToolTitle(37)).toBe("Finder Candidates · 37 found");
    });
  });

  describe("getInspectResourceToolTitle", () => {
    it("returns 'Inspect resource' for invalid or empty parts", () => {
      expect(getInspectResourceToolTitle(null)).toBe("Inspect resource");
      expect(getInspectResourceToolTitle(undefined)).toBe("Inspect resource");
      expect(getInspectResourceToolTitle({})).toBe("Inspect resource");
    });

    it("returns 'Inspect cookie' when input ref kind is cookie", () => {
      expect(
        getInspectResourceToolTitle({
          input: { ref: { kind: "cookie" } },
        }),
      ).toBe("Inspect cookie");
    });

    it("returns 'Inspect request' when input ref kind is request", () => {
      expect(
        getInspectResourceToolTitle({
          input: { ref: { kind: "request" } },
        }),
      ).toBe("Inspect request");
    });

    it("returns 'Inspect cookie' when output ref kind is cookie", () => {
      expect(
        getInspectResourceToolTitle({
          output: { ref: { kind: "cookie" } },
        }),
      ).toBe("Inspect cookie");
    });

    it("returns 'Inspect request' when output ref kind is request", () => {
      expect(
        getInspectResourceToolTitle({
          output: { ref: { kind: "request" } },
        }),
      ).toBe("Inspect request");
    });

    it("returns 'Inspect cookie' from getResourceDetailFromPart decoded output", () => {
      expect(
        getInspectResourceToolTitle({
          type: "tool-inspectResource",
          state: "output-available",
          output: {
            ref: {
              captureId: "cap-1",
              table: "cookies",
              kind: "cookie",
              id: "c-1",
            },
            primary: {},
          },
        }),
      ).toBe("Inspect cookie");
    });
  });

  describe("getSiteMetricsDescription", () => {
    it("folds overview metrics into one short sentence", () => {
      expect(
        getSiteMetricsDescription({
          captureId: "capture-1",
          targetUrl: "https://github.com",
          siteName: "GitHub",
          pageSize: 13_649_920,
          loadTime: 1660,
          verticalCategory: "Developer Tools",
          totalRequests: 152,
          totalCookies: 2,
          totalHosts: 5,
        }),
      ).toBe(
        "In this initial capture, the developer tools page transferred about 13.0 MB and loaded in about 1.7 seconds. It made 152 requests across 5 hosts and set 2 cookies.",
      );
    });
  });

  describe("getUniqueMessageKey", () => {
    it("generates unique keys and handles duplicates", () => {
      const counts = new Map<string, number>();
      expect(getUniqueMessageKey("msg-1", counts)).toBe("msg-1");
      expect(getUniqueMessageKey("msg-1", counts)).toBe("msg-1-duplicate-1");
      expect(getUniqueMessageKey("msg-1", counts)).toBe("msg-1-duplicate-2");
      expect(getUniqueMessageKey("msg-2", counts)).toBe("msg-2");
    });
  });

  describe("selected resource composer placeholder", () => {
    const baseRef = { captureId: "capture-1", table: "requests" as const, kind: "request" as const, id: "1" };

    it("returns a capture-wide fallback when selected-resource scope is off", () => {
      expect(getSelectedResourcePlaceholder(null, true)).toBe("Ask a question about the capture...");
      expect(getSelectedResourcePlaceholder(baseRef, false)).toBe("Ask a question about the capture...");
    });

    it("returns resource-kind specific placeholders", () => {
      expect(getSelectedResourcePlaceholder(baseRef, true)).toBe(
        "Ask about timing, headers, cookies, or payload details...",
      );
      expect(getSelectedResourcePlaceholder({ ...baseRef, table: "cookies", kind: "cookie" }, true)).toBe(
        "Ask about flags, domain scope, or where it was sent...",
      );
    });
  });

  describe("resolveInlineResourceRef", () => {
    const requestRef = { captureId: "capture-1", table: "requests" as const, kind: "request" as const, id: "85" };
    const cookieRef = { captureId: "capture-1", table: "cookies" as const, kind: "cookie" as const, id: "2" };

    it("maps canonical inline request labels from known message resource refs", () => {
      const refs = collectInlineResourceRefs([
        {
          type: "tool-searchRequests",
          state: "output-available",
          output: { resources: [{ ref: requestRef, label: "GET example.com" }] },
        },
      ]);

      expect(resolveInlineResourceRef("req_85", refs)).toEqual(requestRef);
      expect(resolveInlineResourceRef("request_85", refs)).toEqual(requestRef);
    });

    it("maps finding refs without linking unsupported, unrelated, or unknown resource tokens", () => {
      const refs = collectInlineResourceRefs([
        {
          type: "data-findings",
          data: {
            items: [
              {
                primaryRef: cookieRef,
                supportingRefs: [],
              },
            ],
          },
        },
      ]);

      expect(resolveInlineResourceRef("cookie_2", refs)).toEqual(cookieRef);
      expect(resolveInlineResourceRef("payload_3", refs)).toBeNull();
      expect(resolveInlineResourceRef("github.githubassets.com", refs)).toBeNull();
      expect(resolveInlineResourceRef("landing-pages-1b683dd18da93614.js", refs)).toBeNull();
      expect(resolveInlineResourceRef("req_85", refs)).toBeNull();
    });
  });

  describe("focus item tooltip text", () => {
    it("uses the focus item reason and primary resource", () => {
      expect(
        getFindingTooltipText({
          id: "perf-slow-1",
          title: "Slow request",
          claim: "Request 1 is slow.",
          description: "The request is slow.",
          lens: "performance",
          reason: "Slow request taking 900ms.",
          metric: "900 ms",
          primaryRef: { captureId: "capture-1", table: "requests", kind: "request", id: "1" },
          supportingRefs: [],
        }),
      ).toBe("Why this surfaced: Slow request taking 900ms. Evidence: request 1.");
    });
  });

  describe("getResourceRefsToolTitle", () => {
    it("uses tool-provided titles before generic category titles", () => {
      expect(
        getResourceRefsToolTitle({
          category: "requests",
          title: "Slowest request",
          total: 151,
          resourceCount: 1,
        }),
      ).toBe("Slowest request");

      expect(getResourceRefsToolTitle({ category: "requests", total: 151, resourceCount: 15 })).toBe(
        "Captured Requests · 151",
      );
    });
  });
});
