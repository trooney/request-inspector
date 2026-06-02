import { z } from "zod";
import { CAPTURE_ID_PATTERN } from "./captures/capture-id";
import { LENSES, ROLES } from "./constants";
import { RESOURCE_KIND_VALUES, RESOURCE_TABLE_VALUES } from "./types";

export const roleSchema = z.enum([ROLES.DEVELOPER, ROLES.CUSTOMER_SUCCESS, ROLES.BUSINESS_DEVELOPMENT]);

export const lensSchema = z.enum([
  LENSES.GENERAL_KNOWLEDGE,
  LENSES.PERFORMANCE,
  LENSES.SECURITY,
  LENSES.RELIABILITY,
  LENSES.PRIVACY,
]);

export const captureIdSchema = z.string().regex(CAPTURE_ID_PATTERN, "Invalid capture ID.");

export const resourceRefSchema = z.object({
  captureId: captureIdSchema,
  table: z.enum(RESOURCE_TABLE_VALUES),
  kind: z.enum(RESOURCE_KIND_VALUES),
  id: z.string(),
});

// Model-facing reference shape. The agent only supplies `kind` + `id`; the active
// `captureId` and the derived `table` are filled in server-side (see hydrateResourceRef)
// so the model can never author — or mis-slot — those fields.
export const modelResourceRefSchema = z.object({
  kind: z.enum(RESOURCE_KIND_VALUES),
  id: z.string(),
});
