import path from "node:path";
import nunjucks from "nunjucks";
import type { AnswerSelectedResourceContext, FocusItemsCurateContext, RoleSystemPromptContext } from "./context";

// Configure Nunjucks with autoescape disabled for prompt text
const templatesDir = path.join(process.cwd(), "lib/prompts/templates");
const env = nunjucks.configure(templatesDir, {
  autoescape: false,
  noCache: true,
});

export function renderRoleSystemPrompt(ctx: RoleSystemPromptContext): string {
  return env.render("system.role.md", ctx);
}

export function renderAnswerSelectedResource(ctx: AnswerSelectedResourceContext): string {
  return env.render("answer.selected-resource.md", ctx);
}

export function renderFocusItemsCurate(ctx: FocusItemsCurateContext): string {
  return env.render("focus-items.curate.md", ctx);
}
