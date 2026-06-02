import { describe, expect, it } from "vitest";
import {
  getCaptureStatsFromPart,
  getFindingsFromPart,
  getResourceDetailFromPart,
  getResourceRefsFromPart,
  isFindingsOutput,
  isFindingsPart,
  isSameResourceRef,
} from "./chat-part-decoding";

describe("chat part decoding", () => {
  describe("findings parts", () => {
    it("recognizes valid findings output", () => {
      expect(isFindingsOutput({ items: [] })).toBe(true);
      expect(isFindingsOutput({ items: [{ id: "1" }] })).toBe(true);
      expect(isFindingsOutput(null)).toBe(false);
      expect(isFindingsOutput({})).toBe(false);
      expect(isFindingsOutput({ items: "not-an-array" })).toBe(false);
    });

    it("identifies findings data and tool parts", () => {
      expect(isFindingsPart({ type: "data-findings", data: { items: [] } })).toBe(true);
      expect(isFindingsPart({ type: "tool-curateFocusItems", state: "output-available", output: { items: [] } })).toBe(
        true,
      );
      expect(isFindingsPart({ type: "tool-publishFindings", state: "output-available", output: { items: [] } })).toBe(
        true,
      );
      expect(isFindingsPart(null)).toBe(false);
      expect(isFindingsPart({ type: "text", text: "hello" })).toBe(false);
      expect(isFindingsPart({ type: "data-findings", data: {} })).toBe(false);
    });

    it("returns findings from valid data and tool parts", () => {
      const items = [
        {
          id: "perf-slow-1",
          title: "Slow request",
          claim: "Request 1 is slow.",
          primaryRef: { captureId: "capture-1", table: "requests", kind: "request", id: "1" },
          supportingRefs: [],
          lens: "performance",
          reason: "Slow request.",
        },
      ];

      expect(getFindingsFromPart({ type: "data-findings", data: { items } })).toEqual(items);
      expect(
        getFindingsFromPart({ type: "tool-curateFocusItems", state: "output-available", output: { items } }),
      ).toEqual(items);
      expect(
        getFindingsFromPart({ type: "tool-publishFindings", state: "output-available", output: { items } }),
      ).toEqual(items);
    });
  });

  describe("resource refs", () => {
    const requestRef = { captureId: "capture-1", table: "requests" as const, kind: "request" as const, id: "1" };

    it("matches only exact supported resource refs", () => {
      const cookie = { captureId: "capture-1", table: "cookies" as const, kind: "cookie" as const, id: "1" };

      expect(isSameResourceRef(requestRef, { ...requestRef })).toBe(true);
      expect(isSameResourceRef(requestRef, cookie)).toBe(false);
      expect(isSameResourceRef(requestRef, null)).toBe(false);
    });

    it("returns resource refs from list and search tool output parts", () => {
      const resources = [{ ref: requestRef, label: "GET example.com", sublabel: "200" }];

      expect(
        getResourceRefsFromPart({
          type: "tool-listResources",
          state: "output-available",
          output: { type: "data-resource-refs", category: "requests", resources, total: 1, limit: 50, hasMore: false },
        }),
      ).toEqual({ resources, category: "requests", title: undefined, total: 1, limit: 50, hasMore: false });

      expect(
        getResourceRefsFromPart({
          type: "tool-searchRequests",
          state: "output-available",
          output: {
            type: "data-resource-refs",
            category: "requests",
            title: "Fastest request",
            resources,
            total: 1,
            limit: 50,
            hasMore: false,
          },
        }),
      ).toEqual({ resources, category: "requests", title: "Fastest request", total: 1, limit: 50, hasMore: false });
    });

    it("returns null for malformed or stale resource refs", () => {
      expect(
        getResourceRefsFromPart({
          type: "tool-listResources",
          state: "output-available",
          output: { category: "requests" },
        }),
      ).toBeNull();
      expect(getResourceRefsFromPart({ type: "tool-listResources", state: "input-available" })).toBeNull();
      expect(
        getResourceRefsFromPart({
          type: "tool-listResources",
          state: "output-available",
          output: {
            type: "data-resource-refs",
            category: "assets",
            resources: [
              {
                ref: { captureId: "capture-1", table: "assets", kind: "asset", id: "1" },
                label: "asset",
              },
            ],
          },
        }),
      ).toBeNull();
    });
  });

  describe("resource detail and capture stats", () => {
    const requestRef = { captureId: "capture-1", table: "requests" as const, kind: "request" as const, id: "1" };

    it("returns resource detail from inspectResource tool output parts", () => {
      const detail = {
        type: "tool-inspectResource",
        state: "output-available",
        output: { ref: requestRef, primary: { id: "1", url: "https://example.com" }, related: [{ id: "host-1" }] },
      };

      expect(getResourceDetailFromPart(detail)).toEqual({
        ref: requestRef,
        primary: { id: "1", url: "https://example.com" },
        related: [{ id: "host-1" }],
      });
    });

    it("returns null for malformed resource detail tool output parts", () => {
      expect(
        getResourceDetailFromPart({
          type: "tool-inspectResource",
          state: "output-available",
          output: { ref: requestRef },
        }),
      ).toBeNull();
      expect(getResourceDetailFromPart({ type: "tool-inspectResource", state: "input-available" })).toBeNull();
    });

    it("returns capture stats from captureStats tool output parts", () => {
      const stats = {
        groupBy: "status" as const,
        totals: { count: 2, totalBytes: 1024, avgTimeMs: 25 },
        groups: [{ label: "200", count: 2, totalBytes: 1024, avgTimeMs: 25 }],
      };

      expect(
        getCaptureStatsFromPart({
          type: "tool-captureStats",
          state: "output-available",
          output: stats,
        }),
      ).toEqual(stats);
    });

    it("returns null for malformed capture stats tool output parts", () => {
      expect(
        getCaptureStatsFromPart({
          type: "tool-captureStats",
          state: "output-available",
          output: { groupBy: "status" },
        }),
      ).toBeNull();
      expect(getCaptureStatsFromPart({ type: "tool-captureStats", state: "input-available" })).toBeNull();
    });
  });
});
