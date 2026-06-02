import { devToolsMiddleware } from "@ai-sdk/devtools";
import { wrapLanguageModel } from "ai";

type DevtoolsLanguageModel = Parameters<typeof wrapLanguageModel>[0]["model"];

export function withDevTools(model: DevtoolsLanguageModel): DevtoolsLanguageModel {
  if (process.env.NODE_ENV === "production") return model;
  return wrapLanguageModel({ model, middleware: devToolsMiddleware() });
}
