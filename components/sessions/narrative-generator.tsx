"use client";
import * as React from "react";
import { FileText, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Alert } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { SessionNote } from "@/lib/schema/sessionNote";
import { generateNarrative, hasNarrativeContent, type NarrativeContext } from "@/lib/narrative";

/**
 * "Write narrative from form": builds a narrative from the answers (no AI), lets the teacher
 * edit it, then puts it into the "Child's performance / data" box (replace or add below).
 */
export function NarrativeGenerator({
  note,
  context,
  current,
  onApply,
  disabled,
}: {
  note: SessionNote;
  context: NarrativeContext;
  current: string;
  onApply: (text: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const enough = hasNarrativeContent(note);

  function openDialog() {
    setDraft(generateNarrative(note, context));
    setOpen(true);
  }
  function apply(mode: "replace" | "append") {
    const text = draft.trim();
    if (!text) return;
    onApply(mode === "append" && current.trim() ? `${current.trim()}\n\n${text}` : text);
    setOpen(false);
  }

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={openDialog} disabled={disabled}>
        <FileText /> Write narrative from form
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Session narrative</DialogTitle>
            <DialogDescription>
              Written from your answers in the form (no AI). Read it, edit anything you like, then add it to the note.
            </DialogDescription>
          </DialogHeader>
          {!enough && (
            <Alert variant="warning">Most of the form is still empty, so the narrative is short. Fill in more sections and generate again.</Alert>
          )}
          <Textarea aria-label="Generated narrative" rows={12} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={8000} />
          <DialogFooter className="gap-2 sm:justify-between">
            <Button type="button" variant="ghost" onClick={() => setDraft(generateNarrative(note, context))}>
              <RotateCcw /> Start over
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              {current.trim() && (
                <Button type="button" variant="outline" onClick={() => apply("append")} disabled={!draft.trim()}>
                  Add below existing text
                </Button>
              )}
              <Button type="button" onClick={() => apply("replace")} disabled={!draft.trim()}>
                {current.trim() ? "Replace narrative" : "Use this narrative"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
