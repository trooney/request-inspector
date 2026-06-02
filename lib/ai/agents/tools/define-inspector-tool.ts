import { type FlexibleSchema, type Tool, type ToolExecutionOptions, tool } from "ai";
import type { z } from "zod";
import { appendCaptureLog, summarizeForLog } from "../../../logging/capture-log";
import { toolContextSchema } from "./context";

type InspectorToolContext = z.infer<typeof toolContextSchema>;
type MaybePromise<T> = PromiseLike<T> | T;

type ToolLogContext = {
  captureId: string;
  name: string;
  startedAt: number;
};

type DefineInspectorToolOptions<Input, Output> = {
  name: string;
  description: string;
  inputSchema: FlexibleSchema<Input>;
  logInput?: (input: Input, context: InspectorToolContext) => unknown;
  logOutput: (output: Output, input: Input, context: InspectorToolContext) => unknown;
  execute: (input: Input, context: InspectorToolContext, options: ToolExecutionOptions) => MaybePromise<Output>;
};

export function defineInspectorTool<Input, Output>({
  name,
  logInput = (input) => input,
  logOutput,
  execute,
  ...toolOptions
}: DefineInspectorToolOptions<Input, Output>): Tool<Input, Output> {
  return tool({
    ...toolOptions,
    execute: async (input: Input, options: ToolExecutionOptions) => {
      const context = toolContextSchema.parse(options.experimental_context);
      const toolLog = startToolLog(name, logInput(input, context), context);

      try {
        const output = await execute(input, context, options);
        finishToolLog(toolLog, logOutput(output, input, context));
        return output;
      } catch (err) {
        failToolLog(toolLog, err);
        throw err;
      }
    },
  } as unknown as Tool<Input, Output>);
}

function startToolLog(name: string, input: unknown, context: InspectorToolContext): ToolLogContext {
  const toolLog = {
    captureId: context.captureId,
    name,
    startedAt: Date.now(),
  };
  appendCaptureLog(context.captureId, "tool.started", {
    name,
    arguments: summarizeForLog(input),
  });
  return toolLog;
}

function finishToolLog(toolLog: ToolLogContext, output: unknown): void {
  appendCaptureLog(toolLog.captureId, "tool.completed", {
    name: toolLog.name,
    durationMs: Date.now() - toolLog.startedAt,
    output: summarizeForLog(output),
  });
}

function failToolLog(toolLog: ToolLogContext, error: unknown): void {
  appendCaptureLog(toolLog.captureId, "tool.failed", {
    name: toolLog.name,
    durationMs: Date.now() - toolLog.startedAt,
    error: error instanceof Error ? error.message : String(error),
  });
}
