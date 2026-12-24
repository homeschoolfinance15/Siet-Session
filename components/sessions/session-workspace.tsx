"use client";
import * as React from "react";
import type { SessionNote } from "@/lib/schema/sessionNote";
import type { StorageDriverName } from "@/lib/storage/types";
import { useNoteForm } from "@/components/note-form-provider";
import { validateForSigning } from "@/lib/validation/signing";
import { SessionEditor, type ChildGoalOption, type EditorApi, type EditorHeader } from "./session-editor";
import { DescribePanel } from "./describe-panel";
import { SignDialog, type SignerDefaults } from "./sign-dialog";

export function SessionWorkspace(props: {
  sessionId: string;
  childId: string;
  initialNote: SessionNote;
  initialAiFilled: string[];
  serverUpdatedAt: string;
  header: EditorHeader;
  goals: ChildGoalOption[];
  readOnly: boolean;
  driver: StorageDriverName | null;
  transcript: string;
  pristine: boolean;
  signer: SignerDefaults | null;
  /** Rendered after the last form section (the session narrative). */
  bottomSlot?: React.ReactNode;
}) {
  const { childId, driver, transcript, pristine, signer, ...editorProps } = props;
  const form = useNoteForm();
  const [signApi, setSignApi] = React.useState<EditorApi | null>(null);
  const [open, setOpen] = React.useState(false);
  const warnings = signApi ? validateForSigning(signApi.note, props.header, form).warnings : [];
  return (
    <>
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
        onSignRequest={(api) => {
          setSignApi(api);
          setOpen(true);
        }}
      />
      {signer && !props.readOnly && (
        <SignDialog open={open} onOpenChange={setOpen} sessionId={props.sessionId} signer={signer} api={signApi} warnings={warnings} />
      )}
    </>
  );
}
