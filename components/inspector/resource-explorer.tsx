"use client";

import { AlertTriangleIcon, Loader2Icon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDetailedBytes, formatMilliseconds } from "@/lib/display-formatting";
import type { CookieDetail, PayloadMetadata, RequestDetail } from "@/lib/types";
import { getResourceRefKey } from "./chat-part-decoding";
import { useWorkspace } from "./workspace-context";

type ResourceDetailData = RequestDetail | CookieDetail;

type LoadedResourceDetail = {
  key: string;
  data: ResourceDetailData;
  related: Record<string, unknown>[];
  redactionStatus: string;
};

function statusClassName(status: number): string {
  if (status >= 400) return "bg-destructive";
  if (status >= 300) return "bg-amber-500";
  return "bg-emerald-500";
}

export function ResourceExplorer() {
  const { selectedResource, setSelectedResource, activeCaptureId } = useWorkspace();
  const [loadedDetail, setLoadedDetail] = useState<LoadedResourceDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedResourceKey = selectedResource ? getResourceRefKey(selectedResource) : null;
  const data = loadedDetail?.key === selectedResourceKey ? loadedDetail.data : null;
  const showLoading =
    loading || Boolean(selectedResource && selectedResource.captureId === activeCaptureId && !error && !data);

  useEffect(() => {
    if (!selectedResource) {
      const timer = setTimeout(() => {
        setLoadedDetail(null);
        setError(null);
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    if (selectedResource.captureId !== activeCaptureId) {
      const timer = setTimeout(() => {
        setError("Resource capture ID mismatch or stale reference.");
        setLoadedDetail(null);
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
    }, 0);

    const key = getResourceRefKey(selectedResource);
    const controller = new AbortController();

    const query = new URLSearchParams({
      captureId: selectedResource.captureId,
      table: selectedResource.table,
      kind: selectedResource.kind,
      id: selectedResource.id,
    });

    fetch(`/api/resources/context?${query.toString()}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          throw new Error("Failed to fetch resource details");
        }
        return res.json();
      })
      .then((json: { primary: ResourceDetailData; related?: Record<string, unknown>[]; redactionStatus?: string }) => {
        setLoadedDetail({
          key,
          data: json.primary,
          related: json.related || [],
          redactionStatus: json.redactionStatus || "Sensitive values are redacted where available.",
        });
      })
      .then(() => setLoading(false))
      .catch((err) => {
        if (err.name === "AbortError") return;
        setError(err.message);
        setLoading(false);
      });

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [selectedResource, activeCaptureId]);

  if (!selectedResource) {
    return (
      <div className="flex items-center justify-center h-full text-center p-8 bg-muted/20 border-l border-border select-none">
        <p className="text-sm font-medium text-muted-foreground/40">No resource selected</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-background border-l border-border" data-testid="resource-explorer">
      <header className="flex items-center justify-between px-6 py-3 border-b border-border bg-muted/10 shrink-0">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="capitalize text-xs">
              {selectedResource.kind}
            </Badge>
            <span className="text-xs text-muted-foreground font-mono">ID: {selectedResource.id}</span>
          </div>
        </div>
        <Button variant="ghost" size="icon" className="size-7 rounded-full" onClick={() => setSelectedResource(null)}>
          <XIcon className="size-4" />
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {showLoading && (
          <div className="flex flex-col items-center justify-center h-48">
            <Loader2Icon className="size-6 animate-spin text-primary mb-2" />
            <span className="text-xs text-muted-foreground">Loading resource details...</span>
          </div>
        )}

        {error && (
          <div className="flex flex-col items-center justify-center h-48 text-center p-4">
            <AlertTriangleIcon className="size-8 text-destructive mb-2" />
            <p className="text-sm font-semibold text-destructive">Unresolved Resource</p>
            <p className="text-xs text-muted-foreground mt-1">{error}</p>
          </div>
        )}

        {!(showLoading || error) && data && (
          <div className="space-y-6">
            {selectedResource.kind === "request" && <RequestDetailView data={data as RequestDetail} />}
            {selectedResource.kind === "cookie" && <CookieDetailView data={data as CookieDetail} />}
            <RelatedResources related={loadedDetail?.related || []} />
            <RedactionStatus
              status={loadedDetail?.redactionStatus || "Sensitive values are redacted where available."}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function RequestDetailView({ data }: { data: RequestDetail }) {
  return (
    <div className="space-y-4">
      <KeyValueList
        items={[
          { label: "Status", value: <Badge className={statusClassName(data.status)}>{data.status}</Badge> },
          { label: "Method", value: data.method, mono: true },
          { label: "URL", value: data.url, mono: true },
          { label: "Host", value: data.host, mono: true },
          { label: "Path", value: data.path, mono: true },
          { label: "MIME Type", value: data.mimeType || "unknown" },
          { label: "Size", value: formatDetailedBytes(data.size) },
          { label: "Timing", value: formatMilliseconds(data.timeMs) },
        ]}
      />

      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Connection / Timing</h3>
        <KeyValueList
          items={[
            { label: "Protocol", value: data.httpVersion || "unknown", mono: true },
            {
              label: "TTFB",
              value: formatMilliseconds(data.waitMs),
            },
            {
              label: "Download",
              value: formatMilliseconds(data.receiveMs),
            },
            { label: "TLS", value: data.tlsVersion || "none", mono: true },
            { label: "Cert expiry", value: data.tlsCertExpiry || "none", mono: true },
          ]}
        />
      </div>

      <PayloadMetadataSection requestPayload={data.requestPayload} responsePayload={data.responsePayload} />

      <Separator />

      <div className="space-y-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Request Headers</h3>
        <HeadersList headers={data.requestHeaders} />

        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mt-4">Response Headers</h3>
        <HeadersList headers={data.responseHeaders} />

        {data.requestCookies.length > 0 && (
          <>
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mt-4">Request Cookies</h3>
            <CookiesList cookies={data.requestCookies} />
          </>
        )}

        {data.responseCookies.length > 0 && (
          <>
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mt-4">Response Cookies</h3>
            <CookiesList cookies={data.responseCookies} />
          </>
        )}
      </div>
    </div>
  );
}

function CookieDetailView({ data }: { data: CookieDetail }) {
  return (
    <div className="space-y-4">
      <KeyValueList
        items={[
          { label: "Name", value: data.name, mono: true },
          { label: "Value", value: data.value, mono: true, sensitive: true },
          { label: "Domain", value: data.domain || "unknown", mono: true },
          { label: "Path", value: data.path || "unknown", mono: true },
          { label: "Expires", value: data.expires || "session" },
          { label: "HTTP Only", value: data.httpOnly ? "Yes" : "No" },
          { label: "Secure", value: data.secure ? "Yes" : "No" },
          { label: "SameSite", value: data.sameSite || "unspecified" },
          { label: "Direction", value: data.isRequestCookie ? "Request" : "Response" },
          { label: "Request ID", value: data.requestId, mono: true },
        ]}
      />
    </div>
  );
}

function RelatedResources({ related }: { related: Record<string, unknown>[] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Related Resources</h3>
      {related.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">No related resources</p>
      ) : (
        <div className="space-y-2 max-h-[260px] overflow-y-auto">
          {related.slice(0, 8).map((item) => (
            <KeyValueList key={JSON.stringify(item)} items={objectToKeyValueItems(item)} compact />
          ))}
          {related.length > 8 && <p className="text-[10px] text-muted-foreground">Showing 8 of {related.length}</p>}
        </div>
      )}
    </div>
  );
}

function PayloadMetadataSection({
  requestPayload,
  responsePayload,
}: {
  requestPayload?: PayloadMetadata;
  responsePayload?: PayloadMetadata;
}) {
  const payloads = [requestPayload, responsePayload].filter(Boolean) as PayloadMetadata[];
  if (payloads.length === 0) return null;

  return (
    <div className="space-y-2">
      <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Payload Metadata</h3>
      <div className="space-y-2">
        {payloads.map((payload) => (
          <KeyValueList
            key={payload.direction}
            items={[
              { label: "Direction", value: payload.direction },
              { label: "Has Body", value: payload.hasBody ? "Yes" : "No" },
              { label: "Size", value: formatDetailedBytes(payload.size) },
              { label: "Content Type", value: payload.contentType || "unknown", mono: true },
              { label: "SHA-256 Hash", value: payload.hash || "not available", mono: true },
            ]}
            compact
          />
        ))}
      </div>
      <div className="flex gap-2 rounded border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="font-semibold">Raw Body Redacted</p>
          <p className="mt-0.5 text-[11px] leading-relaxed">
            Raw request and response bodies are excluded from storage; only metadata is available.
          </p>
        </div>
      </div>
    </div>
  );
}

function RedactionStatus({ status }: { status: string }) {
  return <KeyValueList items={[{ label: "Redaction", value: status }]} />;
}

type KeyValueItem = {
  label: string;
  value: ReactNode;
  mono?: boolean;
  sensitive?: boolean;
};

function KeyValueList({ items, compact = false }: { items: KeyValueItem[]; compact?: boolean }) {
  return (
    <TooltipProvider>
      <dl className="w-full overflow-hidden rounded border border-border bg-muted/20 text-xs">
        {items.map((item) => {
          const isUrl = item.label.toLowerCase().includes("url");

          const content = (
            <dd
              className={[
                "min-w-0 font-medium",
                isUrl
                  ? "block cursor-help overflow-hidden break-all whitespace-normal [overflow-wrap:anywhere]"
                  : "overflow-hidden break-all whitespace-normal [overflow-wrap:anywhere]",
                item.mono ? "font-mono" : "",
                item.sensitive ? "text-amber-600 dark:text-amber-400" : "",
                compact ? "text-[11px]" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {item.value}
            </dd>
          );

          return (
            <div
              key={item.label}
              className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 border-b border-border px-3 py-2 last:border-b-0"
            >
              <dt className="text-muted-foreground">{item.label}</dt>
              {isUrl && typeof item.value === "string" ? (
                <Tooltip>
                  <TooltipTrigger asChild>{content}</TooltipTrigger>
                  <TooltipContent className="max-w-[400px] break-all text-xs font-mono">{item.value}</TooltipContent>
                </Tooltip>
              ) : (
                content
              )}
            </div>
          );
        })}
      </dl>
    </TooltipProvider>
  );
}

function objectToKeyValueItems(item: Record<string, unknown>): KeyValueItem[] {
  return Object.entries(item).map(([label, value]) => ({
    label,
    value: formatUnknownValue(value),
    mono: true,
    sensitive: value === "[REDACTED]",
  }));
}

function formatUnknownValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "unknown";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function HeadersList({ headers }: { headers: { name: string; value: string }[] }) {
  if (headers.length === 0) {
    return <p className="text-xs text-muted-foreground italic">No headers</p>;
  }
  return (
    <div className="border border-border rounded overflow-hidden max-h-[250px] overflow-y-auto">
      <table className="w-full text-left border-collapse">
        <tbody>
          {headers.map((h) => (
            <tr
              key={`${h.name}-${h.value}`}
              className="border-b border-border last:border-b-0 text-xs hover:bg-muted/10"
            >
              <td className="p-2 font-mono font-semibold text-muted-foreground border-r border-border shrink-0 max-w-[120px] truncate">
                {h.name}
              </td>
              <td className="p-2 font-mono break-all">{h.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CookiesList({ cookies }: { cookies: { name: string; value: string }[] }) {
  if (cookies.length === 0) {
    return <p className="text-xs text-muted-foreground italic">No cookies</p>;
  }
  return (
    <div className="border border-border rounded overflow-hidden max-h-[200px] overflow-y-auto">
      <table className="w-full text-left border-collapse">
        <tbody>
          {cookies.map((c) => (
            <tr
              key={`${c.name}-${c.value}`}
              className="border-b border-border last:border-b-0 text-xs hover:bg-muted/10"
            >
              <td className="p-2 font-mono font-semibold text-muted-foreground border-r border-border shrink-0 max-w-[120px] truncate">
                {c.name}
              </td>
              <td className="p-2 font-mono break-all text-amber-600 dark:text-amber-400 font-medium">{c.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
