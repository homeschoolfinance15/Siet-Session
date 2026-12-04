"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signupAction } from "@/lib/actions/auth";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "./submit-button";

export function SignupForm() {
  const [state, action] = useActionState(signupAction, {});
  const fe = state.fieldErrors ?? {};
  const v = state.values ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error && <Alert variant="destructive">{state.error}</Alert>}
      <Field id="name" label="Full name" required error={fe.name}>
        <Input id="name" name="name" autoComplete="name" required defaultValue={v.name} aria-invalid={!!fe.name} />
      </Field>
      <Field id="email" label="Email" required error={fe.email}>
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={v.email} aria-invalid={!!fe.email} />
      </Field>
      <Field id="password" label="Password" required hint="At least 10 characters." error={fe.password}>
        <Input id="password" name="password" type="password" autoComplete="new-password" required aria-invalid={!!fe.password} />
      </Field>
      <Field id="phone" label="Phone (optional)" error={fe.phone}>
        <Input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" defaultValue={v.phone} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="certificationNumber" label="SEIT certification #" required error={fe.certificationNumber}>
          <Input id="certificationNumber" name="certificationNumber" required defaultValue={v.certificationNumber} aria-invalid={!!fe.certificationNumber} />
        </Field>
        <Field id="title" label="Title" required error={fe.title} hint="Printed on your signature block.">
          <Input id="title" name="title" placeholder="e.g. SEIT" required defaultValue={v.title} aria-invalid={!!fe.title} />
        </Field>
      </div>
      <SubmitButton className="w-full" pendingText="Creating account…">Create account</SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="text-primary underline-offset-4 hover:underline">Sign in</Link>
      </p>
    </form>
  );
}
