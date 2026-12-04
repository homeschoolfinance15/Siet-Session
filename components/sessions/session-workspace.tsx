"use client";
import { toast } from "sonner";
import type { SessionNote } from "@/lib/schema/sessionNote";
import type { StorageDriverName } from "@/lib/storage/types";
import { SessionEditor, type ChildGoalOption, type EditorHeader } from "./session-editor";
import { DescribePanel } from "./describe-panel";

export function SessionWorkspace(props: {
  sessionId: string;
  childId: string;
  initialNote: SessionNote;
  initialAiFilled: string[];
  serverUpdatedAt: string;
  header: EditorHeader;
  goals: ChildGoalOption[];
  readOnly: boolean;
  driver: StorageDriverName;
  transcript: string;
  pristine: boolean;
}) {
  const { childId, driver, transcript, pristine, ...editorProps } = props;
  return (
    <SessionEditor
      {...editorProps}
      topSlot={
        props.readOnly
          ? undefined
          : (api) => (
              <DescribePanel
                api={api}
                sessionId={props.sessionId}
                childId={childId}
                driver={driver}
                initialTranscript={transcript}
                startOpen={pristine}
              />
            )
      }
      onSignRequest={() => toast.info("Signing is added in the next phase.")}
    />
  );
}
