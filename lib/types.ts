import type { Lens, Role } from "./constants";

export type { Lens, Role };

export const RESOURCE_TABLES = {
  REQUESTS: "requests",
  COOKIES: "cookies",
} as const;

export const RESOURCE_TABLE_VALUES = [RESOURCE_TABLES.REQUESTS, RESOURCE_TABLES.COOKIES] as const;

export type ResourceTableName = (typeof RESOURCE_TABLE_VALUES)[number];

export const RESOURCE_KINDS = {
  REQUEST: "request",
  COOKIE: "cookie",
} as const;

export const RESOURCE_KIND_VALUES = [RESOURCE_KINDS.REQUEST, RESOURCE_KINDS.COOKIE] as const;

export type ResourceKind = (typeof RESOURCE_KIND_VALUES)[number];

export const RESOURCE_DIRECTIONS = {
  REQUEST: "request",
  RESPONSE: "response",
} as const;

export const RESOURCE_DIRECTION_VALUES = [RESOURCE_DIRECTIONS.REQUEST, RESOURCE_DIRECTIONS.RESPONSE] as const;

type ResourceDirection = (typeof RESOURCE_DIRECTION_VALUES)[number];

export const CAPTURE_STATUSES = {
  PENDING: "pending",
  CAPTURING: "capturing",
  IMPORTING: "importing",
  READY: "ready",
  FAILED: "failed",
} as const;

type CaptureStatus = (typeof CAPTURE_STATUSES)[keyof typeof CAPTURE_STATUSES];

export const CAPTURE_FAILURE_TYPES = {
  NAVIGATION_FAILED: "navigation_failed",
  HTTP_STATUS_BLOCKED: "http_status_blocked",
  NOT_FOUND: "not_found",
  SSL_OR_NETWORK_ERROR: "ssl_or_network_error",
  CHALLENGE_OR_BOT_PROTECTION: "challenge_or_bot_protection",
  TIMEOUT: "timeout",
  SETUP_FAILED: "setup_failed",
} as const;

type CaptureFailureType = (typeof CAPTURE_FAILURE_TYPES)[keyof typeof CAPTURE_FAILURE_TYPES];

export interface ResourceRef {
  captureId: string;
  table: ResourceTableName;
  kind: ResourceKind;
  id: string;
}

export interface CaptureMeta {
  captureId: string;
  targetUrl: string;
  status: CaptureStatus;
  stage: string; // user-facing stage string
  error?: string; // short user-facing failure copy
  failureRef?: string; // failure reference if failed
  summaryRef?: string; // summary reference if ready
  createdAt: string;
  updatedAt: string;
}

export interface CandidateFinding {
  id: string;
  primaryRef: ResourceRef;
  lens: Lens;
  reason: string;
  metric?: string;
}

export interface PublishedFinding {
  id: string;
  title: string;
  claim: string;
  description?: string;
  primaryRef: ResourceRef;
  supportingRefs: ResourceRef[];
  lens: Lens;
  reason: string;
  metric?: string;
  nextAction?: string;
}

export interface CaptureSummary {
  captureId: string;
  targetUrl: string;
  siteName: string;
  pageSize?: number;
  loadTime?: number;
  verticalCategory?: string;
  totalRequests: number;
  totalCookies: number;
  totalHosts: number;
}

export interface CaptureEvidenceSummary {
  requests: {
    id: string;
    method: string;
    url: string;
    host: string;
    status: number;
    mimeType: string;
    size?: number;
    timeMs?: number;
  }[];
  cookies: {
    id: string;
    name: string;
    value: string;
    domain: string;
    path: string;
    httpOnly: boolean;
    secure: boolean;
    sameSite?: string;
    direction: ResourceDirection;
    requestId: string;
  }[];
}

export interface CaptureFailure {
  captureId: string;
  type: CaptureFailureType;
  url: string;
  finalUrl?: string;
  status?: number;
  timeoutMs?: number;
  lastKnownUrl?: string;
  reason: string;
  details?: string;
}

// Product Resource Detail types for display in Resource Explorer
export interface RequestDetail {
  id: string;
  method: string;
  url: string;
  host: string;
  path: string;
  status: number;
  mimeType: string;
  size?: number;
  timeMs?: number;
  requestHeaders: { name: string; value: string }[];
  responseHeaders: { name: string; value: string }[];
  requestCookies: { name: string; value: string }[];
  responseCookies: { name: string; value: string }[];
  httpVersion?: string;
  waitMs?: number;
  receiveMs?: number;
  tlsVersion?: string;
  tlsCertExpiry?: string;
  requestPayload?: PayloadMetadata;
  responsePayload?: PayloadMetadata;
}

export interface CookieDetail {
  id: string;
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite?: string;
  isRequestCookie: boolean;
  requestId: string;
}

export interface PayloadMetadata {
  direction: ResourceDirection;
  contentType?: string;
  hasBody: boolean;
  size?: number;
  hash?: string;
}
