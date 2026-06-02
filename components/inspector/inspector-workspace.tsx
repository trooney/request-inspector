"use client";

import { AgentWorkflow } from "./agent-workflow";
import { ResourceExplorer } from "./resource-explorer";
import { WorkspaceProvider } from "./workspace-context";

export function InspectorWorkspace() {
  return (
    <WorkspaceProvider>
      <div className="flex h-screen w-full overflow-hidden bg-background">
        {/* Left Panel: Agent Workflow */}
        <div className="flex-1 min-w-0 h-full">
          <AgentWorkflow />
        </div>

        {/* Right Panel: Resource Explorer */}
        <div className="w-[450px] shrink-0 h-full border-l border-border hidden md:block">
          <ResourceExplorer />
        </div>
      </div>
    </WorkspaceProvider>
  );
}
