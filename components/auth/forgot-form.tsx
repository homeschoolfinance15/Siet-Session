"use client";
import Link from "next/link";
import { useActionState } from "react";
import { forgotPasswordAction } from "@/lib/actions/auth";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "./submit-button";

export function ForgotForm() {
  const [state, action] = useActionState(forgotPasswordAction, {});
  if (state.ok) return <Alert variant="success">{state.message}</Alert>;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field id="email" label="Email" error={state.fieldErrors?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>
      <SubmitButton className="w-full" pendingText="Sending…">Send reset link</SubmitButton>
      <Link href="/login" className="text-center text-sm text-primary hover:underline">Back to sign in</Link>
    </form>
  );
}
