export const RESOURCE_CATEGORIES = {
  COOKIES: "cookies",
  REQUESTS: "requests",
} as const;

export type ResourceCategory = (typeof RESOURCE_CATEGORIES)[keyof typeof RESOURCE_CATEGORIES];

export const LENSES = {
  GENERAL_KNOWLEDGE: "general knowledge",
  PERFORMANCE: "performance",
  SECURITY: "security",
  RELIABILITY: "reliability",
  PRIVACY: "privacy",
} as const;

export type Lens = (typeof LENSES)[keyof typeof LENSES];

export const ROLES = {
  DEVELOPER: "developer",
  CUSTOMER_SUCCESS: "customer success",
  BUSINESS_DEVELOPMENT: "business development",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const DEFAULT_TARGET_URLS = ["https://github.com", "https://google.com", "https://gizmodo.com"] as const;
