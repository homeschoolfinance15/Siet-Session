"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createSessionAction } from "@/lib/actions/sessions";
import { SessionHeaderForm } from "./session-header-form";

function nowRounded() {
  const d = new Date();
  d.setMinutes(Math.floor(d.getMinutes() / 5) * 5);
  return d;
}
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const localISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function NewSessionDialog({
  childId,
  childName,
  defaultSite,
  mandateMinutes,
}: {
  childId: string;
  childName: string;
  defaultSite: string;
  mandateMinutes: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [initial, setInitial] = useState<{ sessionDate: string; startTime: string; endTime: string; site: string } | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          const end = nowRounded();
          const start = new Date(end.getTime() - (mandateMinutes ?? 60) * 60000);
          const sameDay = start.getDate() === end.getDate();
          setInitial({
            sessionDate: localISO(end),
            startTime: sameDay ? hhmm(start) : "",
            endTime: sameDay ? hhmm(end) : "",
            site: defaultSite,
          });
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus /> New session
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New session for {childName}</DialogTitle>
          <DialogDescription>Times default to a session that just ended. Adjust if needed.</DialogDescription>
        </DialogHeader>
        {initial && (
          <SessionHeaderForm
            action={createSessionAction.bind(null, childId)}
            initial={initial}
            submitLabel="Create session"
            mandateMinutes={mandateMinutes}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
