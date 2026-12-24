"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { updateDocumentAction } from "@/lib/actions/delete";

export function EditDocumentButton({
  doc,
  categories,
}: {
  doc: { id: string; label: string | null; fileName: string; category: string };
  categories: Record<string, string>;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [label, setLabel] = React.useState(doc.label ?? "");
  const [category, setCategory] = React.useState(doc.category in categories ? doc.category : "OTHER");
  const [pending, start] = React.useTransition();
  return (
    <>
      <Button size="sm" variant="ghost" aria-label={`Edit ${doc.label || doc.fileName}`} onClick={() => setOpen(true)}>
        <Pencil />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit document</DialogTitle>
          </DialogHeader>
          <p className="truncate text-sm text-muted-foreground">{doc.fileName}</p>
          <Field id={`doc-cat-${doc.id}`} label="Category">
            <NativeSelect id={`doc-cat-${doc.id}`} value={category} onChange={(e) => setCategory(e.target.value)}>
              {Object.entries(categories).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id={`doc-label-${doc.id}`} label="Label (optional)">
            <Input id={`doc-label-${doc.id}`} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={160} placeholder="e.g. IEP 2026–27" />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await updateDocumentAction(doc.id, { label, category });
                  if (!r.ok) return void toast.error(r.error);
                  toast.success("Document updated");
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              {pending && <Loader2 className="animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
