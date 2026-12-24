"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Loader2, PenLine } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { SignaturePad, typedSignatureToPng, type SignaturePadHandle } from "@/components/signature/signature-pad";
import { signSessionAction } from "@/lib/actions/signing";
import { noteFieldLabel } from "@/lib/schema/note-form";
import { useNoteForm } from "@/components/note-form-provider";
import { useOrg } from "@/components/org-provider";
import { formatDateTime } from "@/lib/utils";
import type { EditorApi } from "./session-editor";

export type SignerDefaults = {
  name: string;
  certificationNumber: string | null;
  title: string | null;
  hasDefaultSignature: boolean;
};

export function SignDialog({
  open,
  onOpenChange,
  sessionId,
  signer,
  api,
  warnings,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  sessionId: string;
  signer: SignerDefaults;
  api: EditorApi | null;
  warnings: { path: string; message: string }[];
}) {
  const { staffTerm } = useOrg();
  const form = useNoteForm();
  const router = useRouter();
  const pad = React.useRef<SignaturePadHandle>(null);
  const [method, setMethod] = React.useState<"default" | "draw" | "type">(signer.hasDefaultSignature ? "default" : "draw");
  const [typed, setTyped] = React.useState(signer.name);
  const [padEmpty, setPadEmpty] = React.useState(true);
  const [cert, setCert] = React.useState(signer.certificationNumber ?? "");
  const [title, setTitle] = React.useState(signer.title ?? "");
  const [certify, setCertify] = React.useState(false);
  const [saveDefault, setSaveDefault] = React.useState(!signer.hasDefaultSignature);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const close = () => {
    setError(null);
    onOpenChange(false);
  };

  const signatureReady = method === "default" ? signer.hasDefaultSignature : method === "draw" ? !padEmpty : typed.trim().length >= 2;

  const submit = async () => {
    if (!api) return;
    setError(null);
    if (!certify) return setError("Check the certification box to sign.");
    if (!signatureReady) return setError(method === "draw" ? "Draw your signature first." : "Type your full name.");
    setBusy(true);
    try {
      // Make sure the server has exactly what the teacher sees before locking it.
      const saved = await api.flush();
      if (!saved) {
        setError("Your latest changes couldn't be saved. Check your connection and try again.");
        return;
      }
      let signature: Parameters<typeof signSessionAction>[1]["signature"];
      if (method === "default") signature = { kind: "default" };
      else if (method === "draw") {
        const dataUrl = pad.current?.toPng();
        if (!dataUrl) return setError("Draw your signature first.");
        signature = { kind: "draw", dataUrl };
      } else {
        signature = { kind: "type", dataUrl: await typedSignatureToPng(typed.trim()), typed: typed.trim() };
      }
      const r = await signSessionAction(sessionId, {
        signature,
        certificationNumber: cert.trim() || null,
        title: title.trim() || null,
        saveAsDefault: method !== "default" && saveDefault,
        confirmWarnings: true,
        certify: true,
        certification: form.certification,
        expectedUpdatedAt: api.serverStamp(),
      });
      if (!r.ok) {
        const details = r.errors ? Object.keys(r.errors).map((p) => noteFieldLabel(form, p)).join(", ") : "";
        setError(details ? `${r.error} (${details})` : r.error);
        return;
      }
      try {
        localStorage.removeItem(`seit:draft:${sessionId}`);
      } catch {}
      toast.success("Note signed and locked. The PDF is ready.");
      close();
      router.refresh();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Signing failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && (v ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-xl" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PenLine className="size-5" /> Sign session note
          </DialogTitle>
          <DialogDescription>Once signed, the note is locked. To change it later you&apos;ll create an amendment.</DialogDescription>
        </DialogHeader>

        {warnings.length > 0 && (
          <Alert variant="warning" role="status">
            <AlertTriangle />
            <div>
              <p className="font-medium">You&apos;re signing with these warnings:</p>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {warnings.map((w) => (
                  <li key={w.path}>{w.message}</li>
                ))}
              </ul>
            </div>
          </Alert>
        )}

        <Tabs value={method} onValueChange={(v) => setMethod(v as typeof method)}>
          <TabsList className="w-full">
            {signer.hasDefaultSignature && (
              <TabsTrigger value="default" className="flex-1">
                Saved
              </TabsTrigger>
            )}
            <TabsTrigger value="draw" className="flex-1">
              Draw
            </TabsTrigger>
            <TabsTrigger value="type" className="flex-1">
              Type
            </TabsTrigger>
          </TabsList>
          {signer.hasDefaultSignature && (
            <TabsContent value="default" className="pt-3">
              <div className="flex h-32 items-center justify-center rounded-lg border bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/api/me/signature" alt="Your saved signature" className="max-h-full max-w-full object-contain" />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Change your saved signature on your Profile page.</p>
            </TabsContent>
          )}
          <TabsContent value="draw" className="pt-3" forceMount hidden={method !== "draw"}>
            <SignaturePad ref={pad} onChange={setPadEmpty} />
          </TabsContent>
          <TabsContent value="type" className="pt-3">
            <Field id="typed-signature" label="Type your full name">
              <Input id="typed-signature" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="name" maxLength={80} />
            </Field>
            <div className="mt-2 flex h-24 items-center overflow-hidden rounded-lg border bg-white px-4">
              <span className="truncate font-script text-4xl text-[#0b1f5c]">{typed || " "}</span>
            </div>
          </TabsContent>
        </Tabs>

        {method !== "default" && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={saveDefault} onChange={(e) => setSaveDefault(e.target.checked)} />
            Save as my default signature
          </label>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="sign-cert" label={`${staffTerm} certification #`}>
            <Input id="sign-cert" value={cert} onChange={(e) => setCert(e.target.value)} maxLength={60} />
          </Field>
          <Field id="sign-title" label="Title">
            <Input id="sign-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
          </Field>
          <Field id="sign-date" label="Date signed">
            <SignedAtClock />
          </Field>
        </div>
        <p className="-mt-1 text-xs text-muted-foreground">
          Your certification # and title are saved to your profile and filled in for you next time.
        </p>

        <label className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-primary"
            checked={certify}
            onChange={(e) => setCertify(e.target.checked)}
            aria-describedby="cert-text"
          />
          <span id="cert-text">
            <span className="font-medium">{form.certification}</span>
            <span className="block text-muted-foreground">Signed electronically as {signer.name}.</span>
          </span>
        </label>

        {error && (
          <Alert variant="destructive">
            <AlertTriangle />
            <span>{error}</span>
          </Alert>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button variant="success" size="lg" onClick={submit} disabled={busy || !certify || !signatureReady}>
            {busy ? <Loader2 className="animate-spin" /> : <PenLine />} {busy ? "Signing…" : "Sign & lock note"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Date signed" preview. Mounted with the dialog content, so it starts fresh each time it opens. */
function SignedAtClock() {
  const { timeZone } = useOrg();
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return <Input id="sign-date" value={formatDateTime(now, timeZone)} readOnly className="bg-muted" />;
}
