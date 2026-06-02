import { describe, expect, it } from "vitest";
import { formatBytes, formatDetailedBytes, formatMilliseconds, formatOverviewBytes } from "./display-formatting";

describe("display formatting", () => {
  it("formats bytes correctly", () => {
    expect(formatBytes()).toBe("0 B");
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1500)).toBe("1 KB");
  });

  it("formats detailed and overview bytes", () => {
    expect(formatDetailedBytes(1500)).toBe("1.46 KB");
    expect(formatOverviewBytes(13 * 1024 * 1024)).toBe("13.0 MB");
  });

  it("formats millisecond labels", () => {
    expect(formatMilliseconds()).toBe("unknown");
    expect(formatMilliseconds(900)).toBe("900 ms");
  });
});
