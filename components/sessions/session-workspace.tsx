"use client";
import { toast } from "sonner";
import type { SessionNote } from "@/lib/schema/sessionNote";
import { SessionEditor, type ChildGoalOption, type EditorHeader } from "./session-editor";

export function SessionWorkspace(props: {
  sessionId: string;
  initialNote: SessionNote;
  initialAiFilled: string[];
  serverUpdatedAt: string;
  header: EditorHeader;
  goals: ChildGoalOption[];
  readOnly: boolean;
}) {
  return (
    <SessionEditor
      {...props}
      onSignRequest={() => toast.info("Signing is added in the next phase.")}
    />
  );
}
