import nunjucks from "nunjucks";
import { answerSelectedResourceTemplate } from "./answer-selected-resource-template";
import type { AnswerSelectedResourceContext, FocusItemsCurateContext, RoleSystemPromptContext } from "./context";
import { focusItemsCurateTemplate } from "./focus-items-curate-template";
import { systemRoleTemplate } from "./system-role-template";

function renderTemplate<T extends object>(template: string, ctx: T): string {
  return nunjucks.renderString(template, ctx);
}

export function renderRoleSystemPrompt(ctx: RoleSystemPromptContext): string {
  return renderTemplate(systemRoleTemplate, ctx);
}

export function renderAnswerSelectedResource(ctx: AnswerSelectedResourceContext): string {
  return renderTemplate(answerSelectedResourceTemplate, ctx);
}

export function renderFocusItemsCurate(ctx: FocusItemsCurateContext): string {
  return renderTemplate(focusItemsCurateTemplate, ctx);
}
