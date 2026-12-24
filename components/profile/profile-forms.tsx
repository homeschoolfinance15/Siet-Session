"use client";
import * as React from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save, Trash2 } from "lucide-react";
import { changePasswordAction, updateProfileAction } from "@/lib/actions/profile";
import { clearDefaultSignatureAction, saveDefaultSignatureAction } from "@/lib/actions/signing";
import { useOrg } from "@/components/org-provider";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SubmitButton } from "@/components/auth/submit-button";
import { SignaturePad, typedSignatureToPng, type SignaturePadHandle } from "@/components/signature/signature-pad";

export function ProfileForm({ initial }: { initial: { name: string; phone: string; certificationNumber: string; title: string } }) {
  const { staffTerm } = useOrg();
  const [state, action] = useActionState(updateProfileAction, {});
  React.useEffect(() => {
    if (state.ok) toast.success(state.message ?? "Saved");
  }, [state]);
  const v = state.values ?? initial;
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      {state.error && <Alert variant="destructive" className="sm:col-span-2">{state.error}</Alert>}
      <Field id="name" label="Full name" required error={state.fieldErrors?.name} className="sm:col-span-2">
        <Input id="name" name="name" defaultValue={v.name} autoComplete="name" required />
      </Field>
      <Field id="certificationNumber" label={`${staffTerm} certification #`} error={state.fieldErrors?.certificationNumber}>
        <Input id="certificationNumber" name="certificationNumber" defaultValue={v.certificationNumber} />
      </Field>
      <Field id="title" label="Title" error={state.fieldErrors?.title}>
        <Input id="title" name="title" defaultValue={v.title} />
      </Field>
      <Field id="phone" label="Phone" error={state.fieldErrors?.phone}>
        <Input id="phone" name="phone" type="tel" defaultValue={v.phone} autoComplete="tel" />
      </Field>
      <div className="flex items-end">
        <SubmitButton pendingText="Saving…">
          <Save /> Save profile
        </SubmitButton>
      </div>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePasswordAction, {});
  const ref = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="grid gap-4 sm:grid-cols-3" noValidate>
      {state.error && <Alert variant="destructive" className="sm:col-span-3">{state.error}</Alert>}
      {state.ok && <Alert variant="success" className="sm:col-span-3">{state.message}</Alert>}
      <Field id="current" label="Current password" error={state.fieldErrors?.current}>
        <Input id="current" name="current" type="password" autoComplete="current-password" />
      </Field>
      <Field id="password" label="New password" hint="At least 10 characters." error={state.fieldErrors?.password}>
        <Input id="password" name="password" type="password" autoComplete="new-password" />
      </Field>
      <Field id="confirm" label="Confirm new password" error={state.fieldErrors?.confirm}>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" />
      </Field>
      <div className="sm:col-span-3">
        <SubmitButton variant="outline" pendingText="Changing…">Change password</SubmitButton>
      </div>
    </form>
  );
}

export function DefaultSignature({ hasSignature, name }: { hasSignature: boolean; name: string }) {
  const router = useRouter();
  const pad = React.useRef<SignaturePadHandle>(null);
  const [editing, setEditing] = React.useState(!hasSignature);
  const [method, setMethod] = React.useState<"draw" | "type">("draw");
  const [typed, setTyped] = React.useState(name);
  const [empty, setEmpty] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [bust, setBust] = React.useState(0);

  const save = async () => {
    setBusy(true);
    try {
      const dataUrl = method === "draw" ? pad.current?.toPng() : typed.trim().length >= 2 ? await typedSignatureToPng(typed.trim()) : null;
      if (!dataUrl) {
        toast.error(method === "draw" ? "Draw your signature first." : "Type your full name.");
        return;
      }
      const r = await saveDefaultSignatureAction(dataUrl);
      if (!r.ok) return void toast.error(r.error ?? "Couldn't save the signature.");
      toast.success("Default signature saved");
      setEditing(false);
      setBust(Date.now());
      router.refresh();
    } finally {
      setBusy(false);
    }
  };
  const clear = async () => {
    setBusy(true);
    await clearDefaultSignatureAction();
    setBusy(false);
    setEditing(true);
    toast.success("Saved signature removed");
    router.refresh();
  };

  if (!editing && hasSignature)
    return (
      <div className="flex flex-col gap-3">
        <div className="flex h-32 items-center justify-center rounded-lg border bg-white p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/me/signature?v=${bust}`} alt="Your saved signature" className="max-h-full max-w-full object-contain" />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setEditing(true)}>
            Replace
          </Button>
          <Button variant="ghost" onClick={clear} disabled={busy}>
            <Trash2 /> Remove
          </Button>
        </div>
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      <Tabs value={method} onValueChange={(v) => setMethod(v as "draw" | "type")}>
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="draw" className="flex-1">
            Draw
          </TabsTrigger>
          <TabsTrigger value="type" className="flex-1">
            Type
          </TabsTrigger>
        </TabsList>
        <TabsContent value="draw" className="pt-3" forceMount hidden={method !== "draw"}>
          <SignaturePad ref={pad} onChange={setEmpty} />
        </TabsContent>
        <TabsContent value="type" className="pt-3">
          <Field id="typed-default" label="Type your full name">
            <Input id="typed-default" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} />
          </Field>
          <div className="mt-2 flex h-24 items-center overflow-hidden rounded-lg border bg-white px-4">
            <span className="truncate font-script text-4xl text-[#0b1f5c]">{typed || " "}</span>
          </div>
        </TabsContent>
      </Tabs>
      <div className="flex gap-2">
        <Button onClick={save} disabled={busy || (method === "draw" ? empty : typed.trim().length < 2)}>
          {busy ? <Loader2 className="animate-spin" /> : <Save />} Save signature
        </Button>
        {hasSignature && (
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
