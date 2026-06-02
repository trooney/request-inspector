const OPENAI_RESPONSE_STATE_KEYS = new Set([
  "providerMetadata",
  "providerOptions",
  "callProviderMetadata",
  "resultProviderMetadata",
  "itemId",
  "previousResponseId",
  "responseId",
  "conversation",
]);

const OPENAI_RESPONSE_ID_PREFIX = /^(rs|resp|fc|msg)_/;

function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  const record = value as Record<string, unknown>;
  const sanitized: Record<string, unknown> = {};

  for (const [entryKey, entryValue] of Object.entries(record)) {
    if (OPENAI_RESPONSE_STATE_KEYS.has(entryKey)) {
      continue;
    }

    if (entryKey === "id" && typeof entryValue === "string" && OPENAI_RESPONSE_ID_PREFIX.test(entryValue)) {
      continue;
    }

    const nextValue = sanitizeValue(entryValue);
    if (nextValue !== undefined) {
      sanitized[entryKey] = nextValue;
    }
  }

  return sanitized;
}

export function sanitizeUIMessages<T>(messages: T[]): T[] {
  return messages.map((message) => sanitizeValue(message) as T);
}
