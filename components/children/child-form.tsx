"use client";
import { useActionState, useRef } from "react";
import { useOrg } from "@/components/org-provider";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MandateRow } from "@/components/children/mandate-fields";
import { SubmitButton } from "@/components/auth/submit-button";
import { NativeSelect } from "@/components/ui/select";
import type { FormState } from "@/lib/validation/auth";
import { AlertTriangle } from "lucide-react";

type Values = {
  firstName?: string;
  lastName?: string;
  nycId?: string;
  dob?: string;
  site?: string;
  mandateFrequency?: string;
  mandateMinutes?: string;
  indirectFrequency?: string;
  indirectMinutes?: string;
  notes?: string;
  teacherId?: string;
};

export function ChildForm({
  action,
  initial,
  submitLabel,
  cancelHref,
  teachers,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  initial?: Values;
  submitLabel: string;
  cancelHref: string;
  /** Admins only: choose which teacher the child is assigned to. */
  teachers?: { id: string; name: string; role: string }[];
}) {
  const { childIdLabel } = useOrg();
  const [state, formAction] = useActionState(action, {});
  const confirmRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fe = state.fieldErrors ?? {};
  const v: Values = { ...initial, ...(state.values ?? {}) };
  const dup = state.error === "DUPLICATE_NYC_ID";

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="confirmDuplicate" ref={confirmRef} defaultValue="0" />
      {state.error && !dup && <Alert variant="destructive">{state.error}</Alert>}
      {dup && (
        <Alert variant="warning">
          <AlertTriangle />
          <div className="flex flex-col gap-2">
            <p>{state.message}</p>
            <div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  if (confirmRef.current) confirmRef.current.value = "1";
                  formRef.current?.requestSubmit();
                }}
              >
                Save anyway
              </Button>
            </div>
          </div>
        </Alert>
      )}
      {teachers && (
        <Field id="teacherId" label="Teacher" required hint="The teacher who will run this child's sessions. You can reassign later." error={fe.teacherId}>
          <NativeSelect id="teacherId" name="teacherId" defaultValue={v.teacherId ?? ""} aria-invalid={!!fe.teacherId}>
            <option value="">Choose a teacher…</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.role === "ADMIN" ? " (admin)" : ""}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="firstName" label="First name" required error={fe.firstName}>
          <Input id="firstName" name="firstName" defaultValue={v.firstName} autoComplete="off" aria-invalid={!!fe.firstName} />
        </Field>
        <Field id="lastName" label="Last name" required error={fe.lastName}>
          <Input id="lastName" name="lastName" defaultValue={v.lastName} autoComplete="off" aria-invalid={!!fe.lastName} />
        </Field>
        <Field id="nycId" label={`${childIdLabel} #`} required error={fe.nycId}>
          <Input id="nycId" name="nycId" defaultValue={v.nycId} autoComplete="off" aria-invalid={!!fe.nycId} />
        </Field>
        <Field id="dob" label="Date of birth" required error={fe.dob}>
          <Input id="dob" name="dob" type="date" defaultValue={v.dob} aria-invalid={!!fe.dob} />
        </Field>
      </div>
      <Field id="site" label="Site / location" hint="Default for new sessions. You can change it per session." error={fe.site}>
        <Input id="site" name="site" defaultValue={v.site} placeholder="e.g. Bright Start Preschool, Room 3" />
      </Field>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1.5 text-sm font-medium">IEP mandate (freq × duration)</legend>
        <MandateRow
          title="Direct"
          frequencyName="mandateFrequency"
          minutesName="mandateMinutes"
          initialFrequency={v.mandateFrequency ?? ""}
          initialMinutes={v.mandateMinutes ?? ""}
          error={fe.mandateFrequency?.[0] ?? fe.mandateMinutes?.[0]}
        />
        <MandateRow
          title="Indirect"
          frequencyName="indirectFrequency"
          minutesName="indirectMinutes"
          initialFrequency={v.indirectFrequency || "0"}
          initialMinutes={v.indirectMinutes ?? ""}
          error={fe.indirectFrequency?.[0] ?? fe.indirectMinutes?.[0]}
        />
        <p className="text-xs text-muted-foreground">Leave indirect at 0 if the child doesn&apos;t have it.</p>
      </fieldset>
      <Field id="notes" label="Notes" hint="Parent contact, schedule, etc." error={fe.notes}>
        <Textarea id="notes" name="notes" defaultValue={v.notes} rows={4} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" asChild>
          <a href={cancelHref}>Cancel</a>
        </Button>
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
