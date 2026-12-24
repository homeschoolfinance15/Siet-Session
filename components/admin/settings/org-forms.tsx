"use client";
import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { FirstAttendRule, OrgFormAudience } from "@prisma/client";
import { Eye, FileText, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { deleteOrgDocumentAction, saveFirstAttendSettingsAction, saveOrgFormAction } from "@/lib/actions/org-documents";
import { FORM_AUDIENCES } from "@/lib/org-forms";
import { DOCUMENT_MAX_BYTES, STORAGE_MESSAGE, type StorageDriverName } from "@/lib/storage/types";
import { uploadOrgFile } from "./upload-org-file";

type Details = { name: string; description: string; audience: OrgFormAudience; collectSigned: boolean };
const EMPTY: Details = { name: "", description: "", audience: "CHILD", collectSigned: false };
const ACCEPT = "application/pdf,image/*,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const SIGNED_LABEL: Record<OrgFormAudience, string | null> = {
  CHILD: "Ask for a signed copy for each child (uploaded in the child's Documents)",
  TEACHER: "Ask each teacher for a signed copy (they get a reminder until it's uploaded)",
  GENERAL: null,
};

/** Adds a form, or edits `form`. */
function FormFields({
  driver,
  form,
  onDone,
}: {
  driver: StorageDriverName | null;
  form?: { id: string; fileName: string | null } & Details;
  onDone?: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [v, setV] = useState<Details>(form ?? EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signedLabel = SIGNED_LABEL[v.audience];

  async function onSave() {
    setError(null);
    const file = fileRef.current?.files?.[0];
    if (v.name.trim().length < 2) return setError("Enter a name for the form.");
    if (file && file.size > DOCUMENT_MAX_BYTES) return setError("That file is larger than 20 MB.");
    setBusy(true);
    try {
      const uploaded = file ? { ...(await uploadOrgFile(driver!, file)), fileName: file.name } : null;
      const { name, description, audience, collectSigned } = v;
      const r = await saveOrgFormAction(form?.id ?? null, { name, description, audience, collectSigned }, uploaded);
      if (!r.ok) throw new Error(r.error);
      toast.success(form ? "Form saved" : "Form added");
      if (!form) setV(EMPTY);
      if (fileRef.current) fileRef.current.value = "";
      onDone?.();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The form couldn't be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-name`} label="Name" required>
          <Input id={`${id}-name`} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Pull-out consent" maxLength={120} />
        </Field>
        <Field id={`${id}-audience`} label="Who is it for?">
          <NativeSelect id={`${id}-audience`} value={v.audience} onChange={(e) => setV({ ...v, audience: e.target.value as OrgFormAudience })}>
            {Object.entries(FORM_AUDIENCES).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Field id={`${id}-description`} label="Instructions for teachers (optional)">
        <Input
          id={`${id}-description`}
          value={v.description}
          onChange={(e) => setV({ ...v, description: e.target.value })}
          placeholder="e.g. Signed by the parent and the site director"
          maxLength={300}
        />
      </Field>
      {driver ? (
        <Field
          id={`${id}-file`}
          label={form?.fileName ? "Replace the blank copy (optional)" : "Blank copy"}
          hint={form?.fileName ? `Current file: ${form.fileName}` : "PDF, photo or Word document, up to 20 MB."}
        >
          <Input id={`${id}-file`} ref={fileRef} type="file" accept={ACCEPT} className="h-auto py-2" />
        </Field>
      ) : (
        <Alert variant="warning">{STORAGE_MESSAGE}</Alert>
      )}
      {signedLabel && (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-5 accent-[var(--primary)]" checked={v.collectSigned} onChange={(e) => setV({ ...v, collectSigned: e.target.checked })} />
          <span>{signedLabel}</span>
        </label>
      )}
      {error && <Alert variant="destructive">{error}</Alert>}
      <Button onClick={onSave} disabled={busy} className="sm:w-fit">
        {busy ? <Loader2 className="animate-spin" /> : form ? null : <Plus />} {form ? "Save" : "Add form"}
      </Button>
    </div>
  );
}

export function AddFormCard({ driver }: { driver: StorageDriverName | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Add a form</CardTitle>
      </CardHeader>
      <CardContent>
        <FormFields driver={driver} />
      </CardContent>
    </Card>
  );
}

export function OrgFormRow({
  driver,
  form,
}: {
  driver: StorageDriverName | null;
  form: { id: string; name: string; description: string | null; audience: OrgFormAudience; collectSigned: boolean; fileName: string | null };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const onDelete = () => {
    if (!confirm(`Delete "${form.name}"? Teachers won't be able to open it anymore.`)) return;
    start(async () => {
      const r = await deleteOrgDocumentAction(form.id);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Form deleted");
      router.refresh();
    });
  };
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <FileText className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{form.name}</span>
            <Badge variant="secondary">{FORM_AUDIENCES[form.audience]}</Badge>
            {form.collectSigned && <Badge variant="outline">Signed copy needed</Badge>}
          </div>
          {form.description && <p className="text-sm text-muted-foreground">{form.description}</p>}
          <p className="truncate text-xs text-muted-foreground">{form.fileName ?? "No blank copy uploaded"}</p>
        </div>
      </div>
      <div className="flex shrink-0 gap-1">
        {form.fileName && (
          <Button size="sm" variant="outline" asChild>
            <a href={`/api/files/org-documents/${form.id}`} target="_blank" rel="noopener">
              <Eye /> View
            </a>
          </Button>
        )}
        <Button size="sm" variant="ghost" aria-label={`Edit ${form.name}`} onClick={() => setOpen(true)}>
          <Pencil />
        </Button>
        <Button size="sm" variant="ghost" aria-label={`Delete ${form.name}`} disabled={pending} onClick={onDelete}>
          <Trash2 />
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit form</DialogTitle>
          </DialogHeader>
          <FormFields driver={driver} form={{ ...form, description: form.description ?? "" }} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </li>
  );
}

const RULES: Record<FirstAttendRule, string> = {
  REQUIRED: "Required before the first session note",
  REMINDER: "Shown as a reminder, nothing is blocked",
  OFF: "Not used",
};

export function FirstAttendSettings({ initial }: { initial: { firstAttendName: string; firstAttendRule: FirstAttendRule } }) {
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader>
        <CardTitle>First session date</CardTitle>
        <CardDescription>A short form in the app where the teacher enters the date of the first session with a child.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="firstAttendName" label="What you call it">
            <Input id="firstAttendName" value={v.firstAttendName} maxLength={60} onChange={(e) => setV({ ...v, firstAttendName: e.target.value })} />
          </Field>
          <Field id="firstAttendRule" label="Rule">
            <NativeSelect id="firstAttendRule" value={v.firstAttendRule} onChange={(e) => setV({ ...v, firstAttendRule: e.target.value as FirstAttendRule })}>
              {Object.entries(RULES).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Button
          className="w-fit"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveFirstAttendSettingsAction(v);
              if (r.ok) toast.success("Saved");
              else toast.error(r.error);
            })
          }
        >
          Save
        </Button>
      </CardContent>
    </Card>
  );
}
