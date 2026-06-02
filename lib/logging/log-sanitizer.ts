export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

function redact(value: string): string {
  return value
    .replaceAll(/\bsk-[A-Za-z0-9_-]{20,}\b/g, "[REDACTED_OPENAI_KEY]")
    .replaceAll(/\bBearer\s+[A-Za-z0-9._~+/=-]{20,}\b/gi, "Bearer [REDACTED_TOKEN]")
    .replaceAll(/\b(cookie|authorization|set-cookie):\s*[^\n\r]+/gi, "$1: [REDACTED_HEADER]")
    .replaceAll(/"(cookie|authorization|set-cookie)"\s*:\s*"[^"]*"/gi, `"$1": "[REDACTED_VALUE]"`)
    .replaceAll(/(`[^`\n]{40,}`)/g, "`[REDACTED_VALUE]`");
}

function truncate(value: string, maxChars: number): string {
  return value.length <= maxChars ? value : `${value.slice(0, maxChars)}\n...[truncated]`;
}

function redactAndTruncate(value: string, maxChars = 20_000): string {
  return truncate(redact(value), maxChars);
}

function safeMapValue(
  value: unknown,
  transformString: (val: string) => string,
  seen = new WeakSet<object>(),
): JsonValue {
  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    return transformString(value);
  }
  if (typeof value === "undefined") {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map((item) => safeMapValue(item, transformString, seen));
  }
  if (value && typeof value === "object") {
    if (seen.has(value)) {
      return "[Circular]";
    }
    seen.add(value);
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, safeMapValue(nested, transformString, seen)]),
    );
  }
  return transformString(String(value));
}

export function sanitizeValue(value: unknown): JsonValue {
  return safeMapValue(value, redactAndTruncate);
}

function arrayFields(value: unknown[]): string[] {
  const fields = new Set<string>();
  for (const item of value.slice(0, 5)) {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      for (const key of Object.keys(item).slice(0, 20)) {
        fields.add(key);
      }
    }
  }
  return [...fields].slice(0, 20);
}

export function summarizeForLog(value: unknown): JsonValue {
  if (Array.isArray(value)) {
    return { type: "array", length: value.length, fields: arrayFields(value) };
  }
  if (value && typeof value === "object") {
    return { type: "object", keys: Object.keys(value).slice(0, 20) };
  }
  if (typeof value === "string") {
    return redactAndTruncate(value, 800);
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return value;
  }
  if (typeof value === "undefined") {
    return null;
  }
  return redactAndTruncate(String(value), 800);
}
