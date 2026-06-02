"use client";

import { useChat } from "@ai-sdk/react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  DatabaseIcon,
  FileTextIcon,
  GlobeIcon,
  InfoIcon,
  PlayIcon,
  SparklesIcon,
  XCircleIcon,
} from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useState } from "react";
import {
  Confirmation,
  ConfirmationAction,
  ConfirmationActions,
  ConfirmationRequest,
  ConfirmationTitle,
} from "@/components/ai-elements/confirmation";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@/components/ai-elements/reasoning";
import {
  ResourceItem,
  ResourceItemBadge,
  ResourceItemContent,
  ResourceItemLabel,
  ResourceItemList,
  ResourceItemMetric,
} from "@/components/ai-elements/resource-item";
import { PromptInput, PromptInputSubmit, PromptInputTextarea } from "@/components/ai-elements/simple-prompt-input";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import { Tool, ToolContent, ToolHeader, ToolOutput } from "@/components/ai-elements/tool";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { createFixedMessage } from "@/lib/ai/fixed-messages";
import type { InspectorUIMessage } from "@/lib/ai/inspector-agent";
import { DEFAULT_TARGET_URLS, RESOURCE_CATEGORIES } from "@/lib/constants";
import { formatOverviewBytes, formatOverviewLoadTime } from "@/lib/display-formatting";
import {
  CAPTURE_STATUSES,
  type CandidateFinding,
  type CaptureMeta,
  type CaptureSummary,
  type Lens,
  type PublishedFinding,
  RESOURCE_KINDS,
  type ResourceRef,
  type Role,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { CaptureStatsCard } from "./capture-stats-card";
import {
  getCaptureStatsFromPart,
  getFindingsFromPart,
  getResourceDetailFromPart,
  getResourceRefKey,
  getResourceRefsFromPart,
  getResourceToolLoadingLabel,
  isFindingsPart,
  isResourceRefsToolType,
  isSameResourceRef,
  type ResourceRefItem,
} from "./chat-part-decoding";
import { getIsReasoningStreaming, getReasoningTextFromParts, isReasoningPart } from "./reasoning-message-parts";
import { ResourceDetailCard } from "./resource-detail-card";
import { SteeringPrompt } from "./steering-prompt";
import { useWorkspace } from "./workspace-context";

const INLINE_RESOURCE_REF_PATTERN = /^(req|request|cookie)_(\d+)$/i;
export function getErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== "object") return fallback;
  const value = (error as { error?: unknown }).error;
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && typeof (value as { message?: unknown }).message === "string") {
    return (value as { message: string }).message;
  }
  return fallback;
}

function getPartKey(messageId: string, part: unknown, index: number): string {
  if (!part || typeof part !== "object") return messageId;

  const record = part as { type?: unknown; toolCallId?: unknown; id?: unknown; text?: unknown };
  const type = typeof record.type === "string" ? record.type : "part";
  const id = typeof record.toolCallId === "string" ? record.toolCallId : record.id;
  if (typeof id === "string") return `${messageId}-${type}-${id}`;

  return `${messageId}-${type}-${index}`;
}

function isTextPart(part: unknown): part is { type: "text"; text: string } {
  const record = part as { type?: unknown; text?: unknown };
  return Boolean(part && typeof part === "object" && record.type === "text" && typeof record.text === "string");
}

function getInlineResourceRefKey(value: string): string | null {
  const match = value.trim().match(INLINE_RESOURCE_REF_PATTERN);
  if (!match) return null;

  return `${match[1].toLowerCase()}_${match[2]}`;
}

export function resolveInlineResourceRef(value: string, refs: Map<string, ResourceRef>): ResourceRef | null {
  const key = getInlineResourceRefKey(value);
  return key ? (refs.get(key) ?? null) : null;
}

function getInlineResourceRefAliases(ref: ResourceRef): string[] {
  switch (ref.kind) {
    case RESOURCE_KINDS.REQUEST:
      return [`req_${ref.id}`, `request_${ref.id}`];
    case RESOURCE_KINDS.COOKIE:
      return [`cookie_${ref.id}`];
    default:
      return [];
  }
}

export function collectInlineResourceRefs(parts: unknown[]): Map<string, ResourceRef> {
  const refs = new Map<string, ResourceRef>();
  const addRef = (ref: ResourceRef) => {
    for (const alias of getInlineResourceRefAliases(ref)) {
      refs.set(alias.toLowerCase(), ref);
    }
  };

  for (const part of parts) {
    const partResourceRefs = getResourceRefsFromPart(part);
    if (partResourceRefs) {
      for (const resource of partResourceRefs.resources) {
        addRef(resource.ref);
      }
    }

    const partResourceDetail = getResourceDetailFromPart(part);
    if (partResourceDetail) {
      addRef(partResourceDetail.ref);
    }

    for (const finding of getFindingsFromPart(part)) {
      addRef(finding.primaryRef);
      for (const ref of finding.supportingRefs ?? []) {
        addRef(ref);
      }
    }
  }

  return refs;
}

export function getUniqueMessageKey(messageId: string, counts: Map<string, number>): string {
  const count = counts.get(messageId) ?? 0;
  counts.set(messageId, count + 1);

  return count === 0 ? messageId : `${messageId}-duplicate-${count}`;
}

export function getFinderCandidatesToolTitle(candidateCount: number): string {
  return `Finder Candidates · ${candidateCount} found`;
}

export function getInspectResourceToolTitle(part: unknown): string {
  if (!part || typeof part !== "object") return "Inspect resource";

  const record = part as {
    input?: { ref?: { kind?: string } };
    output?: { ref?: { kind?: string } };
  };

  const partResourceDetail = getResourceDetailFromPart(part);
  const kind = partResourceDetail?.ref?.kind || record.input?.ref?.kind || record.output?.ref?.kind;

  if (kind === "cookie") {
    return "Inspect cookie";
  }
  if (kind === "request") {
    return "Inspect request";
  }
  return "Inspect resource";
}

