import type { ResourceRef } from "../types";
import { resolveResourceRef } from "./resolve-resource";

/**
 * Returns true when a resource ref resolves to a real row in the capture, false
 * otherwise. Relies on `resolveResourceRef` throwing for missing/invalid refs.
 */
export function verifyResourceRef(ref: ResourceRef): boolean {
  try {
    resolveResourceRef(ref);
    return true;
  } catch {
    return false;
  }
}

/**
 * Splits a list into the items whose ref resolves and the items whose ref does not.
 * Only intended for the small handful of refs an LLM cites or curates per turn.
 */
export function partitionByRef<T>(items: T[], getRef: (item: T) => ResourceRef): { valid: T[]; invalid: T[] } {
  const valid: T[] = [];
  const invalid: T[] = [];
  for (const item of items) {
    (verifyResourceRef(getRef(item)) ? valid : invalid).push(item);
  }
  return { valid, invalid };
}
