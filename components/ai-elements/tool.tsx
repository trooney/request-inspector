"use client";

import {
  AlertTriangleIcon,
  BanIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  ClockIcon,
  Loader2Icon,
  ThumbsUpIcon,
  XCircleIcon,
} from "lucide-react";
import type React from "react";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

export type ToolProps = React.ComponentProps<typeof Collapsible>;

export const Tool = ({ defaultOpen = true, className, ...props }: ToolProps) => {
  return (
    <Collapsible
      defaultOpen={defaultOpen}
      className={cn("border border-border rounded-lg bg-muted/5 my-2 overflow-hidden shadow-none", className)}
      {...props}
    />
  );
};

export type ToolHeaderProps = {
  title?: string;
  type: string;
  state:
    | "input-streaming"
    | "input-available"
    | "approval-requested"
    | "approval-responded"
    | "output-available"
    | "output-error"
    | "output-denied"
    | string;
  toolName?: string;
  className?: string;
} & Omit<React.ComponentProps<typeof CollapsibleTrigger>, "type">;

function getStatusBadge(state: string) {
  switch (state) {
    case "input-streaming":
      return (
        <Badge
          variant="outline"
          className="gap-1 bg-amber-500/5 text-amber-600 border-amber-500/20 dark:text-amber-400"
        >
          <ClockIcon className="size-3" />
          <span>Pending</span>
        </Badge>
      );
    case "input-available":
      return (
        <Badge variant="outline" className="gap-1 bg-primary/5 text-primary border-primary/20">
          <Loader2Icon className="size-3 animate-spin" />
          <span>Running</span>
        </Badge>
      );
    case "approval-requested":
      return (
        <Badge
          variant="outline"
          className="gap-1 bg-amber-500/5 text-amber-600 border-amber-500/20 dark:text-amber-400"
        >
          <AlertTriangleIcon className="size-3" />
          <span>Awaiting Approval</span>
        </Badge>
      );
    case "approval-responded":
      return (
        <Badge
          variant="outline"
          className="gap-1 bg-emerald-500/5 text-emerald-600 border-emerald-500/20 dark:text-emerald-400"
        >
          <ThumbsUpIcon className="size-3" />
          <span>Responded</span>
        </Badge>
      );
    case "output-available":
      return (
        <Badge
          variant="outline"
          className="gap-1 bg-emerald-500/5 text-emerald-600 border-emerald-500/20 dark:text-emerald-400"
        >
          <CheckCircle2Icon className="size-3" />
          <span>Completed</span>
        </Badge>
      );
    case "output-error":
      return (
        <Badge variant="outline" className="gap-1 bg-destructive/5 text-destructive border-destructive/20">
          <XCircleIcon className="size-3" />
          <span>Error</span>
        </Badge>
      );
    case "output-denied":
      return (
        <Badge variant="outline" className="gap-1 bg-destructive/5 text-destructive border-destructive/20">
          <BanIcon className="size-3" />
          <span>Denied</span>
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="gap-1">
          <span>{state}</span>
        </Badge>
      );
  }
}

function formatToolName(type: string, toolName?: string): string {
  if (type === "dynamic-tool" && toolName) {
    return toolName;
  }
  const name = type.startsWith("tool-") ? type.slice(5) : type;
  return name
    .replace(/([A-Z])/g, " $1")
    .replace(/[-_]+/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

export const ToolHeader = ({ title, type, state, toolName, className, ...props }: ToolHeaderProps) => {
  const displayTitle = title || formatToolName(type, toolName);

  return (
    <CollapsibleTrigger asChild {...props}>
      <button
        type="button"
        className={cn(
          "group w-full flex items-center justify-between p-3 text-left hover:bg-muted/10 transition-colors text-xs font-semibold",
          className,
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate">{displayTitle}</span>
          {getStatusBadge(state)}
        </div>
        <ChevronRightIcon className="size-3.5 text-muted-foreground transition-transform group-data-[state=open]:rotate-90 shrink-0 ml-2" />
      </button>
    </CollapsibleTrigger>
  );
};

export type ToolContentProps = React.ComponentProps<typeof CollapsibleContent>;

export const ToolContent = ({ children, className, ...props }: ToolContentProps) => {
  return (
    <CollapsibleContent className={cn("border-t border-border bg-background text-xs", className)} {...props}>
      <div className="p-4 space-y-3">{children}</div>
    </CollapsibleContent>
  );
};

export type ToolOutputProps = {
  output?: React.ReactNode;
  errorText?: string;
} & React.ComponentProps<"div">;

export const ToolOutput = ({ output, errorText, className, ...props }: ToolOutputProps) => {
  if (!(output || errorText)) {
    return null;
  }

  return (
    <div className={cn("space-y-1.5", className)} {...props}>
      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">Result</span>
      {errorText ? (
        <div className="bg-destructive/5 border border-destructive/20 text-destructive p-2.5 rounded font-medium text-xs leading-normal">
          {errorText}
        </div>
      ) : (
        <div className="text-xs leading-normal">{output}</div>
      )}
    </div>
  );
};
