import { z } from "zod";
import { CONFIG } from "../../../config";
import { listResourceRefs, RESOURCE_LIST_CATEGORIES } from "../../../resources/list-resource-refs";
import { defineInspectorTool } from "./define-inspector-tool";

type ListResourcesResult = ReturnType<typeof listResourceRefs>;

export const listResources = defineInspectorTool({
  name: "listResources",
  description:
    "List captured resources (cookies or requests) as clickable resource references. Use this instead of writing a resource list as prose whenever the user asks which cookies or requests were found, or asks you to list/show them.",
  inputSchema: z.object({
    category: z.enum(RESOURCE_LIST_CATEGORIES),
    limit: z.number().min(1).max(CONFIG.MAX_TERMS_LIMIT).optional(),
  }),
  logInput: ({ category, limit: inputLimit }) => ({ category, limit: inputLimit }),
  logOutput: (result: ListResourcesResult) => ({ resourceCount: result.resources.length, total: result.total }),
  execute: async ({ category, limit: inputLimit }, context) => {
    const captureId = context.captureId;
    const limit = Math.min(inputLimit ?? CONFIG.INLINE_RESOURCE_REF_LIMIT, CONFIG.INLINE_RESOURCE_REF_LIMIT);
    return listResourceRefs({ captureId, category, limit });
  },
});
