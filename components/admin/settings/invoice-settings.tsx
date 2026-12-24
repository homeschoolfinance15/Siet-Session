"use client";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Trash2, Upload } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { addInvoiceAction, chooseInvoiceAction, deleteOrgDocumentAction } from "@/lib/actions/org-documents";
import { savePreschoolCodeAction } from "@/lib/actions/settings";
import { STORAGE_MESSAGE, type StorageDriverName } from "@/lib/storage/types";
import { uploadOrgFile } from "./upload-org-file";

type Invoice = { id: string; name: string; fileName: string | null; ready: boolean };

export function InvoiceChoice({ current, invoices }: { current: string | null; invoices: Invoice[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    start(async () => {
      const r = await action();
      if (!r.ok) return void toast.error(r.error);
      toast.success(done);
      router.refresh();
    });
  const row = (inv: Invoice | null) => {
    const id = inv?.id ?? null;
    const name = inv?.name ?? "SEIT Service Form";
    const inUse = current === id;
    return (
      <li key={id ?? "standard"} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{name}</span>
            {inUse && <Badge variant="signed">In use</Badge>}
            {inv && !inv.ready && <Badge variant="draft">Not set up yet</Badge>}
          </div>
          <p className="truncate text-xs text-muted-foreground">{inv ? inv.fileName : "The standard NYC Department of Education form, built in"}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          {!inUse && (!inv || inv.ready) && (
            <Button size="sm" disabled={pending} onClick={() => run(() => chooseInvoiceAction(id), `Teachers now print ${name}`)}>
              Use this
            </Button>
          )}
          {inv && (
            <Button size="sm" variant="outline" asChild>
              <Link href={`/admin/settings/invoice/${inv.id}`}>
                <Pencil /> {inv.ready ? "Edit" : "Set up"}
              </Link>
            </Button>
          )}
          {inv && !inUse && (
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Delete ${name}`}
              disabled={pending}
              onClick={() => confirm(`Delete "${name}"?`) && run(() => deleteOrgDocumentAction(inv.id), "Invoice deleted")}
            >
              <Trash2 />
            </Button>
          )}
        </div>
      </li>
    );
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Which invoice do you use?</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2">
          {row(null)}
          {invoices.map(row)}
        </ul>
      </CardContent>
    </Card>
  );
}

export function UploadInvoiceCard({ driver }: { driver: StorageDriverName | null }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onUpload() {
    setError(null);
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Choose a file first.");
    if (!/\.pdf$/i.test(file.name)) return setError("The invoice has to be a PDF. In Word, choose Save as → PDF first.");
    if (file.size > 3 * 1024 * 1024) return setError("That file is larger than 3 MB.");
    setBusy(true);
    try {
      const { pathname } = await uploadOrgFile(driver!, file);
      const r = await addInvoiceAction({ pathname, fileName: file.name });
      if (!r.ok) throw new Error(r.error);
      router.push(`/admin/settings/invoice/${r.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload your own invoice</CardTitle>
        <CardDescription>Upload a blank copy. Next, you mark where the child&apos;s name, session dates, times and totals go. You do this once.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!driver ? (
          <Alert variant="warning">{STORAGE_MESSAGE}</Alert>
        ) : (
          <>
            <Field id="invoice-file" label="Blank invoice" hint="PDF, up to 3 MB." error={error}>
              <Input id="invoice-file" ref={fileRef} type="file" accept="application/pdf,.pdf" className="h-auto py-2" />
            </Field>
            <Button onClick={onUpload} disabled={busy} className="sm:w-fit">
              {busy ? <Loader2 className="animate-spin" /> : <Upload />} {busy ? "Uploading…" : "Upload and set up"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function PreschoolCodeSettings({ code }: { code: string }) {
  const [value, setValue] = useState(code);
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Preschool code</CardTitle>
        <CardDescription>Printed as “NYC Preschool Code” on the SEIT Service Form. While it&apos;s blank, the form has an empty line to fill in by hand.</CardDescription>
      </CardHeader>
      <CardContent className="flex items-end gap-2">
        <Field id="preschoolCode" label="Code" className="w-48">
          <Input id="preschoolCode" value={value} onChange={(e) => setValue(e.target.value)} maxLength={30} />
        </Field>
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await savePreschoolCodeAction(value);
              if (r.ok) toast.success(r.message);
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
