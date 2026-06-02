"use client";

import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type ResourceItemListProps = ComponentProps<"div">;

export const ResourceItemList = ({ className, ...props }: ResourceItemListProps) => (
  <div className={cn("flex flex-col gap-1.5", className)} {...props} />
);

export type ResourceItemProps = ComponentProps<"button"> & {
  selected?: boolean;
};

export const ResourceItem = ({ className, selected, type = "button", ...props }: ResourceItemProps) => (
  <button
    type={type}
    className={cn(
      "flex items-center justify-between gap-2 text-left text-xs border rounded px-2.5 py-1.5 transition-colors hover:border-primary/50 w-full",
      selected ? "border-primary bg-primary/5" : "border-border",
      className,
    )}
    {...props}
  />
);

export type ResourceItemContentProps = ComponentProps<"span">;

export const ResourceItemContent = ({ className, ...props }: ResourceItemContentProps) => (
  <span className={cn("flex items-center gap-1.5 min-w-0", className)} {...props} />
);

export type ResourceItemBadgeProps = ComponentProps<typeof Badge>;

export const ResourceItemBadge = ({ className, children, ...props }: ResourceItemBadgeProps) => (
  <Badge variant="outline" className={cn("capitalize text-[10px] shrink-0", className)} {...props}>
    {children}
  </Badge>
);

export type ResourceItemLabelProps = ComponentProps<"span">;

export const ResourceItemLabel = ({ className, ...props }: ResourceItemLabelProps) => (
  <span className={cn("font-medium truncate", className)} {...props} />
);

export type ResourceItemMetricProps = ComponentProps<"span">;

export const ResourceItemMetric = ({ className, children, ...props }: ResourceItemMetricProps) => {
  if (!children) return null;
  return (
    <span
      className={cn("text-[10px] font-mono text-amber-600 dark:text-amber-400 font-semibold shrink-0", className)}
      {...props}
    >
      {children}
    </span>
  );
};
