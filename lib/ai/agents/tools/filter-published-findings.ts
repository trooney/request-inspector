import { resolveResourceRef } from "../../../resources/resolve-resource";
import { verifyResourceRef } from "../../../resources/verify-refs";
import type { PublishedFinding, ResourceRef } from "../../../types";
import { RESOURCE_KINDS } from "../../../types";

function resolvesInActiveCapture(ref: ResourceRef, captureId: string): boolean {
  return ref.captureId === captureId && verifyResourceRef(ref);
}

function hasUnsupportedBlockedLabel(finding: PublishedFinding): boolean {
  const text = [finding.claim, finding.description, finding.reason].filter(Boolean).join(" ");
  if (!text.includes("[blocked]") || finding.primaryRef.kind !== RESOURCE_KINDS.REQUEST) {
    return false;
  }

  const resource = resolveResourceRef(finding.primaryRef);
  return "status" in resource && typeof resource.status === "number" && resource.status > 0;
}

export function filterPublishedFindingsForCapture(findings: PublishedFinding[], captureId: string): PublishedFinding[] {
  return findings.flatMap((finding) => {
    if (!resolvesInActiveCapture(finding.primaryRef, captureId)) {
      return [];
    }

    if (hasUnsupportedBlockedLabel(finding)) {
      return [];
    }

    return [
      {
        ...finding,
        supportingRefs: (finding.supportingRefs ?? []).filter((ref) => resolvesInActiveCapture(ref, captureId)),
      },
    ];
  });
}
