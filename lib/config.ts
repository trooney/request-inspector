const MODELS = {
  GPT_5_NANO: "gpt-5-nano",
  GPT_5_MINI: "gpt-5-mini",
  GPT_5_4_MINI: "gpt-5.4-mini",
  GPT_5_4: "gpt-5.4",
  GPT_5_5: "gpt-5.5",
} as const;

const ENVIRONMENT_MODELS = {
  DEVELOPMENT: {
    DEFAULT: MODELS.GPT_5_NANO,
    FOCUS_ITEMS: MODELS.GPT_5_NANO,
  },
  PRODUCTION: {
    DEFAULT: MODELS.GPT_5_5,
    FOCUS_ITEMS: MODELS.GPT_5_4_MINI,
  },
} as const;

const ACTIVE_ENVIRONMENT_MODELS =
  process.env.NODE_ENV === "production" ? ENVIRONMENT_MODELS.PRODUCTION : ENVIRONMENT_MODELS.DEVELOPMENT;

const MODEL_CONFIG = {
  MODELS, // Available OpenAI model IDs used by the app.
  ENVIRONMENT_MODELS, // App model choices by runtime environment.
  DEFAULT_MODEL: ACTIVE_ENVIRONMENT_MODELS.DEFAULT, // Main model for the streaming inspector agent.
  FOCUS_ITEMS_MODEL: ACTIVE_ENVIRONMENT_MODELS.FOCUS_ITEMS, // Model for the focused curation pass that rewrites selected findings.
  MODERATION_MODEL: "omni-moderation-latest", // OpenAI moderation model for pre-agent user input checks.
} as const;

const TOOL_LIMIT_CONFIG = {
  DEFAULT_MAX_TERMS: 50, // Reserved default result count for term-search tools; currently not read by call sites.
  MAX_TERMS_LIMIT: 200, // Largest requested term-search limit accepted by tool schemas.
  DEFAULT_STATS_LIMIT: 10, // Default number of capture-stat rows returned when the model does not ask for a count.
  MAX_STATS_LIMIT: 25, // Largest capture-stat row count accepted by the stats tool.
  INLINE_RESOURCE_REF_LIMIT: 15, // Maximum resource refs included inline in compact tool/API responses.
  MAX_RESOURCE_REF_PAGE_LIMIT: 50, // Maximum resource refs returned by paged resource-list APIs.
} as const;

const CHAT_LIMIT_CONFIG = {
  MAX_AGENT_STEPS: 15, // Maximum tool-loop steps before the agent run is stopped.
  MAX_CHAT_REQUEST_BODY_CHARS: 96_000, // Maximum raw JSON request body size accepted by POST /api/chat.
  MAX_CHAT_MESSAGES: 30, // Maximum UI messages accepted in one chat request.
  MAX_CHAT_MESSAGE_TEXT_CHARS: 4_000, // Maximum text length for a single user message part.
  MAX_CHAT_TOTAL_TEXT_CHARS: 32_000, // Maximum combined user text length across one chat request.
} as const;

const CAPTURE_CONFIG = {
  NAVIGATION_TIMEOUT_MS: 30_000, // Playwright navigation timeout for a single capture attempt.
} as const;

export const CONFIG = {
  ...MODEL_CONFIG,
  ...TOOL_LIMIT_CONFIG,
  ...CHAT_LIMIT_CONFIG,
  ...CAPTURE_CONFIG,
} as const;