export function getSelectedResourcePlaceholder(
  selectedResource: ResourceRef | null | undefined,
  includeSelectedResource: boolean,
): string {
  if (!(selectedResource && includeSelectedResource)) return "Ask a question about the capture...";

  switch (selectedResource.kind) {
    case "request":
      return "Ask about timing, headers, cookies, or payload details...";
    case "cookie":
      return "Ask about flags, domain scope, or where it was sent...";
    default:
      return `Ask about selected ${selectedResource.kind}...`;
  }
}

export function getFindingTooltipText(item: PublishedFinding): string {
  return `Why this surfaced: ${item.reason} Evidence: ${item.primaryRef.kind} ${item.primaryRef.id}.`;
}

function pluralize(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function getDomainName(url?: string): string {
  if (!url) return "this capture";
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, "");
  } catch {
    return url;
  }
}

function getSiteDescription(summary: CaptureSummary | null | undefined, targetUrl: string): string {
  if (!summary)
    return "This site is a general-purpose web destination. Analyzing its initial traffic profiles the page structure, external dependencies, and performance characteristics.";

  const category = summary.verticalCategory || "General";
  const name = getDomainName(targetUrl);

  switch (category) {
    case "Government":
      return `${name} is an official government portal or public service website. The captured traffic logs represent public content delivery, secure request configurations, and institutional headers.`;
    case "Education":
      return `${name} is an educational institution or academic resource platform. The captured session profiles its layout, media files, and document resources.`;
    case "Developer Tools":
      return `${name} is a developer tool or repository hosting platform. The captured traffic contains code resources, developer APIs, and authentication or delivery services.`;
    case "Search Engine":
      return `${name} is a search engine and entry point for web navigation. The captured network session details the payload size, initial requests, and search-optimized endpoints loaded.`;
    case "E-Commerce":
      return `${name} appears to be an e-commerce platform or online storefront. The captured network session highlights the loaded requests, product resources, and tracking scripts during a standard storefront visit.`;
    case "Technology":
      return `${name} is a technology website or digital service. The capture profiles the underlying frameworks, web components, and service integrations loaded during initialization.`;
    default:
      return `${name} is a general-purpose web destination. Analyzing its initial traffic profiles the page structure, external dependencies, and performance characteristics.`;
  }
}

export function getSiteMetricsDescription(summary: CaptureSummary | null | undefined): string {
  if (!summary) {
    return "Capture metrics were not available for this overview.";
  }

  const loadTime = formatOverviewLoadTime(summary.loadTime);
  const requestCount = summary.totalRequests ?? 0;
  const hostCount = summary.totalHosts ?? 0;
  const cookieCount = summary.totalCookies ?? 0;
  const category = summary.verticalCategory || "General";

  return `In this initial capture, the ${category.toLowerCase()} page transferred about ${formatOverviewBytes(summary.pageSize)} and loaded in ${loadTime}. It made ${pluralize(requestCount, "request")} across ${pluralize(hostCount, "host")} and set ${pluralize(cookieCount, "cookie")}.`;
}

function getCaptureHeadline(summary: CaptureSummary | null | undefined, targetUrl: string): string {
  if (!summary) return getDomainName(targetUrl);

  const name = getDomainName(targetUrl);
  const category = (summary.verticalCategory || "General").toLowerCase();
  const parts = [
    `${category} site`,
    `${formatOverviewLoadTime(summary.loadTime)} load`,
    `${pluralize(summary.totalRequests ?? 0, "request")} across ${pluralize(summary.totalHosts ?? 0, "host")}`,
  ];
  return `${name} — ${parts.join(", ")}`;
}

