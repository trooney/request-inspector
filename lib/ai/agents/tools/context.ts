import { z } from "zod";
import { LENSES, ROLES } from "../../../constants";
import {
  captureIdSchema,
  lensSchema,
  modelResourceRefSchema,
  resourceRefSchema,
  roleSchema,
} from "../../../validation";

export const toolContextSchema = z.object({
  captureId: captureIdSchema,
  lens: lensSchema.default(LENSES.GENERAL_KNOWLEDGE),
  role: roleSchema.default(ROLES.DEVELOPER),
});

const candidateFindingSchema = z.object({
  id: z.string(),
  primaryRef: resourceRefSchema,
  lens: lensSchema,
  reason: z.string(),
  metric: z.string().optional(),
});

export const publishedFindingSchema = z.object({
  id: z.string(),
  title: z.string(),
  claim: z.string(),
  description: z.string().optional(),
  primaryRef: resourceRefSchema,
  supportingRefs: z.array(resourceRefSchema).default([]),
  lens: lensSchema,
  reason: z.string(),
  metric: z.string().optional(),
  nextAction: z.string().optional(),
});

// Model-facing finding shapes. Refs carry only `{ kind, id }`; the active capture is
// applied server-side when the tool hydrates them (see publishFindings / curateFocusItems).
export const modelCandidateFindingSchema = candidateFindingSchema.extend({
  primaryRef: modelResourceRefSchema,
});

export const modelPublishedFindingSchema = publishedFindingSchema.extend({
  primaryRef: modelResourceRefSchema,
  supportingRefs: z.array(modelResourceRefSchema).default([]),
});
