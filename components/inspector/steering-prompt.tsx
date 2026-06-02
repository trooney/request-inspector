"use client";

import { CheckIcon, CompassIcon, ShieldIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { LENSES, ROLES } from "@/lib/constants";
import type { Lens, Role } from "@/lib/types";

const DEFAULT_SELECTED_LENS: Lens = LENSES.PERFORMANCE;

type SteeringPromptProps = {
  onCancel: () => void;
  cancelLabel?: string;
  isCanceled?: boolean;
  isSubmitted?: boolean;
} & (
  | {
      type: "role";
      onSubmit: (value: Role) => void;
      initialValue?: Role;
    }
  | {
      type: "lens";
      onSubmit: (value: Lens) => void;
      initialValue?: Lens;
    }
);

export function SteeringPrompt({
  type,
  onSubmit,
  onCancel,
  cancelLabel = "Skip",
  initialValue,
  isCanceled = false,
  isSubmitted = false,
}: SteeringPromptProps) {
  const initialRole = type === "role" && initialValue ? initialValue : ROLES.DEVELOPER;
  const initialLens = type === "lens" && initialValue ? initialValue : DEFAULT_SELECTED_LENS;

  const [selectedRole, setSelectedRole] = useState<Role>(initialRole);
  const [selectedLens, setSelectedLens] = useState<Lens>(initialLens);

  const roles: { id: Role; label: string; desc: string }[] = [
    {
      id: ROLES.DEVELOPER,
      label: "Developer",
      desc: "Focuses on technical details, slow queries, and protocol errors.",
    },
    {
      id: ROLES.CUSTOMER_SUCCESS,
      label: "Customer Success",
      desc: "Focuses on reliability, errors, and user-facing failures.",
    },
    {
      id: ROLES.BUSINESS_DEVELOPMENT,
      label: "Business Development",
      desc: "Focuses on third-party request hosts, privacy, and tracking.",
    },
  ];

  const lensOptions: { id: Lens; label: string; desc: string }[] = [
    {
      id: LENSES.PERFORMANCE,
      label: "Performance",
      desc: "Scan for slow requests, large responses, and heavy payloads.",
    },
    { id: LENSES.SECURITY, label: "Security", desc: "Scan for cookie issues, header policies, and insecure requests." },
    { id: LENSES.RELIABILITY, label: "Reliability", desc: "Scan for failed requests, redirect chains, and timeouts." },
    {
      id: LENSES.PRIVACY,
      label: "Privacy",
      desc: "Scan for tracking request hosts, cookie scope, and third-party leaks.",
    },
  ];

  const handleSubmit = () => {
    if (type === "role") {
      onSubmit(selectedRole);
    } else {
      onSubmit(selectedLens);
    }
  };

  if (isCanceled) {
    return (
      <div className="opacity-50 pointer-events-none border border-dashed rounded-lg p-4 bg-muted/20 text-xs text-muted-foreground flex items-center justify-between">
        <span>Canceled steering prompt for {type === "role" ? "Role Selection" : "Lens Selection"}</span>
        <Badge variant="outline">Canceled</Badge>
      </div>
    );
  }

  if (isSubmitted) {
    return (
      <div className="border rounded-lg p-4 bg-muted/10 text-xs flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-muted-foreground">
            {type === "role" ? "Selected Role" : "Selected Focus"}
          </span>
          <Badge variant="secondary" className="flex items-center gap-1">
            <CheckIcon className="size-3" /> Submitted
          </Badge>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-1">
          {type === "role" ? (
            <Badge className="capitalize">{initialRole}</Badge>
          ) : (
            <Badge variant="outline" className="capitalize">
              {initialLens}
            </Badge>
          )}
        </div>
      </div>
    );
  }

  return (
    <Card className="w-full border shadow-sm">
      <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0">
        <div className="space-y-1">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            {type === "role" ? (
              <>
                <CompassIcon className="size-4 text-primary" />
                What best describes you?
              </>
            ) : (
              <>
                <ShieldIcon className="size-4 text-primary" />
                What should we focus on?
              </>
            )}
          </CardTitle>
          <CardDescription className="text-xs">
            {type === "role"
              ? "Your role shapes findings curation and wording."
              : "Choose one lens to scan the captured traffic."}
          </CardDescription>
        </div>
        <Button variant="ghost" size="icon" className="size-7 rounded-full" onClick={onCancel}>
          <XIcon className="size-3.5" />
        </Button>
      </CardHeader>

      <Separator />

      <CardContent className="p-6 pt-4 space-y-4">
        {type === "role" ? (
          <RadioGroup
            value={selectedRole}
            onValueChange={(val) => setSelectedRole(val as Role)}
            className="flex flex-col gap-3"
          >
            {roles.map((r) => (
              <Label key={r.id} htmlFor={r.id} className="flex items-start gap-3 cursor-pointer group">
                <RadioGroupItem value={r.id} id={r.id} className="mt-0.5" />
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-semibold capitalize group-hover:text-primary transition-colors">
                    {r.label}
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal leading-normal">{r.desc}</span>
                </div>
              </Label>
            ))}
          </RadioGroup>
        ) : (
          <RadioGroup
            value={selectedLens}
            onValueChange={(val) => setSelectedLens(val as Lens)}
            className="flex flex-col gap-3"
          >
            {lensOptions.map((l) => (
              <Label key={l.id} htmlFor={l.id} className="flex items-start gap-3 cursor-pointer group">
                <RadioGroupItem value={l.id} id={l.id} className="mt-0.5" />
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-semibold capitalize group-hover:text-primary transition-colors">
                    {l.label}
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal leading-normal">{l.desc}</span>
                </div>
              </Label>
            ))}
          </RadioGroup>
        )}

        <Separator className="my-2" />

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button size="sm" className="text-xs h-8" onClick={handleSubmit}>
            Submit
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
