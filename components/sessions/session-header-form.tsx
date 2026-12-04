"use client";
import { useActionState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/auth/submit-button";
import type { FormState } from "@/lib/validation/auth";
import { durationMinutes } from "@/lib/utils";
import { useState } from "react";

export function SessionHeaderForm({
  action,
  initial,
  submitLabel,
  onDone,
  mandateMinutes,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  initial: { sessionDate: string; startTime: string; endTime: string; site: string };
  submitLabel: string;
  onDone?: () => void;
  mandateMinutes?: number | null;
}) {
  const [state, formAction] = useActionState(action, {});
  const [start, setStart] = useState(state.values?.startTime ?? initial.startTime);
  const [end, setEnd] = useState(state.values?.endTime ?? initial.endTime);
  const fe = state.fieldErrors ?? {};
  const v = { ...initial, ...(state.values ?? {}) };
  const dur = durationMinutes(start, end);
  useEffect(() => {
    if (state.ok) onDone?.();
  }, [state, onDone]);
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {state.error && <Alert variant="destructive">{state.error}</Alert>}
      <Field id="sessionDate" label="Session date" required error={fe.sessionDate}>
        <Input id="sessionDate" name="sessionDate" type="date" defaultValue={v.sessionDate} required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="startTime" label="Start time" required error={fe.startTime}>
          <Input id="startTime" name="startTime" type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field id="endTime" label="End time" required error={fe.endTime}>
          <Input id="endTime" name="endTime" type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
        </Field>
      </div>
      <p className="-mt-2 text-sm text-muted-foreground" aria-live="polite">
        {dur == null ? "Duration: —" : dur <= 0 ? <span className="text-destructive">End time must be after start time</span> : <>Duration: <b>{dur} min</b>{mandateMinutes ? ` (mandate ${mandateMinutes} min)` : ""}</>}
      </p>
      <Field id="site" label="Site / location" error={fe.site}>
        <Input id="site" name="site" defaultValue={v.site} />
      </Field>
      <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
    </form>
  );
}
