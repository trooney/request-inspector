"use client";

import type { UIMessage } from "ai";
import type { HTMLAttributes, ReactNode } from "react";
import { memo } from "react";
import { Streamdown } from "streamdown";
import { cn } from "@/lib/utils";

export type MessageProps = HTMLAttributes<HTMLDivElement> & {
  from: UIMessage["role"];
};

export const Message = ({ className, from, ...props }: MessageProps) => (
  <div
    className={cn(
      "group flex w-full max-w-[95%] flex-col gap-2",
      from === "user" ? "is-user ml-auto justify-end" : "is-assistant",
      className,
    )}
    {...props}
  />
);

export type MessageContentProps = HTMLAttributes<HTMLDivElement>;

export const MessageContent = ({ children, className, ...props }: MessageContentProps) => (
  <div
    className={cn(
      "is-user:dark flex w-fit min-w-0 max-w-full flex-col gap-2 overflow-hidden text-sm",
      "group-[.is-user]:ml-auto group-[.is-user]:rounded-lg group-[.is-user]:bg-secondary group-[.is-user]:px-4 group-[.is-user]:py-3 group-[.is-user]:text-foreground",
      "group-[.is-assistant]:text-foreground",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);

export type MessageResponseProps = HTMLAttributes<HTMLDivElement> & {
  children?: ReactNode;
  isAnimating?: boolean;
  resolveInlineResource?: (value: string) => { onClick: () => void; selected?: boolean; title?: string } | null;
};

const RESOURCE_REF_LINK_PREFIX = "resource-ref:";
const RESOURCE_REF_TOKEN_PATTERN = /\b(?:req|request|cookie)_\d+\b/gi;

function ResourceRefButton({
  action,
  children,
}: {
  action: { onClick: () => void; selected?: boolean; title?: string };
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex rounded border px-1.5 py-0.5 align-baseline text-xs font-mono font-semibold transition-colors",
        action.selected
          ? "border-primary/40 bg-primary/10 text-primary ring-1 ring-primary/15"
          : "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 hover:border-emerald-500/45 hover:bg-emerald-500/15 dark:text-emerald-300",
      )}
      title={action.title}
      onClick={(event) => {
        event.preventDefault();
        action.onClick();
      }}
    >
      {children}
    </button>
  );
}

function getInlineCodeText(children: ReactNode): string | null {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (!Array.isArray(children)) return null;

  const parts = children.map((child) =>
    typeof child === "string" || typeof child === "number" ? String(child) : null,
  );
  return parts.every((part) => part !== null) ? parts.join("") : null;
}

function linkResourceRefsInSegment(
  segment: string,
  resolveInlineResource?: MessageResponseProps["resolveInlineResource"],
): string {
  if (!resolveInlineResource) return segment;

  return segment.replace(RESOURCE_REF_TOKEN_PATTERN, (token) => {
    if (!resolveInlineResource(token)) return token;
    return `[${token}](${RESOURCE_REF_LINK_PREFIX}${encodeURIComponent(token)})`;
  });
}

function linkResourceRefsInMarkdown(
  markdown: string,
  resolveInlineResource?: MessageResponseProps["resolveInlineResource"],
): string {
  if (!resolveInlineResource) return markdown;

  return markdown
    .split(/(```[\s\S]*?```|`[^`]*`)/g)
    .map((segment) => (segment.startsWith("`") ? segment : linkResourceRefsInSegment(segment, resolveInlineResource)))
    .join("");
}

export const MessageResponse = memo(
  ({ className, children, resolveInlineResource, ...props }: MessageResponseProps) => {
    if (typeof children !== "string") {
      return (
        <div className={cn("size-full whitespace-pre-wrap break-words", className)} {...props}>
          {children}
        </div>
      );
    }

    return (
      <div className={cn("size-full break-words text-sm leading-relaxed space-y-2", className)} {...props}>
        <Streamdown
          components={{
            p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
            h1: ({ children }) => <h1 className="text-lg font-bold mt-4 mb-2">{children}</h1>,
            h2: ({ children }) => <h2 className="text-base font-bold mt-3 mb-1.5">{children}</h2>,
            h3: ({ children }) => <h3 className="text-sm font-bold mt-2 mb-1">{children}</h3>,
            ul: ({ children }) => <ul className="list-disc pl-5 mb-2 space-y-1">{children}</ul>,
            ol: ({ children }) => <ol className="list-decimal pl-5 mb-2 space-y-1">{children}</ol>,
            li: ({ children }) => <li className="mb-0.5">{children}</li>,
            code: ({ className, children, ...props }) => {
              const isInline = !className;
              const inlineText = isInline ? getInlineCodeText(children) : null;
              const inlineAction = inlineText ? resolveInlineResource?.(inlineText) : null;

              if (inlineAction) {
                return <ResourceRefButton action={inlineAction}>{children}</ResourceRefButton>;
              }

              return isInline ? (
                <code className="bg-muted px-1.5 py-0.5 rounded text-xs font-mono font-medium" {...props}>
                  {children}
                </code>
              ) : (
                <pre className="bg-muted p-3 rounded-md my-2 overflow-x-auto text-xs font-mono border border-border">
                  <code className={className} {...props}>
                    {children}
                  </code>
                </pre>
              );
            },
            table: ({ children }) => (
              <div className="my-3 overflow-x-auto border border-border rounded-lg">
                <table className="min-w-full divide-y divide-border text-xs">{children}</table>
              </div>
            ),
            thead: ({ children }) => <thead className="bg-muted/50">{children}</thead>,
            tbody: ({ children }) => <tbody className="divide-y divide-border">{children}</tbody>,
            tr: ({ children }) => <tr>{children}</tr>,
            th: ({ children, style }) => (
              <th style={style} className="px-3 py-2 text-left font-semibold text-muted-foreground">
                {children}
              </th>
            ),
            td: ({ children, style }) => (
              <td style={style} className="px-3 py-2 text-foreground">
                {children}
              </td>
            ),
            blockquote: ({ children }) => (
              <blockquote className="border-l-2 border-primary/50 pl-3 italic my-2 text-muted-foreground">
                {children}
              </blockquote>
            ),
            a: ({ href, children }) =>
              (() => {
                const resourceToken =
                  typeof href === "string" && href.startsWith(RESOURCE_REF_LINK_PREFIX)
                    ? decodeURIComponent(href.slice(RESOURCE_REF_LINK_PREFIX.length))
                    : null;
                const inlineAction = resourceToken ? resolveInlineResource?.(resourceToken) : null;

                if (inlineAction) {
                  return <ResourceRefButton action={inlineAction}>{children}</ResourceRefButton>;
                }

                return (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline hover:underline"
                  >
                    {children}
                  </a>
                );
              })(),
          }}
        >
          {linkResourceRefsInMarkdown(children, resolveInlineResource)}
        </Streamdown>
      </div>
    );
  },
  (prevProps, nextProps) =>
    prevProps.children === nextProps.children &&
    nextProps.isAnimating === prevProps.isAnimating &&
    prevProps.resolveInlineResource === nextProps.resolveInlineResource,
);

MessageResponse.displayName = "MessageResponse";
