"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Eye, FileText, Image as ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/layout/page-header";
import { registerDocumentAction, deleteDocumentAction } from "@/lib/actions/children";
import { uploadToStorage, safeStorageName } from "@/lib/storage/client";
import { STORAGE_MESSAGE, type StorageDriverName } from "@/lib/storage/types";
import { Alert } from "@/components/ui/alert";
import { formatBytes } from "@/lib/utils";
import { EditDocumentButton } from "./edit-document-button";

const MAX = 20 * 1024 * 1024;
const ACCEPT =
  "application/pdf,image/*,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const CATEGORY_LABELS = { IEP: "IEP", MANDATE: "Mandate", EVALUATION: "Evaluation", OTHER: "Other" } as const;

type Doc = {
  id: string;
  category: keyof typeof CATEGORY_LABELS;
  label: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: string;
};

function guessType(f: File) {
  if (f.type) return f.type;
  const n = f.name.toLowerCase();
  if (n.endsWith(".pdf")) return "application/pdf";
  if (n.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (n.endsWith(".doc")) return "application/msword";
  if (n.endsWith(".heic")) return "image/heic";
  return "application/octet-stream";
}

export function DocumentsPanel({
  childId,
  docs,
  driver,
  canEdit,
}: {
  childId: string;
  docs: Doc[];
  driver: StorageDriverName | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState<keyof typeof CATEGORY_LABELS>("IEP");
  const [label, setLabel] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function onUpload() {
    setError(null);
    if (!driver) return setError(STORAGE_MESSAGE);
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Choose a file first.");
    if (file.size > MAX) return setError("That file is larger than 20 MB.");
    const contentType = guessType(file);
    try {
      setProgress(0);
      const { pathname } = await uploadToStorage({
        driver,
        pathname: `children/${childId}/documents/${safeStorageName(file.name)}`,
        file,
        contentType,
        payload: { kind: "document", childId },
        onProgress: setProgress,
      });
      const r = await registerDocumentAction({ childId, pathname, fileName: file.name, category, label: label || undefined });
      if (!r.ok) throw new Error(r.error);
      toast.success("Document uploaded");
      setLabel("");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {canEdit && !driver && <Alert variant="warning">{STORAGE_MESSAGE}</Alert>}
      {canEdit && driver && (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <p className="font-medium">Upload a document</p>
          <Field id="doc-file" label="File" hint="PDF, photo or Word document, up to 20 MB." error={error}>
            <Input id="doc-file" ref={fileRef} type="file" accept={ACCEPT} className="h-auto py-2" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="doc-category" label="Category">
              <NativeSelect id="doc-category" value={category} onChange={(e) => setCategory(e.target.value as keyof typeof CATEGORY_LABELS)}>
                {Object.entries(CATEGORY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field id="doc-label" label="Label (optional)">
              <Input id="doc-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. IEP 2026–27" maxLength={160} />
            </Field>
          </div>
          <Button onClick={onUpload} disabled={progress !== null} className="sm:w-fit">
            {progress !== null ? <Loader2 className="animate-spin" /> : <Upload />}
            {progress !== null ? `Uploading… ${Math.round(progress)}%` : "Upload"}
          </Button>
        </div>
      )}

      {docs.length === 0 ? (
        <EmptyState icon={<FileText className="size-6" />} title="No documents yet">
          Upload the IEP, mandate or evaluations so they&apos;re always at hand.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {docs.map((d) => {
            const inline = d.mimeType === "application/pdf" || d.mimeType.startsWith("image/");
            return (
              <li key={d.id} className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="mt-0.5 text-muted-foreground">
                    {d.mimeType.startsWith("image/") ? <ImageIcon className="size-5" /> : <FileText className="size-5" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{CATEGORY_LABELS[d.category]}</Badge>
                      <span className="truncate font-medium">{d.label || d.fileName}</span>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {d.label ? `${d.fileName} · ` : ""}
                      {formatBytes(d.sizeBytes)} · uploaded {new Date(d.createdAt).toLocaleDateString()} by {d.uploadedBy}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  {inline && (
                    <Button size="sm" variant="outline" asChild>
                      <a href={`/api/files/documents/${d.id}`} target="_blank" rel="noopener">
                        <Eye /> View
                      </a>
                    </Button>
                  )}
                  <Button size="sm" variant="outline" asChild>
                    <a href={`/api/files/documents/${d.id}?download=1`}>
                      <Download /> Download
                    </a>
                  </Button>
                  {canEdit && <EditDocumentButton doc={d} categories={CATEGORY_LABELS} />}
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove ${d.fileName}`}
                      disabled={pending}
                      onClick={() => {
                        if (!confirm(`Remove "${d.label || d.fileName}"? This deletes the file.`)) return;
                        start(async () => {
                          const r = await deleteDocumentAction(d.id);
                          if (r.ok) {
                            toast.success("Document removed");
                            router.refresh();
                          } else toast.error(r.error ?? "Failed");
                        });
                      }}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
