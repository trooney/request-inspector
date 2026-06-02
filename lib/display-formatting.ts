import { filesize } from "filesize";
import prettyMilliseconds from "pretty-ms";

export function formatBytes(bytes?: number): string {
  if (!bytes) return "0 B";
  return filesize(bytes, { standard: "jedec", round: 0 });
}

export function formatDetailedBytes(bytes?: number): string {
  if (!bytes) return "0 B";
  if (bytes < 1024) return formatBytes(bytes);
  return filesize(bytes, { standard: "jedec", round: 2 });
}

export function formatOverviewBytes(bytes?: number): string {
  if (!bytes) return "0 B";
  if (bytes < 1024 * 1024) return formatBytes(bytes);
  return filesize(bytes, { standard: "jedec", round: 1, pad: true });
}

export function formatMilliseconds(milliseconds?: number, fallback = "unknown"): string {
  if (typeof milliseconds !== "number" || !Number.isFinite(milliseconds)) return fallback;
  return `${Number(milliseconds.toFixed(0))} ms`;
}

export function formatOverviewLoadTime(milliseconds?: number): string {
  if (!milliseconds) return "an unknown amount of time";
  if (milliseconds < 1000) return formatMilliseconds(milliseconds);
  return `about ${prettyMilliseconds(Math.round(milliseconds / 100) * 100, {
    verbose: true,
    secondsDecimalDigits: 1,
  })}`;
}
