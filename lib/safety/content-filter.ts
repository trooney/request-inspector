import { CONFIG } from "@/lib/config";

// Coarse blocklist terms and substrings (kept in one place at the top of the file)
const BLOCKED_SUBSTRINGS = ["porn", "xxx", "xvideos"];
const BLOCKED_TERMS = ["fuck", "shit", "bitch", "asshole", ...BLOCKED_SUBSTRINGS];
const OPENAI_MODERATION_URL = "https://api.openai.com/v1/moderations";
const MODERATION_BLOCKED_CATEGORIES = {
  HARASSMENT_THREATENING: "harassment/threatening",
  HATE_THREATENING: "hate/threatening",
  ILLICIT_VIOLENT: "illicit/violent",
  SEXUAL: "sexual",
  SEXUAL_MINORS: "sexual/minors",
  VIOLENCE: "violence",
  VIOLENCE_GRAPHIC: "violence/graphic",
} as const;

type ContentFilterReason = "blocked_term" | "blocked_url" | "moderation_flagged" | "moderation_unavailable";
type ContentFilterVerdict = { ok: true } | { ok: false; reason: ContentFilterReason };

/**
 * Coarse word/term blocklist (profanity + explicit terms),
 * word-boundary anchored, case-insensitive.
 */
export const BLOCKED_TERM_PATTERN = new RegExp(`\\b(${BLOCKED_TERMS.join("|")})\\b`, "i");

/**
 * Matches https?://... (and bare www./host-like) tokens whose
 * host or path contains an explicit substring. Coarse by design.
 */
export const BLOCKED_URL_PATTERN = new RegExp(
  `\\b(?:https?:\\/\\/|www\\.)\\S*(?:${BLOCKED_SUBSTRINGS.join("|")})\\S*`,
  "i",
);

/**
 * Inspects user text against the blocked term and URL patterns.
 * URL check is run first.
 */
export function inspectUserText(text: string): ContentFilterVerdict {
  if (BLOCKED_URL_PATTERN.test(text)) {
    return { ok: false, reason: "blocked_url" };
  }
  if (BLOCKED_TERM_PATTERN.test(text)) {
    return { ok: false, reason: "blocked_term" };
  }
  return { ok: true };
}

interface MessagePart {
  type: string;
  text?: string;
  [key: string]: unknown;
}

interface Message {
  role: string;
  parts?: MessagePart[];
  [key: string]: unknown;
}

function getOpenAiApiKey(): string | undefined {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  return apiKey || undefined;
}

function isOpenAiModerationEnabled(): boolean {
  return process.env.OPENAI_MODERATION_ENABLED?.trim() !== "0";
}

function getUserTextParts(messages: unknown): string[] {
  if (!Array.isArray(messages)) {
    return [];
  }

  const textParts: string[] = [];

  for (const message of messages) {
    if (message && typeof message === "object" && "role" in message && message.role === "user") {
      const msg = message as Message;
      if (Array.isArray(msg.parts)) {
        for (const part of msg.parts) {
          if (part && typeof part === "object" && part.type === "text" && typeof part.text === "string") {
            textParts.push(part.text);
          }
        }
      }
    }
  }

  return textParts;
}

function hasBlockedModerationCategory(result: unknown): boolean {
  if (!result || typeof result !== "object" || !("categories" in result)) {
    return false;
  }

  const categories = result.categories;
  if (!categories || typeof categories !== "object") {
    return false;
  }

  return Object.values(MODERATION_BLOCKED_CATEGORIES).some(
    (category) => categories[category as keyof typeof categories] === true,
  );
}

async function inspectOpenAiModeration(textParts: string[]): Promise<ContentFilterVerdict> {
  const input = textParts.map((text) => text.trim()).filter(Boolean);
  const apiKey = getOpenAiApiKey();
  if (!(isOpenAiModerationEnabled() && apiKey) || input.length === 0) {
    return { ok: true };
  }

  try {
    const response = await fetch(OPENAI_MODERATION_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: CONFIG.MODERATION_MODEL,
        input,
      }),
    });

    if (!response.ok) {
      console.error("OpenAI moderation request failed.", {
        status: response.status,
        statusText: response.statusText,
        body: (await response.text()).slice(0, 500),
      });
      return { ok: false, reason: "moderation_unavailable" };
    }

    const body = (await response.json()) as { results?: unknown[] };
    if (!Array.isArray(body.results)) {
      console.error("OpenAI moderation response was missing results.", {
        body,
      });
      return { ok: false, reason: "moderation_unavailable" };
    }

    return body.results.some(hasBlockedModerationCategory) ? { ok: false, reason: "moderation_flagged" } : { ok: true };
  } catch (error) {
    console.error("OpenAI moderation request threw.", {
      error: error instanceof Error ? error.message : String(error),
    });
    return { ok: false, reason: "moderation_unavailable" };
  }
}

/**
 * Iterates through all user messages in a chat history, extracts their text parts,
 * and inspects them for policy violations.
 */
export function inspectUserMessages(messages: unknown): ContentFilterVerdict {
  for (const text of getUserTextParts(messages)) {
    const verdict = inspectUserText(text);
    if (!verdict.ok) {
      return verdict;
    }
  }

  return { ok: true };
}

export async function inspectUserMessagesWithModeration(messages: unknown): Promise<ContentFilterVerdict> {
  const textParts = getUserTextParts(messages);

  for (const text of textParts) {
    const verdict = inspectUserText(text);
    if (!verdict.ok) {
      return verdict;
    }
  }

  return inspectOpenAiModeration(textParts);
}
