import type { ResolvedResource } from "../resources/resolve-resource";
import type { CandidateFinding, CaptureEvidenceSummary, CaptureSummary, Lens, ResourceRef, Role } from "../types";

type AgentResponseMode = "capture" | "selected-resource";

export interface RoleSystemPromptContext {
  role: Role;
  lens: Lens;
  captureSummary: CaptureSummary;
  captureEvidence: CaptureEvidenceSummary;
  responseMode: AgentResponseMode;
  selectedResource?: Pick<ResourceRef, "kind" | "id">;
}

export interface AnswerSelectedResourceContext {
  role: Role;
  resourceKind: string;
  resourceId: string;
  primaryResource: ResolvedResource;
  relatedResources: Record<string, unknown>[];
}

export interface FocusItemsCurateContext {
  role: Role;
  lens: Lens;
  candidates: CandidateFinding[];
}
