"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRightLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { reassignChildAction } from "@/lib/actions/admin-children";

export function ReassignChild({
  childId,
  childName,
  currentTeacherId,
  teachers,
}: {
  childId: string;
  childName: string;
  currentTeacherId: string;
  teachers: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [to, setTo] = React.useState("");
  const [pending, start] = React.useTransition();
  const submit = () =>
    start(async () => {
      const r = await reassignChildAction(childId, to);
      if (!r.ok) return void toast.error(r.error ?? "Couldn't reassign");
      toast.success(`${childName} reassigned`);
      setOpen(false);
      router.refresh();
    });
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <ArrowRightLeft /> Reassign
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reassign {childName}</DialogTitle>
            <DialogDescription>
              The new teacher sees the child&apos;s profile, goals and documents and logs new sessions. Past sessions stay with the teacher who ran
              them.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`reassign-${childId}`}>New teacher</Label>
            <NativeSelect id={`reassign-${childId}`} value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Choose a teacher…</option>
              {teachers
                .filter((t) => t.id !== currentTeacherId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </NativeSelect>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={!to || pending}>
              {pending && <Loader2 className="animate-spin" />} Reassign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
