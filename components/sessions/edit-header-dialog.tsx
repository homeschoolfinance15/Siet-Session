"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { updateSessionHeaderAction } from "@/lib/actions/sessions";
import { SessionHeaderForm } from "./session-header-form";

export function EditHeaderDialog({
  sessionId,
  initial,
  mandateMinutes,
}: {
  sessionId: string;
  initial: { sessionDate: string; startTime: string; endTime: string; site: string };
  mandateMinutes: number | null;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const onDone = useCallback(() => {
    setOpen(false);
    toast.success("Session details saved");
    router.refresh();
  }, [router]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Pencil /> Edit date / time / site
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Session details</DialogTitle>
        </DialogHeader>
        {open && (
          <SessionHeaderForm
            action={updateSessionHeaderAction.bind(null, sessionId)}
            initial={initial}
            submitLabel="Save"
            onDone={onDone}
            mandateMinutes={mandateMinutes}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