function renderFindings({
  items,
  selectedFindingKey,
  itemKeyPrefix,
  onSelect,
  onSelectSupportingRef,
}: {
  items: PublishedFinding[];
  selectedFindingKey?: string | null;
  itemKeyPrefix: string;
  onSelect: (item: PublishedFinding, key: string) => void;
  onSelectSupportingRef: (ref: ResourceRef) => void;
}) {
  if (items.length === 0) {
    return (
      <div className="mt-2 text-xs text-muted-foreground bg-muted/40 p-2.5 rounded border border-border/50">
        No notable signals were found for the selected lens in this capture.
      </div>
    );
  }

  return (
    <div className="space-y-2 mt-2">
      {items.length < 3 && (
        <p className="text-[10px] text-muted-foreground italic">
          Only {items.length} notable {items.length === 1 ? "signal" : "signals"} found for the selected lens; showing
          all available.
        </p>
      )}
      <TooltipProvider>
        <ResourceItemList>
          {items.map((item, index) => {
            const itemKey = `${itemKeyPrefix}:${item.id}:${index}`;
            const supportingRefs = item.supportingRefs ?? [];
            const isSelected = selectedFindingKey === itemKey;
            return (
              <div key={itemKey} className="space-y-1">
                <button
                  type="button"
                  className={cn(
                    "flex w-full items-center gap-2 border-border/60 border-b px-1.5 py-1.5 text-left text-xs transition-colors hover:bg-muted/40",
                    isSelected && "bg-primary/5",
                  )}
                  onClick={() => onSelect(item, itemKey)}
                  title={item.description || item.claim}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <ResourceItemBadge>{item.lens}</ResourceItemBadge>
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{item.title}</span>
                      <span className="text-muted-foreground"> — {item.claim}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span
                          className="inline-flex size-4 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                          aria-label="Why this surfaced"
                        >
                          <InfoIcon className="size-3" aria-hidden="true" />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-72 text-xs leading-normal">
                        {getFindingTooltipText(item)}
                      </TooltipContent>
                    </Tooltip>
                    <ResourceItemMetric>{item.metric}</ResourceItemMetric>
                  </span>
                </button>
                {supportingRefs.length > 0 && (
                  <div className="flex flex-wrap gap-1 pl-2">
                    {supportingRefs.map((ref) => (
                      <button
                        type="button"
                        key={getResourceRefKey(ref)}
                        className="rounded border border-border/70 px-1.5 py-0.5 font-mono text-[10px] text-primary hover:border-primary/50 hover:bg-primary/5"
                        onClick={() => onSelectSupportingRef(ref)}
                      >
                        {ref.kind} {ref.id}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </ResourceItemList>
      </TooltipProvider>
    </div>
  );
}

function getResourceCategoryTitle(category?: string): string {
  switch (category) {
    case RESOURCE_CATEGORIES.COOKIES:
      return "Captured Cookies";
    case RESOURCE_CATEGORIES.REQUESTS:
      return "Captured Requests";
    default:
      return "Captured Resources";
  }
}

export function getResourceRefsToolTitle({
  category,
  title,
  total,
  resourceCount,
}: {
  category?: string;
  title?: string;
  total?: number;
  resourceCount: number;
}): string {
  if (title) return title;
  return `${getResourceCategoryTitle(category)} · ${total ?? resourceCount}`;
}

function renderResourceRefs({
  resources,
  category,
  selectedResource,
  onSelect,
  total,
  limit,
  hasMore,
  canLoadMore = false,
}: {
  resources: ResourceRefItem[];
  category?: string;
  selectedResource?: ResourceRef | null;
  onSelect: (ref: ResourceRef) => void;
  total?: number;
  limit?: number;
  hasMore?: boolean;
  canLoadMore?: boolean;
}) {
  if (resources.length === 0) return null;

  const panelKey = [
    category ?? "resources",
    total ?? resources.length,
    hasMore ? "more" : "done",
    resources.map((resource) => getResourceRefKey(resource.ref)).join("|"),
  ].join(":");

  return (
    <ResourceRefsPanel
      key={panelKey}
      resources={resources}
      category={category}
      selectedResource={selectedResource}
      onSelect={onSelect}
      total={total}
      limit={limit}
      hasMore={hasMore}
      canLoadMore={canLoadMore}
    />
  );
}

function ResourceRefsPanel({
  resources: initialResources,
  category,
  selectedResource,
  onSelect,
  total,
  limit,
  hasMore,
  canLoadMore,
}: {
  resources: ResourceRefItem[];
  category?: string;
  selectedResource?: ResourceRef | null;
  onSelect: (ref: ResourceRef) => void;
  total?: number;
  limit?: number;
  hasMore?: boolean;
  canLoadMore: boolean;
}) {
  const [resources, setResources] = useState(initialResources);
  const [currentPage, setCurrentPage] = useState(1);
  const [currentTotal, setCurrentTotal] = useState(total);
  const [currentHasMore, setCurrentHasMore] = useState(Boolean(hasMore));
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const loadMore = async () => {
    const captureId = resources[0]?.ref.captureId;
    if (!(canLoadMore && category && captureId && limit)) return;

    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const nextPage = currentPage + 1;
      const params = new URLSearchParams({
        captureId,
        category,
        page: String(nextPage),
        limit: String(limit),
      });
      const res = await fetch(`/api/resources?${params.toString()}`);
      if (!res.ok) {
        throw new Error("Failed to load more resources.");
      }
      const json = (await res.json()) as {
        resources?: ResourceRefItem[];
        total?: number;
        hasMore?: boolean;
      };
      const nextResources = Array.isArray(json.resources) ? json.resources : [];
      setResources((currentResources) => {
        const existingKeys = new Set(currentResources.map((resource) => getResourceRefKey(resource.ref)));
        return [
          ...currentResources,
          ...nextResources.filter((resource) => !existingKeys.has(getResourceRefKey(resource.ref))),
        ];
      });
      setCurrentPage(nextPage);
      setCurrentTotal(json.total ?? currentTotal);
      setCurrentHasMore(Boolean(json.hasMore));
    } catch (err) {
      setLoadMoreError((err as Error).message);
    } finally {
      setLoadingMore(false);
    }
  };

  const showLoadMore = canLoadMore && currentHasMore && currentTotal !== undefined && limit !== undefined;

  return (
    <div className="space-y-2 mt-2">
      <div className="flex max-h-[280px] flex-col gap-1.5 overflow-y-auto pr-1">
        {resources.map((resource) => {
          const isSelected = isSameResourceRef(selectedResource, resource.ref);
          return (
            <button
              type="button"
              key={getResourceRefKey(resource.ref)}
              onClick={() => onSelect(resource.ref)}
              className={`flex items-center justify-between gap-2 text-left text-xs border rounded px-2.5 py-1.5 transition-colors hover:border-primary/50 ${
                isSelected ? "border-primary bg-primary/5" : "border-border"
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0 flex-1">
                <DatabaseIcon className="size-3 text-primary shrink-0" />
                <span className="font-mono font-medium truncate">{resource.label}</span>
              </span>
              {resource.sublabel && (
                <span className="text-[10px] text-muted-foreground shrink-0 truncate max-w-[45%]">
                  {resource.sublabel}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {loadMoreError && <p className="text-[10px] text-destructive">{loadMoreError}</p>}
      {currentHasMore && currentTotal !== undefined && (
        <div className="flex items-center justify-between mt-1">
          {showLoadMore && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[10px]"
              onClick={loadMore}
              disabled={loadingMore}
            >
              {loadingMore ? <Spinner className="size-3" /> : <ChevronDownIcon className="size-3" />}
              Load more
            </Button>
          )}
          <span className="text-xs text-muted-foreground ml-auto">
            Showing {resources.length} of {currentTotal}
          </span>
        </div>
      )}
    </div>
  );
}

export function AgentWorkflow() {
  const {
    activeCaptureId,
    setActiveCaptureId,
    role,
    setRole,
    lens,
    setLens,
    selectedResource,
    setSelectedResource,
    rolePromptCanceled,
    setRolePromptCanceled,
    lensPromptCanceled,
    setLensPromptCanceled,
    newSession,
  } = useWorkspace();

  const [urlInput, setUrlInput] = useState("");
  const [showApproval, setShowApproval] = useState(false);
  const [pendingUrl, setPendingUrl] = useState("");
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [captureMeta, setCaptureMeta] = useState<CaptureMeta | null>(null);
  const [captureSummary, setCaptureSummary] = useState<CaptureSummary | null>(null);
  const [siteOverviewCollapsed, setSiteOverviewCollapsed] = useState(false);
  const [askAboutSelectedResource, setAskAboutSelectedResource] = useState(true);

  // Chat integration
  const { messages, sendMessage, status, setMessages } = useChat<InspectorUIMessage>();
  const isChatBusy = status === "submitted" || status === "streaming";
  const [chatInput, setChatInput] = useState("");
  const [selectedFinding, setSelectedFinding] = useState<{ key: string; ref: ResourceRef } | null>(null);

  const selectResource = useCallback(
    (ref: ResourceRef | null) => {
      setSelectedResource(ref);
      setAskAboutSelectedResource(Boolean(ref));
    },
    [setSelectedResource],
  );

  const toggleSelectedResource = useCallback(
    (ref: ResourceRef) => {
      selectResource(isSameResourceRef(selectedResource, ref) ? null : ref);
    },
    [selectResource, selectedResource],
  );

  const toggleFinding = useCallback(
    (item: PublishedFinding, key: string) => {
      if (selectedFinding?.key === key) {
        setSelectedFinding(null);
        selectResource(null);
        return;
      }

      setSelectedFinding({ key, ref: item.primaryRef });
      selectResource(item.primaryRef);
    },
    [selectResource, selectedFinding],
  );

  const renderToolExecution = (part: unknown, partKey: string) => {
    if (!part || typeof part !== "object") return null;
    const toolPart = part as {
      type?: unknown;
      state?: unknown;
      input?: Record<string, unknown>;
      output?: {
        candidates?: unknown[];
        items?: unknown[];
        resources?: unknown[];
        category?: string;
      };
      errorText?: string;
    };
    const type = toolPart.type;
    if (typeof type !== "string" || !type.startsWith("tool-")) return null;

    if (type === "tool-publishFindings") return null;

    const state = toolPart.state as string;
    const isCompleted = state === "output-available" || state === "result";
    let displayState = "input-available";
    if (toolPart.errorText) {
      displayState = "output-error";
    } else if (isCompleted) {
      displayState = "output-available";
    }

    if (type === "tool-runFinders") {
      const candidates = (toolPart.output?.candidates || []) as CandidateFinding[];
      let outputNode: React.ReactNode = null;

      if (isCompleted) {
        if (candidates.length === 0) {
          outputNode = <p className="text-muted-foreground italic">No candidate findings discovered.</p>;
        } else {
          const hasMore = candidates.length > 15;
          const displayedCandidates = candidates.slice(0, 15);
          outputNode = (
            <div className="space-y-2">
              <ResourceItemList>
                {displayedCandidates.map((candidate) => {
                  const isSelected = isSameResourceRef(selectedResource, candidate.primaryRef);
                  return (
                    <ResourceItem
                      key={candidate.id}
                      selected={isSelected}
                      onClick={() => toggleSelectedResource(candidate.primaryRef)}
                      title={candidate.reason}
                    >
                      <ResourceItemContent>
                        <ResourceItemBadge>{candidate.lens}</ResourceItemBadge>
                        <ResourceItemLabel>{candidate.reason}</ResourceItemLabel>
                      </ResourceItemContent>
                      <ResourceItemMetric>{candidate.metric}</ResourceItemMetric>
                    </ResourceItem>
                  );
                })}
              </ResourceItemList>
              {hasMore && <p className="text-[10px] text-muted-foreground/60 italic pl-1">Hiding extra results...</p>}
            </div>
          );
        }
      } else {
        outputNode = (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner className="size-3.5 text-primary" />
            <span>Running deterministic finders for the selected lens...</span>
          </div>
        );
      }

      return (
        <Tool defaultOpen={Boolean(toolPart.errorText)}>
          <ToolHeader
            title={isCompleted ? getFinderCandidatesToolTitle(candidates.length) : undefined}
            type="tool-runFinders"
            state={displayState}
          />
          <ToolContent>
            <ToolOutput errorText={toolPart.errorText} output={outputNode} />
          </ToolContent>
        </Tool>
      );
    }

    if (type === "tool-curateFocusItems") {
      const outputNode = isCompleted ? (
        renderFindings({
          items: getFindingsFromPart(part),
          selectedFindingKey: selectedFinding?.key,
          itemKeyPrefix: partKey,
          onSelectSupportingRef: selectResource,
          onSelect: toggleFinding,
        })
      ) : (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3.5 text-primary" />
          <span>Curating findings into key focus items...</span>
        </div>
      );

      return (
        <Tool key={`${partKey}-${displayState}`} defaultOpen={isCompleted}>
          <ToolHeader type={type} state={displayState} />
          <ToolContent>
            <ToolOutput errorText={toolPart.errorText} output={outputNode} />
          </ToolContent>
        </Tool>
      );
    }

    if (isResourceRefsToolType(type)) {
      const partResourceRefs = getResourceRefsFromPart(part);
      let outputNode: React.ReactNode = (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3.5 text-primary" />
          <span>{getResourceToolLoadingLabel(type)}</span>
        </div>
      );

      if (isCompleted) {
        outputNode = partResourceRefs
          ? renderResourceRefs({
              resources: partResourceRefs.resources,
              category: partResourceRefs.category,
              selectedResource,
              onSelect: toggleSelectedResource,
              total: partResourceRefs.total,
              limit: partResourceRefs.limit,
              hasMore: partResourceRefs.hasMore,
              canLoadMore: type === "tool-listResources",
            })
          : null;
      }

      const refsTitle =
        isCompleted && partResourceRefs
          ? getResourceRefsToolTitle({
              category: partResourceRefs.category,
              title: partResourceRefs.title,
              total: partResourceRefs.total,
              resourceCount: partResourceRefs.resources.length,
            })
          : undefined;

      return (
        <Tool defaultOpen={isCompleted}>
          <ToolHeader title={refsTitle} type={type} state={displayState} />
          <ToolContent>
            <ToolOutput errorText={toolPart.errorText} output={outputNode} />
          </ToolContent>
        </Tool>
      );
    }

    if (type === "tool-inspectResource") {
      const partResourceDetail = getResourceDetailFromPart(part);
      let outputNode: React.ReactNode = (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3.5 text-primary" />
          <span>Inspecting resource...</span>
        </div>
      );

      if (isCompleted) {
        outputNode = partResourceDetail ? (
          <ResourceDetailCard
            resourceRef={partResourceDetail.ref}
            primary={partResourceDetail.primary}
            related={partResourceDetail.related}
          />
        ) : null;
      }

      return (
        <Tool defaultOpen={isCompleted}>
          <ToolHeader title={getInspectResourceToolTitle(part)} type={type} state={displayState} />
          <ToolContent>
            <ToolOutput errorText={toolPart.errorText} output={outputNode} />
          </ToolContent>
        </Tool>
      );
    }

    if (type === "tool-captureStats") {
      const partCaptureStats = getCaptureStatsFromPart(part);
      let outputNode: React.ReactNode = (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3.5 text-primary" />
          <span>Calculating capture statistics...</span>
        </div>
      );

      if (isCompleted) {
        outputNode = partCaptureStats ? (
          <CaptureStatsCard
            groupBy={partCaptureStats.groupBy}
            totals={partCaptureStats.totals}
            groups={partCaptureStats.groups}
          />
        ) : null;
      }

      return (
        <Tool defaultOpen={isCompleted}>
          <ToolHeader type={type} state={displayState} />
          <ToolContent>
            <ToolOutput errorText={toolPart.errorText} output={outputNode} />
          </ToolContent>
        </Tool>
      );
    }

    // Generic fallback for any other tool-* part types
    const displayOutput = toolPart.output ? (
      <pre className="bg-muted p-2.5 rounded border border-border text-[10px] font-mono overflow-x-auto max-h-[300px] leading-normal w-full">
        <code>{JSON.stringify(toolPart.output, null, 2)}</code>
      </pre>
    ) : null;

    return (
      <Tool defaultOpen={isCompleted}>
        <ToolHeader type={type} state={displayState} />
        <ToolContent>
          <ToolOutput errorText={toolPart.errorText} output={displayOutput} />
        </ToolContent>
      </Tool>
    );
  };

  const hasAgentOutput = messages.some((message) =>
    message.parts.some((part) => {
      if (!part || typeof part !== "object") return false;
      const type = (part as { type?: unknown }).type;
      return typeof type === "string" && (type.startsWith("tool-") || type.startsWith("data-"));
    }),
  );

  const isSiteOverviewCollapsed = siteOverviewCollapsed || isChatBusy || hasAgentOutput;

  // SSE stream for capture status
  useEffect(() => {
    if (!activeCaptureId) {
      const timer = setTimeout(() => {
        setCaptureMeta(null);
        setCaptureSummary(null);
      }, 0);
      return () => clearTimeout(timer);
    }

    const eventSource = new EventSource(`/api/captures/${activeCaptureId}/status`);

    eventSource.onmessage = (event) => {
      try {
        const meta = JSON.parse(event.data) as CaptureMeta;
        setCaptureMeta(meta);
        if (meta.status === CAPTURE_STATUSES.READY || meta.status === CAPTURE_STATUSES.FAILED) {
          eventSource.close();
        }
      } catch (err) {
        console.error("Failed to parse SSE capture status:", err);
      }
    };

    eventSource.onerror = () => {
      setCaptureMeta({
        captureId: activeCaptureId,
        targetUrl: "",
        status: CAPTURE_STATUSES.FAILED,
        stage: "Capture not found",
        error: "Capture status could not be loaded.",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      eventSource.close();
    };

    return () => {
      eventSource.close();
    };
  }, [activeCaptureId]);

  useEffect(() => {
    if (!activeCaptureId || captureMeta?.status !== CAPTURE_STATUSES.READY) return;

    let canceled = false;
    fetch(`/api/captures/${activeCaptureId}/summary`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch capture summary");
        return res.json();
      })
      .then((json: { summary: CaptureSummary }) => {
        if (!canceled) setCaptureSummary(json.summary);
      })
      .catch((err) => {
        console.error(err);
        if (!canceled) setCaptureSummary(null);
      });

    return () => {
      canceled = true;
    };
  }, [activeCaptureId, captureMeta?.status]);

  // Handle URL submit
  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCaptureError(null);
    if (!urlInput.trim()) return;

    // Basic HTTPS validation
    if (!urlInput.startsWith("https://")) {
      setCaptureError("Only secure HTTPS URLs are supported.");
      return;
    }

    setPendingUrl(urlInput);
    setShowApproval(true);
  };

  const handleSuggestionClick = (suggestedUrl: string) => {
    setCaptureError(null);
    setPendingUrl(suggestedUrl);
    setShowApproval(true);
  };

  const handleApproveCapture = async () => {
    setShowApproval(false);
    setCaptureError(null);
    try {
      const res = await fetch("/api/captures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: pendingUrl }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(getErrorMessage(err, "Failed to start capture"));
      }

      const data = await res.json();
      setSiteOverviewCollapsed(false);
      setActiveCaptureId(data.captureId);
      setMessages([]); // Clear chat for new capture
      setRolePromptCanceled(false);
      setLensPromptCanceled(false);
    } catch (err: unknown) {
      setUrlInput(pendingUrl);
      setCaptureError((err as Error).message);
    }
  };

  const handleRejectCapture = () => {
    setShowApproval(false);
    setPendingUrl("");
  };

  const handleNewSession = () => {
    setMessages([]);
    setSelectedFinding(null);
    setShowApproval(false);
    setPendingUrl("");
    setUrlInput("");
    setCaptureError(null);
    setSiteOverviewCollapsed(false);
    newSession();
  };

  // Append app-authored messages to the live transcript without triggering an agent turn.
  // They provide context like any other in-memory message; the metadata tag records
  // that the app, not the model, wrote them. See lib/ai/fixed-messages.ts.
  const appendFixedMessages = (...fixed: InspectorUIMessage[]) => {
    setMessages((prev) => [...prev, ...fixed]);
  };

  // Handle Role submit — echo the choice as a user message and have the agent
  // acknowledge it with a fixed (app-authored) message, but DON'T call the model.
  // The single real agent turn fires only once the lens step resolves.
  const handleRoleSubmit = (selectedRole: Role) => {
    setRole(selectedRole);
    setRolePromptCanceled(false);
    appendFixedMessages(
      createFixedMessage("user", `I'm analyzing this capture as a ${selectedRole}.`, "choice"),
      createFixedMessage(
        "assistant",
        `Got it — I'll tailor this for a ${selectedRole}. What should I focus on?`,
        "ack",
      ),
    );
  };

  // Handle Role skip — treat it like a selection: echo a conversational choice and
  // a canned acknowledgement, then move on to the lens step.
  const handleRoleCancel = () => {
    setRolePromptCanceled(true);
    appendFixedMessages(
      createFixedMessage("user", "I don't have a specific role — analyze it generally.", "choice"),
      createFixedMessage("assistant", "Got it — I'll keep things general. What should I focus on?", "ack"),
    );
  };

  // Handle Lens submit — this is the trigger for the single agent turn (finders + curation).
  const handleLensSubmit = (selectedLens: Lens) => {
    setLens(selectedLens);
    setLensPromptCanceled(false);
    if (isChatBusy) return;

    sendMessage(
      {
        text: `I want to focus on: ${selectedLens}.`,
      },
      {
        body: {
          captureId: activeCaptureId,
          role: role || undefined,
          lens: selectedLens,
        },
      },
    );
  };

  // Handle Lens skip — treat it like a selection: echo a conversational choice and a
  // canned acknowledgement, then drop into free-form chat. Nothing auto-runs.
  const handleLensCancel = () => {
    setLensPromptCanceled(true);
    const siteName = getDomainName(captureSummary?.targetUrl || captureMeta?.targetUrl);
    appendFixedMessages(
      createFixedMessage("user", "I don't have a specific focus.", "choice"),
      createFixedMessage("assistant", `No problem — ask me anything about ${siteName} and I'll dig in.`, "ack"),
    );
  };

  // Handle Chat submit
  const handleChatSubmit = (msg: { text: string }) => {
    if (!msg.text.trim()) return;
    if (!activeCaptureId) return;
    if (isChatBusy) return;
    // Typing directly dismisses any still-pending steering prompts.
    if (!(role || rolePromptCanceled)) setRolePromptCanceled(true);
    if (!(lens || lensPromptCanceled)) setLensPromptCanceled(true);

    sendMessage(
      { text: msg.text },
      {
        body: {
          captureId: activeCaptureId,
          role: role || undefined,
          lens: lens || undefined,
          selectedResource: askAboutSelectedResource ? selectedResource : null,
        },
      },
    );
    setChatInput("");
  };

  let rolePrompt = null;
  if (!(role || rolePromptCanceled)) {
    rolePrompt = <SteeringPrompt type="role" onSubmit={handleRoleSubmit} onCancel={handleRoleCancel} />;
  }

  let lensPrompt = null;
  if (role || rolePromptCanceled) {
    if (!(lens || lensPromptCanceled)) {
      lensPrompt = <SteeringPrompt type="lens" onSubmit={handleLensSubmit} onCancel={handleLensCancel} />;
    }
  }

  // Render New Target Empty State
  if (!activeCaptureId) {
    return (
      <div className="flex flex-col h-full bg-background p-6 justify-center max-w-md mx-auto space-y-6">
        {!showApproval ? (
          <>
            <div className="text-center space-y-2">
              <GlobeIcon className="size-12 text-primary mx-auto stroke-[1.5]" />
              <h2 className="text-xl font-bold tracking-tight">Request Inspector</h2>
              <p className="text-xs text-muted-foreground">
                Enter a public URL to analyze network requests, cookies, timing, and more!
              </p>
            </div>

            <form onSubmit={handleUrlSubmit} className="space-y-3">
              <div className="flex gap-2">
                <Input
                  type="url"
                  placeholder="https://example.com"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setCaptureError(null);
                  }}
                  className="text-xs h-9 flex-1"
                  required
                />
                <Button type="submit" size="sm" className="text-xs h-9 gap-1">
                  <PlayIcon className="size-3 fill-current" /> Start
                </Button>
              </div>
              {captureError && <p className="text-xs text-destructive">{captureError}</p>}
            </form>

            <div className="space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Suggestions</span>
              <Suggestions>
                {DEFAULT_TARGET_URLS.map((targetUrl) => (
                  <Suggestion
                    key={targetUrl}
                    suggestion={targetUrl}
                    onClick={handleSuggestionClick}
                    className="text-xs h-9 font-normal"
                  />
                ))}
              </Suggestions>
            </div>
          </>
        ) : (
          <Confirmation
            approval={{ id: "capture-approval" }}
            state="approval-requested"
            className="border shadow-sm bg-background p-4"
          >
            <ConfirmationTitle className="text-sm font-semibold block mb-1">Approve Network Request</ConfirmationTitle>
            <ConfirmationRequest>
              <div className="space-y-4 mt-2">
                <div className="text-xs text-muted-foreground">Capture network traffic for this URL:</div>
                <div className="bg-muted p-2.5 rounded border border-border text-xs font-mono break-all">
                  {pendingUrl}
                </div>
                <p className="text-[11px] text-muted-foreground leading-normal">
                  Loads the page in an isolated browser, imports redacted network data locally, and skips authentication
                  or scripting.
                </p>
                <ConfirmationActions className="flex justify-end gap-2 pt-2">
                  <ConfirmationAction variant="outline" onClick={handleRejectCapture}>
                    Reject
                  </ConfirmationAction>
                  <ConfirmationAction onClick={handleApproveCapture}>Approve & Start</ConfirmationAction>
                </ConfirmationActions>
              </div>
            </ConfirmationRequest>
          </Confirmation>
        )}
      </div>
    );
  }

  // Render Capture Status / Progress
  if (
    !captureMeta ||
    (captureMeta.status !== CAPTURE_STATUSES.READY && captureMeta.status !== CAPTURE_STATUSES.FAILED)
  ) {
    return (
      <div className="flex flex-col h-full bg-background p-6 justify-center items-center text-center space-y-4 max-w-md mx-auto">
        <Spinner className="size-8 text-primary" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold capitalize">{captureMeta?.status || "capturing"}</h3>
          <p className="text-xs text-muted-foreground">{captureMeta?.stage || "Processing capture..."}</p>
        </div>
        <div className="bg-muted/50 p-2 rounded border border-border text-[10px] font-mono break-all w-full">
          Target: {captureMeta?.targetUrl || pendingUrl}
        </div>
      </div>
    );
  }

  // Render Capture Failure
  if (captureMeta && captureMeta.status === CAPTURE_STATUSES.FAILED) {
    return (
      <div className="flex flex-col h-full bg-background p-6 justify-center items-center text-center space-y-4 max-w-md mx-auto">
        <XCircleIcon className="size-10 text-destructive" />
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-destructive">Capture Failed</h3>
          <p className="text-xs text-muted-foreground">{captureMeta.error || "An error occurred during capture."}</p>
        </div>
        <Button size="sm" className="text-xs h-8 mt-2" onClick={newSession}>
          Try Another URL
        </Button>
      </div>
    );
  }

  const messageKeyCounts = new Map<string, number>();

  // Main Workflow once Capture is Ready
  return (
    <div className="flex flex-col h-full bg-background overflow-hidden relative">
      <header className="py-3 px-6 border-b border-border flex items-center justify-between shrink-0 bg-muted/10">
        <div className="flex items-center gap-2">
          <GlobeIcon className="size-4 text-primary" />
          <h1 className="text-xs font-semibold tracking-tight font-mono truncate max-w-[200px]">
            {captureSummary?.targetUrl || captureMeta.targetUrl}
          </h1>
          <Badge variant="secondary" className="text-[10px] h-5">
            Ready
          </Badge>
        </div>
        <Button variant="outline" size="sm" className="text-[10px] h-7" onClick={handleNewSession}>
          New Session
        </Button>
      </header>

      <div className="flex-1 min-h-0 relative flex flex-col">
        <Conversation className="flex-1 min-h-0">
          <ConversationContent className="gap-4 p-6">
            {/* 1. Collapsible Site Overview */}
            <Card className="border shadow-none bg-muted/5">
              <button
                onClick={() => setSiteOverviewCollapsed(!isSiteOverviewCollapsed)}
                className="w-full flex items-center justify-between p-3 text-left hover:bg-muted/10 transition-colors rounded-lg"
              >
                <span className="text-xs font-semibold flex items-center gap-2">
                  <FileTextIcon className="size-3.5 text-primary" />
                  Site Overview: {getDomainName(captureSummary?.targetUrl || captureMeta.targetUrl)}
                </span>
                {isSiteOverviewCollapsed ? (
                  <ChevronRightIcon className="size-3.5 text-muted-foreground" />
                ) : (
                  <ChevronDownIcon className="size-3.5 text-muted-foreground" />
                )}
              </button>
              {!isSiteOverviewCollapsed && (
                <CardContent className="p-4 pt-0 border-t border-border text-xs bg-background">
                  <div className="space-y-3 mt-3 text-muted-foreground leading-relaxed">
                    <p className="text-xs font-semibold text-foreground">
                      {getCaptureHeadline(captureSummary, captureMeta.targetUrl)}
                    </p>
                    <p>{getSiteDescription(captureSummary, captureMeta.targetUrl)}</p>
                    <p>{getSiteMetricsDescription(captureSummary)}</p>
                  </div>
                </CardContent>
              )}
            </Card>

            {/* Conversation Empty State */}
            {messages.length === 0 && !rolePrompt && !lensPrompt && (
              <ConversationEmptyState
                title="Ready to Inspect"
                description="Answer the steering prompts below, or ask a question to start analyzing the network traffic."
                icon={<SparklesIcon className="size-8 text-primary animate-pulse" />}
              />
            )}

            {/* Chat Messages (steering choices appear here as user/system messages) */}
            {messages.map((message, messageIndex) => {
              const messageKey = getUniqueMessageKey(message.id, messageKeyCounts);

              // System notes (e.g. skipped steering steps) render as a muted inline note.
              if (message.role === "system") {
                const text = message.parts
                  .map((part) => (part.type === "text" ? part.text : ""))
                  .join("")
                  .trim();
                return (
                  <div key={messageKey} className="text-center text-[11px] text-muted-foreground italic py-0.5">
                    {text}
                  </div>
                );
              }

              const reasoningText = getReasoningTextFromParts(message.parts);
              const hasReasoningPart = message.parts.some(isReasoningPart);
              const isReasoningStreaming = getIsReasoningStreaming({
                parts: message.parts,
                isLastMessage: messageIndex === messages.length - 1,
                status,
              });
              const inlineResourceRefs = collectInlineResourceRefs(message.parts);
              const resolveMessageInlineResource = (value: string) => {
                const ref = resolveInlineResourceRef(value, inlineResourceRefs);
                if (!(ref && ref.captureId === activeCaptureId)) return null;

                const selected = isSameResourceRef(selectedResource, ref);
                return {
                  selected,
                  title: selected ? `Clear selected ${ref.kind} ${ref.id}` : `Open ${ref.kind} ${ref.id}`,
                  onClick: () => toggleSelectedResource(ref),
                };
              };

              return (
                <Message from={message.role} key={messageKey}>
                  <MessageContent>
                    {hasReasoningPart && (
                      <Reasoning
                        key={`${message.id}-reasoning`}
                        isStreaming={isReasoningStreaming}
                        hasContent={Boolean(reasoningText)}
                      >
                        <ReasoningTrigger />
                        {reasoningText && <ReasoningContent>{reasoningText}</ReasoningContent>}
                      </Reasoning>
                    )}

                    {message.parts.map((part, index) => {
                      const partKey = getPartKey(message.id, part, index);
                      if (isReasoningPart(part)) {
                        return null;
                      }

                      if (isTextPart(part)) {
                        return (
                          <MessageResponse key={partKey} resolveInlineResource={resolveMessageInlineResource}>
                            {part.text}
                          </MessageResponse>
                        );
                      }

                      const toolEl = renderToolExecution(part, partKey);
                      if (toolEl) {
                        return <div key={partKey}>{toolEl}</div>;
                      }

                      if (isFindingsPart(part)) {
                        return (
                          <div key={partKey}>
                            {renderFindings({
                              items: getFindingsFromPart(part),
                              selectedFindingKey: selectedFinding?.key,
                              itemKeyPrefix: partKey,
                              onSelectSupportingRef: selectResource,
                              onSelect: toggleFinding,
                            })}
                          </div>
                        );
                      }

                      const partResourceRefs = getResourceRefsFromPart(part);
                      if (partResourceRefs) {
                        return (
                          <div key={partKey}>
                            {renderResourceRefs({
                              resources: partResourceRefs.resources,
                              category: partResourceRefs.category,
                              selectedResource,
                              onSelect: toggleSelectedResource,
                              total: partResourceRefs.total,
                              limit: partResourceRefs.limit,
                              hasMore: partResourceRefs.hasMore,
                              canLoadMore: (part as { type?: unknown }).type === "tool-listResources",
                            })}
                          </div>
                        );
                      }

                      const partResourceDetail = getResourceDetailFromPart(part);
                      if (partResourceDetail) {
                        return (
                          <div key={partKey}>
                            <ResourceDetailCard
                              resourceRef={partResourceDetail.ref}
                              primary={partResourceDetail.primary}
                              related={partResourceDetail.related}
                            />
                          </div>
                        );
                      }

                      const partCaptureStats = getCaptureStatsFromPart(part);
                      if (partCaptureStats) {
                        return (
                          <div key={partKey}>
                            <CaptureStatsCard
                              groupBy={partCaptureStats.groupBy}
                              totals={partCaptureStats.totals}
                              groups={partCaptureStats.groups}
                            />
                          </div>
                        );
                      }

                      return null;
                    })}
                  </MessageContent>
                </Message>
              );
            })}

            {/* Active steering prompt — the next step the user answers, inline at the
                bottom of the conversation. Answered/skipped steps live in the messages above. */}
            {rolePrompt}
            {lensPrompt}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        {/* Prompt Input / Controls */}
        <div className="p-4 border-t border-border bg-background shrink-0 space-y-3">
          {/* Selected Resource context chip */}
          {selectedResource && (
            <div
              className="flex cursor-pointer select-none items-center gap-2 rounded-md border border-primary/10 bg-primary/5 px-3 py-1 text-xs"
              onClick={() => setAskAboutSelectedResource((checked) => !checked)}
            >
              <Checkbox
                checked={askAboutSelectedResource}
                onClick={(event) => event.stopPropagation()}
                onCheckedChange={(checked) => setAskAboutSelectedResource(checked === true)}
                className="size-3.5"
              />
              <DatabaseIcon className="size-3 text-primary" />
              <span className="text-muted-foreground">Asking about selected {selectedResource.kind}:</span>
              <span className="font-mono font-semibold text-primary truncate max-w-[200px]">{selectedResource.id}</span>
            </div>
          )}

          <div className="flex gap-2">
            <PromptInput onSubmit={handleChatSubmit} className="flex-1 relative">
              <PromptInputTextarea
                value={chatInput}
                placeholder={getSelectedResourcePlaceholder(selectedResource, askAboutSelectedResource)}
                onChange={(e) => setChatInput(e.currentTarget.value)}
                className="pr-12 min-h-[44px] max-h-[200px] resize-none text-xs"
              />
              <PromptInputSubmit
                status={isChatBusy ? status : "ready"}
                disabled={isChatBusy || !chatInput.trim()}
                className="absolute bottom-2 right-2"
              />
            </PromptInput>
          </div>
        </div>
      </div>
    </div>
  );
}
