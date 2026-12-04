"use client";
import * as React from "react";
import { FilePen, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createAmendmentAction } from "@/lib/actions/signing";

export function AmendButton({ sessionId, resume }: { sessionId: string; resume: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [pending, start] = React.useTransition();
  const go = () =>
    start(async () => {
      const r = await createAmendmentAction(sessionId);
      if (r && !r.ok) toast.error(r.error);
    });
  if (resume)
    return (
      <Button variant="outline" onClick={go} disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <FilePen />} Continue amendment
      </Button>
    );
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <FilePen /> Amend
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Amend this signed note?</DialogTitle>
            <DialogDescription>
              A new draft is created with a copy of this note. This signed version stays on file unchanged. When you sign the
              amendment, this version is marked &quot;Superseded&quot;.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={go} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <FilePen />} Create amendment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
