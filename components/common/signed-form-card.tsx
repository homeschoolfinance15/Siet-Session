"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Eye, FileText, Loader2, Trash2, Upload } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { deleteDocumentAction, registerDocumentAction } from "@/lib/actions/children";
import { deleteResponsibilityFormAction, registerResponsibilityFormAction } from "@/lib/actions/responsibility-forms";
import { guessContentType, safeStorageName, uploadToStorage } from "@/lib/storage/client";
import { DOCUMENT_MAX_BYTES, SIGNED_FORM_CONTENT_TYPES, STORAGE_MESSAGE, storagePaths, type StorageDriverName } from "@/lib/storage/types";
import { formatBytes } from "@/lib/utils";

type SignedForm = { id: string; fileName: string; sizeBytes: number; createdAt: string; uploadedBy: string };
/** Whose signed copy it is */
type Target = { kind: "child"; childId: string } | { kind: "teacher"; userId: string };
type OrgForm = { id: string; name: string; description: string | null; hasBlank: boolean };

function handlersFor(target: Target, orgFormId: string) {
  if (target.kind === "child") {
    const { childId } = target;
    return {
      prefix: storagePaths.documentPrefix(childId),
      payload: { kind: "document", childId } as const,
      register: (f: { pathname: string; fileName: string }) => registerDocumentAction({ childId, category: "OTHER", orgFormId, ...f }),
      remove: deleteDocumentAction,
      fileUrl: (id: string) => `/api/files/documents/${id}`,
    };
  }
  const { userId } = target;
  return {
    prefix: storagePaths.responsibilityFormPrefix(userId),
    payload: { kind: "responsibility-form", userId } as const,
    register: (f: { pathname: string; fileName: string }) => registerResponsibilityFormAction({ userId, orgFormId, ...f }),
    remove: deleteResponsibilityFormAction,
    fileUrl: (id: string) => `/api/files/responsibility-forms/${id}`,
  };
}

/** One of the organization's forms: open the blank, and upload, view and remove signed copies (PDF or photo). */
export function SignedFormCard({
  className,
  target,
  form,
  files,
  driver,
  canUpload,
  canEdit,
}: {
  className?: string;
  target: Target;
  form: OrgForm;
  files: SignedForm[];
  driver: StorageDriverName | null;
  /** The form still asks for signed copies */
  canUpload: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const handlers = handlersFor(target, form.id);
  const inputId = `signed-${form.id}-file`;

  async function onUpload() {
    setError(null);
    if (!driver) return setError(STORAGE_MESSAGE);
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Choose a file first.");
    if (file.size > DOCUMENT_MAX_BYTES) return setError("That file is larger than 20 MB.");
    const contentType = guessContentType(file);
    if (!SIGNED_FORM_CONTENT_TYPES.includes(contentType)) return setError("Upload the signed form as a PDF or a photo.");
    try {
      setProgress(0);
      const { pathname } = await uploadToStorage({
        driver,
        pathname: `${handlers.prefix}${safeStorageName(file.name)}`,
        file,
        contentType,
        payload: handlers.payload,
        onProgress: setProgress,
      });
      const r = await handlers.register({ pathname, fileName: file.name });
      if (!r.ok) throw new Error(r.error);
      toast.success("Signed form uploaded");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setProgress(null);
    }
  }

  function onRemove(f: SignedForm) {
    if (!confirm(`Remove "${f.fileName}"? This deletes the file.`)) return;
    start(async () => {
      const r = await handlers.remove(f.id);
      if (!r.ok) return void toast.error(r.error ?? "Failed");
      toast.success("Signed form removed");
      router.refresh();
    });
  }

  return (
    <Card id={`form-${form.id}`} className={className}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {form.name}
          <Badge variant={files.length ? "secondary" : "muted"}>{files.length ? "Signed copy on file" : "No signed copy yet"}</Badge>
        </CardTitle>
        {form.description && <CardDescription>{form.description}</CardDescription>}
        {form.hasBlank && (
          <a href={`/api/files/org-documents/${form.id}`} target="_blank" rel="noopener" className="w-fit text-sm text-primary hover:underline">
            Open the blank form
          </a>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {files.length > 0 && (
          <ul className="flex flex-col gap-2">
            {files.map((f) => (
              <li key={f.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <FileText className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{f.fileName}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(f.sizeBytes)} · uploaded {new Date(f.createdAt).toLocaleDateString()} by {f.uploadedBy}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="outline" asChild>
                    <a href={handlers.fileUrl(f.id)} target="_blank" rel="noopener">
                      <Eye /> View
                    </a>
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <a href={`${handlers.fileUrl(f.id)}?download=1`}>
                      <Download /> Download
                    </a>
                  </Button>
                  {canEdit && (
                    <Button size="sm" variant="ghost" aria-label={`Remove ${f.fileName}`} disabled={pending} onClick={() => onRemove(f)}>
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {canUpload && canEdit && !driver && <Alert variant="warning">{STORAGE_MESSAGE}</Alert>}
        {canUpload && canEdit && driver && (
          <div className="flex flex-col gap-3">
            <Field id={inputId} label={files.length ? "Add another signed copy" : "Signed form"} hint="PDF or photo, up to 20 MB." error={error}>
              <Input id={inputId} ref={fileRef} type="file" accept="application/pdf,image/*" className="h-auto py-2" />
            </Field>
            <Button onClick={onUpload} disabled={progress !== null} className="sm:w-fit">
              {progress !== null ? <Loader2 className="animate-spin" /> : <Upload />}
              {progress !== null ? `Uploading… ${Math.round(progress)}%` : "Upload signed form"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
