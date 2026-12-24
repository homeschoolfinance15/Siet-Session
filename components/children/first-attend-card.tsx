"use client";
import { useActionState, useEffect, useState } from "react";
import { CalendarCheck, Pencil } from "lucide-react";
import { toast } from "sonner";
import { SubmitButton } from "@/components/auth/submit-button";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { saveFirstAttendAction } from "@/lib/actions/children";
import { formatDateTime, formatDateUS } from "@/lib/utils";

function FirstAttendFields({
  childId,
  date,
  submitLabel,
  onDone,
}: {
  childId: string;
  date: string;
  submitLabel: string;
  onDone?: () => void;
}) {
  const [state, formAction] = useActionState(saveFirstAttendAction.bind(null, childId), {});
  useEffect(() => {
    if (!state.ok) return;
    toast.success(state.message);
    onDone?.();
  }, [state, onDone]);
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {state.error && <Alert variant="destructive">{state.error}</Alert>}
      <Field id="firstSessionDate" label="Date of first session" required error={state.fieldErrors?.firstSessionDate}>
        <Input id="firstSessionDate" name="firstSessionDate" type="date" defaultValue={state.values?.firstSessionDate ?? date} required />
      </Field>
      <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
    </form>
  );
}

export function FirstAttendCard({
  childId,
  childName,
  canEdit,
  required,
  suggestedDate,
  form,
}: {
  childId: string;
  childName: string;
  canEdit: boolean;
  /** Session notes are blocked until the form is submitted. */
  required: boolean;
  /** "YYYY-MM-DD" of the earliest session on file, or "" */
  suggestedDate: string;
  form: { date: string; submittedBy: string | null; submittedAt: string } | null;
}) {
  const [open, setOpen] = useState(false);

  if (form) {
    return (
      <div className="flex items-center gap-3 rounded-xl border bg-card p-3 shadow-sm">
        <CalendarCheck className="size-5 shrink-0 text-signed-fg" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">First attend: {formatDateUS(form.date)}</p>
          <p className="text-xs text-muted-foreground">
            Submitted {form.submittedBy ? `by ${form.submittedBy} ` : ""}on {formatDateTime(form.submittedAt)}
          </p>
        </div>
        {canEdit && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="icon" variant="ghost" aria-label="Edit first attend date">
                <Pencil />
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>First attend form</DialogTitle>
                <DialogDescription>Correct the date of the first session with {childName}.</DialogDescription>
              </DialogHeader>
              <FirstAttendFields childId={childId} date={form.date} submitLabel="Save" onDone={() => setOpen(false)} />
            </DialogContent>
          </Dialog>
        )}
      </div>
    );
  }

  return (
    <Card className="border-draft/50">
      <CardHeader>
        <CardTitle>First attend form</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          {!canEdit
            ? "Not submitted yet."
            : required
              ? `Enter the date of the first session with ${childName}. Session notes can't be started until this is submitted.`
              : `Not submitted yet for ${childName}. Check the date of the first session and submit it.`}
        </p>
        {canEdit && <FirstAttendFields childId={childId} date={suggestedDate} submitLabel="Submit first attend form" />}
      </CardContent>
    </Card>
  );
}
