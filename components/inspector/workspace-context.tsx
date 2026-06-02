"use client";

import type React from "react";
import { createContext, useContext, useState } from "react";
import type { Lens, ResourceRef, Role } from "@/lib/types";
import { isSupportedResourceRef } from "./chat-part-decoding";

interface WorkspaceContextType {
  activeCaptureId: string | null;
  setActiveCaptureId: (id: string | null) => void;
  role: Role | null;
  setRole: (role: Role | null) => void;
  lens: Lens | null;
  setLens: (lens: Lens | null) => void;
  selectedResource: ResourceRef | null;
  setSelectedResource: (ref: ResourceRef | null) => void;
  highlightContext: string | null;
  setHighlightContext: (ctx: string | null) => void;
  rolePromptCanceled: boolean;
  setRolePromptCanceled: (canceled: boolean) => void;
  lensPromptCanceled: boolean;
  setLensPromptCanceled: (canceled: boolean) => void;
  newSession: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [activeCaptureId, setActiveCaptureIdState] = useState<string | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [lens, setLens] = useState<Lens | null>(null);
  const [selectedResource, setSelectedResource] = useState<ResourceRef | null>(null);
  const [highlightContext, setHighlightContext] = useState<string | null>(null);
  const [rolePromptCanceled, setRolePromptCanceled] = useState<boolean>(false);
  const [lensPromptCanceled, setLensPromptCanceled] = useState<boolean>(false);

  const setActiveCaptureId = (id: string | null) => {
    setActiveCaptureIdState(id);
  };

  const handleSetRole = (newRole: Role | null) => {
    setRole(newRole);
  };

  const handleSetLens = (newLens: Lens | null) => {
    setLens(newLens);
  };

  const handleSetSelectedResource = (ref: ResourceRef | null) => {
    if (ref && !isSupportedResourceRef(ref)) return;
    setSelectedResource(ref);
  };

  const handleSetRolePromptCanceled = (canceled: boolean) => {
    setRolePromptCanceled(canceled);
  };

  const handleSetLensPromptCanceled = (canceled: boolean) => {
    setLensPromptCanceled(canceled);
  };

  const newSession = () => {
    setActiveCaptureId(null);
    handleSetRole(null);
    handleSetLens(null);
    handleSetSelectedResource(null);
    setHighlightContext(null);
    handleSetRolePromptCanceled(false);
    handleSetLensPromptCanceled(false);
  };

  return (
    <WorkspaceContext.Provider
      value={{
        activeCaptureId,
        setActiveCaptureId,
        role,
        setRole: handleSetRole,
        lens,
        setLens: handleSetLens,
        selectedResource,
        setSelectedResource: handleSetSelectedResource,
        highlightContext,
        setHighlightContext,
        rolePromptCanceled,
        setRolePromptCanceled: handleSetRolePromptCanceled,
        lensPromptCanceled,
        setLensPromptCanceled: handleSetLensPromptCanceled,
        newSession,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (context === undefined) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }
  return context;
}
